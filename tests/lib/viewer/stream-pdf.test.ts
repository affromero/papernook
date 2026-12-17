import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.doUnmock("node:dns/promises");
  vi.doUnmock("undici");
});

function mockNetwork(fetchMock: ReturnType<typeof vi.fn>) {
  const closed: string[] = [];
  const destroyed: string[] = [];
  vi.doMock("node:dns/promises", () => ({
    lookup: async () => [{ address: "93.184.216.34", family: 4 }],
  }));
  vi.doMock("undici", () => ({
    fetch: fetchMock,
    Agent: class {
      async close() {
        closed.push("close");
      }
      async destroy() {
        destroyed.push("destroy");
      }
    },
  }));
  return { fetchMock, closed, destroyed };
}

describe("streamPdf", () => {
  it("starts streaming after validating %PDF- without buffering the full body", async () => {
    let releaseTail!: () => void;
    const tailGate = new Promise<void>((resolve) => {
      releaseTail = resolve;
    });
    let chunkIndex = 0;
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (chunkIndex === 0) {
          chunkIndex += 1;
          controller.enqueue(new TextEncoder().encode("%PDF-1.7\nfirst"));
          return;
        }
        if (chunkIndex === 1) {
          chunkIndex += 1;
          await tailGate;
          controller.enqueue(new TextEncoder().encode("\nsecond"));
          controller.close();
        }
      },
    });
    const totalLength = "%PDF-1.7\nfirst\nsecond".length;
    mockNetwork(
      vi.fn().mockResolvedValue(
        new Response(body, {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-length": String(totalLength),
          },
        }),
      ),
    );
    const { streamPdf } = await import("@/lib/capture/download");

    // Resolves as soon as the first chunk validates, while the tail is still gated.
    const pdf = await streamPdf("https://papers.example/paper.pdf");
    expect(pdf.contentLength).toBe(totalLength);

    const reader = pdf.stream.getReader();
    const first = await reader.read();
    expect(new TextDecoder().decode(first.value)).toBe("%PDF-1.7\nfirst");

    releaseTail();
    const second = await reader.read();
    expect(new TextDecoder().decode(second.value)).toBe("\nsecond");
    expect((await reader.read()).done).toBe(true);
  });

  it("drops upstream content-length when the response is content-encoded", async () => {
    mockNetwork(
      vi.fn().mockResolvedValue(
        new Response("%PDF-1.4 uncompressed payload", {
          status: 200,
          headers: {
            "content-type": "application/pdf",
            "content-encoding": "gzip",
            "content-length": "12",
          },
        }),
      ),
    );
    const { streamPdf } = await import("@/lib/capture/download");

    const pdf = await streamPdf("https://papers.example/gzipped.pdf");
    expect(pdf.contentLength).toBeNull();
    const bytes = new Uint8Array(await new Response(pdf.stream).arrayBuffer());
    expect(new TextDecoder().decode(bytes)).toBe(
      "%PDF-1.4 uncompressed payload",
    );
  });

  it("rejects non-PDF payloads before returning a stream and destroys the connection", async () => {
    const { destroyed } = mockNetwork(
      vi.fn().mockResolvedValue(
        new Response("<html>not a pdf</html>", {
          status: 200,
          headers: { "content-type": "application/pdf" },
        }),
      ),
    );
    const { streamPdf } = await import("@/lib/capture/download");

    await expect(streamPdf("https://papers.example/fake.pdf")).rejects.toThrow(
      /not a PDF/,
    );
    expect(destroyed.length).toBeGreaterThan(0);
  });

  it("does not sleep on same-host redirects", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { location: "https://papers.example/canonical.pdf" },
        }),
      )
      .mockResolvedValueOnce(
        new Response("%PDF-1.4 redirected", {
          status: 200,
          headers: { "content-type": "application/pdf" },
        }),
      );
    mockNetwork(fetchMock);
    const { downloadPdf } = await import("@/lib/capture/download");

    const started = Date.now();
    const pdf = await downloadPdf("https://papers.example/old.pdf");
    expect(Date.now() - started).toBeLessThan(1_500);
    expect(pdf.finalUrl).toBe("https://papers.example/canonical.pdf");
  });

  it("releases the concurrency slot when a consumer cancels mid-stream", async () => {
    let cancelCount = 0;
    const makeResponse = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode("%PDF-1.4 start"));
          },
          cancel() {
            cancelCount += 1;
          },
        }),
        {
          status: 200,
          headers: { "content-type": "application/pdf" },
        },
      );
    mockNetwork(vi.fn().mockImplementation(async () => makeResponse()));
    const { streamPdf } = await import("@/lib/capture/download");

    // Open and cancel 4 sequential streams (exceeds MAX_INFLIGHT_DOWNLOADS = 3).
    for (let i = 0; i < 4; i += 1) {
      const pdf = await streamPdf(`https://papers.example/p-${i}.pdf`);
      await pdf.stream.cancel();
    }
    expect(cancelCount).toBe(4);
  });
});
