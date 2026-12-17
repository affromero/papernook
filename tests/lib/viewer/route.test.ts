import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.doUnmock("@/lib/auth/session");
  vi.doUnmock("@/lib/capture/download");
});

function mockSession(signedIn: boolean): void {
  vi.doMock("@/lib/auth/session", () => ({
    activeProfile: async () => (signedIn ? { username: "andres" } : null),
  }));
}

class FakeCaptureError extends Error {}

function streamFromText(text: string): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

function mockStream(
  impl: (
    input: string,
    signal?: AbortSignal,
  ) => Promise<{
    stream: ReadableStream<Uint8Array>;
    contentLength: number | null;
    finalUrl: string;
    arxivId: string | null;
  }>,
): void {
  vi.doMock("@/lib/capture/download", () => ({
    CaptureError: FakeCaptureError,
    streamPdf: impl,
  }));
}

function get(src: string | null, signal?: AbortSignal): NextRequest {
  const url = new URL("http://localhost/api/v1/viewer/pdf");
  if (src !== null) url.searchParams.set("src", src);
  return new NextRequest(url, signal ? { signal } : undefined);
}

describe("viewer PDF proxy", () => {
  it("requires a session", async () => {
    mockSession(false);
    mockStream(async () => {
      throw new Error("must not fetch");
    });
    const route = await import("@/app/api/v1/viewer/pdf/route");
    expect(
      (await route.GET(get("https://arxiv.org/pdf/1706.03762"))).status,
    ).toBe(401);
  });

  it("rejects missing and non-http src URLs", async () => {
    mockSession(true);
    mockStream(async () => {
      throw new Error("must not fetch");
    });
    const route = await import("@/app/api/v1/viewer/pdf/route");
    expect((await route.GET(get(null))).status).toBe(400);
    expect((await route.GET(get("not a url"))).status).toBe(400);
    expect((await route.GET(get("file:///etc/passwd"))).status).toBe(400);
  });

  it("maps download failures to 422 with the message", async () => {
    mockSession(true);
    mockStream(async () => {
      throw new FakeCaptureError("That page has no PDF.");
    });
    const route = await import("@/app/api/v1/viewer/pdf/route");
    const response = await route.GET(get("https://example.com/paper"));
    expect(response.status).toBe(422);
    expect(((await response.json()) as { error: string }).error).toMatch(
      /no PDF/,
    );
  });

  it("streams fetched bytes back as an inline PDF", async () => {
    mockSession(true);
    mockStream(async () => ({
      stream: streamFromText("%PDF-1.4 fake"),
      contentLength: "%PDF-1.4 fake".length,
      finalUrl: "https://example.com/paper.pdf",
      arxivId: null,
    }));
    const route = await import("@/app/api/v1/viewer/pdf/route");
    const response = await route.GET(get("https://example.com/paper.pdf"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(response.headers.get("content-length")).toBe(
      String("%PDF-1.4 fake".length),
    );
    expect(Buffer.from(await response.arrayBuffer()).toString()).toContain(
      "%PDF-1.4",
    );
  });

  it("declines to have a huge paper written into the browser cache", async () => {
    mockSession(true);
    const length = 17 * 1024 * 1024;
    mockStream(async () => ({
      stream: streamFromText("%PDF-1.4 huge"),
      contentLength: length,
      finalUrl: "https://example.com/huge.pdf",
      arxivId: null,
    }));
    const route = await import("@/app/api/v1/viewer/pdf/route");
    const response = await route.GET(get("https://example.com/huge.pdf"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-length")).toBe(String(length));
  });

  it("omits content-length and disables browser caching when size is unknown", async () => {
    mockSession(true);
    mockStream(async () => ({
      stream: streamFromText("%PDF-1.4 compressed"),
      contentLength: null,
      finalUrl: "https://example.com/compressed.pdf",
      arxivId: null,
    }));
    const route = await import("@/app/api/v1/viewer/pdf/route");
    const response = await route.GET(get("https://example.com/compressed.pdf"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-length")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await response.arrayBuffer()).toString()).toBe(
      "%PDF-1.4 compressed",
    );
  });

  it("returns 499 cleanly when the client aborts before headers arrive", async () => {
    mockSession(true);
    const controller = new AbortController();
    mockStream(async (_input, signal) => {
      controller.abort();
      signal?.throwIfAborted();
      throw new Error("expected abort");
    });
    const route = await import("@/app/api/v1/viewer/pdf/route");
    const response = await route.GET(
      get("https://example.com/slow.pdf", controller.signal),
    );
    expect(response.status).toBe(499);
  });
});
