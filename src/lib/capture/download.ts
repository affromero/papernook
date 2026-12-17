import { lookup } from "node:dns/promises";
import { setTimeout as delay } from "node:timers/promises";
import { isIP } from "node:net";
import { Agent, fetch, type Response } from "undici";
import { MAX_PDF_BYTES } from "../pdf-limits";
import { normalizeUrl, pdfUrlFromHtml } from "./normalize";
import { readBoundedResponse, ResponseTooLargeError } from "./bounded-response";

/**
 * Polite fetching: descriptive User-Agent (arxiv policy) and a per-host
 * cooldown so bursts of captures never hammer one origin.
 */

export const USER_AGENT =
  "papernook/0.1 (self-hosted paper library; +https://github.com/afromero)";
const HOST_COOLDOWN_MS = 3_000;
export { MAX_PDF_BYTES };
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 5;

const lastFetchByHost = new Map<string, number>();

function isPrivateIpv4(address: string): boolean {
  const octets = address.split(".").map(Number);
  const [first, second, third] = octets;
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    first >= 224 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 0 && third === 0) || // IETF protocol assignments
    (first === 192 && second === 0 && third === 2) || // TEST-NET-1
    (first === 192 && second === 88 && third === 99) || // 6to4 relay anycast
    (first === 192 && second === 168) ||
    (first === 198 && (second === 18 || second === 19)) || // benchmarking
    (first === 198 && second === 51 && third === 100) || // TEST-NET-2
    (first === 203 && second === 0 && third === 113) // TEST-NET-3
  );
}

export function isPrivateAddress(address: string): boolean {
  let normalized = address.replace(/^\[|\]$/g, "").toLowerCase();
  const version = isIP(normalized);
  if (version === 4) return isPrivateIpv4(normalized);
  if (version !== 6) return true;
  normalized = new URL(`http://[${normalized}]`).hostname.slice(1, -1);

  const embeddedIpv4 = normalized.match(
    /^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([a-f\d]{1,4}):([a-f\d]{1,4}))$/,
  );
  if (embeddedIpv4) {
    if (embeddedIpv4[1]) return isPrivateIpv4(embeddedIpv4[1]);
    const first = Number.parseInt(embeddedIpv4[2], 16);
    const second = Number.parseInt(embeddedIpv4[3], 16);
    return isPrivateIpv4(
      `${first >> 8}.${first & 0xff}.${second >> 8}.${second & 0xff}`,
    );
  }
  const [first, second] = normalized
    .split(":")
    .map((part) => Number.parseInt(part || "0", 16));
  // IANA currently assigns global unicast only within 2000::/3. Reject
  // special-purpose ranges conservatively, including transition protocols.
  return (
    first < 0x2000 ||
    first > 0x3fff ||
    (first === 0x2001 && second < 0x200) ||
    (first === 0x2001 && second === 0xdb8) ||
    first === 0x2002 ||
    first === 0x3ffe ||
    (first === 0x3fff && second < 0x1000)
  );
}

interface PublicAddress {
  address: string;
  family: 4 | 6;
}

async function resolvePublicUrl(
  rawUrl: string,
  trustedOrigin?: string,
): Promise<{ url: URL; address: PublicAddress }> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new CaptureError(`Not a valid URL: ${rawUrl}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new CaptureError("Capture URLs must use HTTP or HTTPS.");
  }
  if (url.username || url.password) {
    throw new CaptureError("Capture URLs cannot include credentials.");
  }
  // Only the default web ports. A nonstandard port turns the authenticated
  // proxy into a port scanner: open vs. closed ports return distinguishable
  // errors. (url.port is "" for the scheme default.)
  const trusted = trustedOrigin !== undefined && url.origin === trustedOrigin;
  if (!trusted && url.port && url.port !== "80" && url.port !== "443") {
    throw new CaptureError("Capture URLs must use the default HTTP(S) port.");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const family = isIP(hostname);
  const addresses: PublicAddress[] = family
    ? [{ address: hostname, family: family as 4 | 6 }]
    : (
        await lookup(url.hostname, { all: true, verbatim: true }).catch(() => {
          throw new CaptureError(`Could not resolve ${url.hostname}.`);
        })
      ).map(({ address, family: resolvedFamily }) => ({
        address,
        family: resolvedFamily === 6 ? 6 : 4,
      }));
  if (
    addresses.length === 0 ||
    (!trusted && addresses.some(({ address }) => isPrivateAddress(address)))
  ) {
    throw new CaptureError(
      "Capture URLs must resolve to public internet addresses.",
    );
  }
  return { url, address: addresses[0] };
}

export interface FetchedPublicResponse {
  response: Response;
  url: string;
  close: () => Promise<void>;
  destroy?: () => Promise<void>;
}

export interface FetchPublicUrlOptions {
  /** Skip waiting on the per-host cooldown while still recording the request. */
  skipCooldownWait?: boolean;
}

/** Fetch a public HTTP(S) URL with DNS pinning and redirect SSRF guards. */
export async function fetchPublicUrl(
  url: string,
  signal?: AbortSignal,
  exchange?: {
    body: string;
    contentType?: "application/json" | "application/x-www-form-urlencoded";
    token?: string;
    trustedOrigin?: string;
    authorize?: () => void;
  },
  options?: FetchPublicUrlOptions,
): Promise<FetchedPublicResponse> {
  signal?.throwIfAborted();
  if (exchange && new URL(url).protocol !== "https:") {
    throw new CaptureError("Sharing requires HTTPS.");
  }
  if (
    exchange &&
    new URL(url).port &&
    new URL(url).origin !== exchange.trustedOrigin
  )
    throw new CaptureError(
      "Sharing requires the default HTTPS port or an explicitly trusted origin.",
    );
  let current = await resolvePublicUrl(url, exchange?.trustedOrigin);
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    signal?.throwIfAborted();
    const currentUrl = current.url.toString();
    if (!exchange) {
      const host = current.url.hostname;
      if (redirects === 0 && !options?.skipCooldownWait) {
        const last = lastFetchByHost.get(host) ?? 0;
        const wait = last + HOST_COOLDOWN_MS - Date.now();
        if (wait > 0) await delay(wait, undefined, { signal });
      }
      lastFetchByHost.set(host, Date.now());
    }
    const dispatcher = new Agent({
      connect: {
        lookup: (_hostname, options, callback) => {
          if (options.all) {
            callback(null, [current.address]);
            return;
          }
          callback(null, current.address.address, current.address.family);
        },
      },
    });
    let response: Response;
    try {
      exchange?.authorize?.();
      response = await fetch(currentUrl, {
        method: exchange ? "POST" : "GET",
        body: exchange?.body,
        headers: {
          "User-Agent": USER_AGENT,
          ...(exchange
            ? { "Content-Type": exchange.contentType ?? "application/json" }
            : {}),
          ...(exchange &&
          exchange.contentType !== "application/x-www-form-urlencoded"
            ? {
                "X-Sharing-Operation": String(
                  (JSON.parse(exchange.body) as { action?: string }).action ??
                    "",
                ),
              }
            : {}),
          ...(exchange?.token
            ? { Authorization: `Bearer ${exchange.token}` }
            : {}),
        },
        redirect: "manual",
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(60_000)])
          : AbortSignal.timeout(60_000),
        dispatcher,
      });
    } catch (error) {
      await dispatcher.close();
      signal?.throwIfAborted();
      throw new CaptureError(`Fetch failed for ${currentUrl}`, {
        cause: error,
      });
    }
    if (response.status < 300 || response.status >= 400) {
      return {
        response,
        url: currentUrl,
        close: () => dispatcher.close(),
        destroy: () =>
          typeof dispatcher.destroy === "function"
            ? dispatcher.destroy()
            : dispatcher.close(),
      };
    }
    const location = response.headers.get("location");
    await response.body?.cancel();
    await dispatcher.close();
    if (exchange)
      throw new CaptureError("Sharing servers must not redirect requests.");
    if (!location)
      throw new CaptureError("Redirect response did not include a location.");
    current = await resolvePublicUrl(new URL(location, currentUrl).toString());
  }
  throw new CaptureError(`Too many redirects (maximum ${MAX_REDIRECTS}).`);
}

export class CaptureError extends Error {}

export interface DownloadedPdf {
  bytes: Buffer;
  finalUrl: string;
  arxivId: string | null;
}

export interface StreamedPdf {
  stream: ReadableStream<Uint8Array>;
  contentLength: number | null;
  finalUrl: string;
  arxivId: string | null;
}

async function readBody(
  response: Response,
  maxBytes: number,
  close: () => Promise<void>,
): Promise<Buffer> {
  try {
    return await readBoundedResponse(response, maxBytes, close);
  } catch (error) {
    if (error instanceof ResponseTooLargeError) {
      throw new CaptureError(error.message);
    }
    throw error;
  }
}

// Require the actual %PDF- magic bytes: a hostile origin can claim any
// Content-Type, and these bytes are re-served same-origin as application/pdf.
export function looksLikePdf(bytes: Buffer): boolean {
  return bytes.subarray(0, 5).toString("latin1") === "%PDF-";
}

function parseRawContentLength(response: Response): number | null {
  const raw = response.headers.get("content-length")?.trim();
  if (!raw || !/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function parseIdentityContentLength(response: Response): number | null {
  const encoding = response.headers
    .get("content-encoding")
    ?.trim()
    .toLowerCase();
  if (encoding && encoding !== "identity") return null;
  return parseRawContentLength(response);
}

// Cap concurrent server-side downloads: each buffers up to MAX_PDF_BYTES in
// heap, so a burst of parallel /viewer/pdf loads could otherwise exhaust it.
// ponytail: fixed global cap; make it a fair per-profile queue if it ever
// becomes a throughput bottleneck for legitimate use.
const MAX_INFLIGHT_DOWNLOADS = 3;
let inflightDownloads = 0;
const downloadWaiters: Array<() => void> = [];

async function acquireDownloadSlot(signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  while (inflightDownloads >= MAX_INFLIGHT_DOWNLOADS) {
    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        const index = downloadWaiters.indexOf(wake);
        if (index !== -1) downloadWaiters.splice(index, 1);
        reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
      };
      const wake = () => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      downloadWaiters.push(wake);
    });
    signal?.throwIfAborted();
  }
  inflightDownloads += 1;
}

function releaseDownloadSlot(): void {
  inflightDownloads -= 1;
  downloadWaiters.shift()?.();
}

/** Resolve any shared URL to actual PDF bytes (content validated). */
export async function downloadPdf(input: string): Promise<DownloadedPdf> {
  await acquireDownloadSlot();
  try {
    return await downloadPdfInner(input);
  } finally {
    releaseDownloadSlot();
  }
}

async function openValidatedPdfStream(
  fetched: FetchedPublicResponse,
  arxivId: string | null,
  releaseSlot: () => void,
  signal?: AbortSignal,
): Promise<StreamedPdf> {
  const { response, url: finalUrl, close } = fetched;
  const destroy = fetched.destroy ?? close;
  const abortAndClose = async () => {
    try {
      await response.body?.cancel().catch(() => undefined);
    } finally {
      await destroy().catch(() => undefined);
    }
  };
  const declared = parseRawContentLength(response);
  if (declared !== null && declared > MAX_PDF_BYTES) {
    await abortAndClose();
    throw new CaptureError(
      `Response is too large (limit ${Math.round(MAX_PDF_BYTES / 1e6)} MB).`,
    );
  }
  const reader = response.body?.getReader();
  if (!reader) {
    await destroy().catch(() => undefined);
    throw new CaptureError(`The fetched file is not a PDF (${finalUrl}).`);
  }

  const initialChunks: Uint8Array[] = [];
  let initialTotal = 0;
  let reachedEof = false;
  try {
    while (initialTotal < 5) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) {
        reachedEof = true;
        break;
      }
      if (!value || value.byteLength === 0) continue;
      initialTotal += value.byteLength;
      if (initialTotal > MAX_PDF_BYTES) {
        throw new CaptureError(
          `Response is too large (limit ${Math.round(MAX_PDF_BYTES / 1e6)} MB).`,
        );
      }
      initialChunks.push(value);
    }
    const prefix = Buffer.concat(initialChunks, Math.min(initialTotal, 5));
    if (initialTotal < 5 || !looksLikePdf(prefix)) {
      throw new CaptureError(`The fetched file is not a PDF (${finalUrl}).`);
    }
    signal?.throwIfAborted();
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    try {
      reader.releaseLock();
    } catch {
      // Lock already released.
    }
    await destroy().catch(() => undefined);
    throw error;
  }

  const contentLength = parseIdentityContentLength(response);
  let cleaned = false;
  const cleanup = (abort: boolean) => {
    if (cleaned) return;
    cleaned = true;
    signal?.removeEventListener("abort", onAbort);
    void (async () => {
      try {
        if (abort) await reader.cancel().catch(() => undefined);
      } finally {
        try {
          reader.releaseLock();
        } catch {
          // Lock already released.
        }
        await (abort ? destroy() : close()).catch(() => undefined);
        releaseSlot();
      }
    })();
  };
  const onAbort = () => cleanup(true);
  signal?.addEventListener("abort", onAbort, { once: true });

  let initialIndex = 0;
  let totalBytes = initialTotal;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (initialIndex < initialChunks.length) {
        controller.enqueue(initialChunks[initialIndex++]!);
        if (initialIndex === initialChunks.length && reachedEof) {
          controller.close();
          cleanup(false);
        }
        return;
      }
      if (reachedEof) {
        controller.close();
        cleanup(false);
        return;
      }
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            reachedEof = true;
            controller.close();
            cleanup(false);
            return;
          }
          if (!value || value.byteLength === 0) continue;
          totalBytes += value.byteLength;
          if (totalBytes > MAX_PDF_BYTES) {
            cleanup(true);
            controller.error(
              new CaptureError(
                `Response is too large (limit ${Math.round(MAX_PDF_BYTES / 1e6)} MB).`,
              ),
            );
            return;
          }
          controller.enqueue(value);
          return;
        }
      } catch (error) {
        cleanup(true);
        controller.error(error);
      }
    },
    cancel() {
      cleanup(true);
    },
  });

  return { stream, contentLength, finalUrl, arxivId };
}

/**
 * Stream an external PDF for the interactive /viewer proxy without buffering
 * the whole file in server memory. Still validates %PDF- magic bytes before
 * returning and caps streamed bytes at MAX_PDF_BYTES.
 */
export async function streamPdf(
  input: string,
  signal?: AbortSignal,
): Promise<StreamedPdf> {
  await acquireDownloadSlot(signal);
  let slotReleased = false;
  const releaseOnce = () => {
    if (slotReleased) return;
    slotReleased = true;
    releaseDownloadSlot();
  };
  try {
    let target;
    try {
      target = normalizeUrl(input);
    } catch {
      throw new CaptureError(`Not a valid URL: ${input}`);
    }

    let pdfUrl = target.url;
    if (!target.expectsPdf) {
      const pageFetch = await fetchPublicUrl(target.url, signal, undefined, {
        skipCooldownWait: true,
      });
      if (!pageFetch.response.ok) {
        await (pageFetch.destroy ?? pageFetch.close)();
        throw new CaptureError(
          `Page fetch failed (${pageFetch.response.status}) for ${target.url}`,
        );
      }
      const contentType = pageFetch.response.headers.get("content-type") ?? "";
      if (contentType.includes("application/pdf")) {
        return await openValidatedPdfStream(
          pageFetch,
          target.arxivId,
          releaseOnce,
          signal,
        );
      }
      const html = (
        await readBody(pageFetch.response, MAX_HTML_BYTES, pageFetch.close)
      ).toString("utf8");
      const found = pdfUrlFromHtml(html, pageFetch.url);
      if (!found) {
        throw new CaptureError(
          `No PDF found on that page. Share the PDF link directly, or an arxiv abstract page.`,
        );
      }
      pdfUrl = found;
    }

    const fetched = await fetchPublicUrl(pdfUrl, signal, undefined, {
      skipCooldownWait: true,
    });
    if (!fetched.response.ok) {
      await (fetched.destroy ?? fetched.close)();
      throw new CaptureError(
        `PDF fetch failed (${fetched.response.status}) for ${pdfUrl}`,
      );
    }
    return await openValidatedPdfStream(
      fetched,
      target.arxivId,
      releaseOnce,
      signal,
    );
  } catch (error) {
    releaseOnce();
    throw error;
  }
}

async function downloadPdfInner(input: string): Promise<DownloadedPdf> {
  let target;
  try {
    target = normalizeUrl(input);
  } catch {
    throw new CaptureError(`Not a valid URL: ${input}`);
  }

  let pdfUrl = target.url;
  if (!target.expectsPdf) {
    const {
      response: page,
      url: pageUrl,
      close,
    } = await fetchPublicUrl(target.url);
    if (!page.ok) {
      await close();
      throw new CaptureError(
        `Page fetch failed (${page.status}) for ${target.url}`,
      );
    }
    const contentType = page.headers.get("content-type") ?? "";
    if (contentType.includes("application/pdf")) {
      const bytes = await readBody(page, MAX_PDF_BYTES, close);
      if (!looksLikePdf(bytes)) {
        throw new CaptureError(`The fetched file is not a PDF (${pageUrl}).`);
      }
      return { bytes, finalUrl: pageUrl, arxivId: target.arxivId };
    }
    const html = (await readBody(page, MAX_HTML_BYTES, close)).toString("utf8");
    const found = pdfUrlFromHtml(html, pageUrl);
    if (!found) {
      throw new CaptureError(
        `No PDF found on that page. Share the PDF link directly, or an arxiv abstract page.`,
      );
    }
    pdfUrl = found;
  }

  const { response, url: finalUrl, close } = await fetchPublicUrl(pdfUrl);
  if (!response.ok) {
    await close();
    throw new CaptureError(
      `PDF fetch failed (${response.status}) for ${pdfUrl}`,
    );
  }
  const bytes = await readBody(response, MAX_PDF_BYTES, close);
  if (!looksLikePdf(bytes)) {
    throw new CaptureError(`The fetched file is not a PDF (${finalUrl}).`);
  }
  return { bytes, finalUrl, arxivId: target.arxivId };
}
