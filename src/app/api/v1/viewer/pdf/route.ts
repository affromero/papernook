import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { activeProfile } from "@/lib/auth/session";
import { consumeRequestLimit } from "@/lib/auth/rate-limit";
import { CaptureError, streamPdf } from "@/lib/capture/download";

export const dynamic = "force-dynamic";

/**
 * Same-origin proxy for the /viewer page: the CSP's connect-src 'self'
 * (deliberately) blocks the browser from fetching external PDFs, so the
 * server fetches through downloadPdf's SSRF guards and size caps instead.
 */

/** Comfortably under a browser disk cache's per-entry ceiling. */
const MAX_BROWSER_CACHEABLE_BYTES = 16 * 1024 * 1024;

const srcSchema = z
  .string()
  .url()
  .refine((value) => /^https?:\/\//i.test(value), "http(s) URLs only");

export async function GET(request: NextRequest): Promise<NextResponse> {
  const profile = await activeProfile();
  if (!profile)
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const src = srcSchema.safeParse(request.nextUrl.searchParams.get("src"));
  if (!src.success) {
    return NextResponse.json({ error: "Invalid PDF URL." }, { status: 400 });
  }
  // Every load re-fetches the origin (PdfReader fetches with no-store), so
  // keep the window tight enough that a stuck reload loop cannot hammer it.
  const wait = consumeRequestLimit(
    `viewer-pdf:${profile.username}`,
    30,
    10 * 60_000,
  );
  if (wait > 0) {
    return NextResponse.json(
      { error: "Too many PDF loads. Try again shortly." },
      {
        status: 429,
        headers: { "retry-after": String(Math.ceil(wait / 1000)) },
      },
    );
  }
  try {
    const pdf = await streamPdf(src.data, request.signal);
    const cacheable =
      pdf.contentLength !== null &&
      pdf.contentLength <= MAX_BROWSER_CACHEABLE_BYTES;
    return new NextResponse(pdf.stream, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": "inline",
        // Forward content-length when upstream sent an uncompressed length so
        // pdf.js can size its progress and buffers without server buffering.
        ...(pdf.contentLength !== null
          ? { "content-length": String(pdf.contentLength) }
          : {}),
        // Let the browser keep external PDFs for the session: every viewer
        // load otherwise re-runs a full server-side download. Past the disk
        // cache's per-entry ceiling (or when the length is unknown) the write
        // can fail with ERR_CACHE_WRITE_FAILURE, so do not offer caching.
        "cache-control": cacheable
          ? "private, max-age=3600"
          : "private, no-store",
      },
    });
  } catch (error) {
    if (request.signal.aborted) {
      return new NextResponse(null, { status: 499 });
    }
    if (error instanceof CaptureError) {
      return NextResponse.json({ error: error.message }, { status: 422 });
    }
    throw error;
  }
}
