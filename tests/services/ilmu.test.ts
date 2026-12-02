import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// These tests use MOCKED API responses — they verify our request formatting
// and error handling, not real ILMU connectivity.

process.env.ILMU_API_KEY = "test-key";
process.env.ILMU_BASE_URL = "https://api.ilmu.ai/v1";
process.env.ILMU_VISION_MODEL = "ilmu-vision-v1.3";

const { scanDocuments, IlmuApiError } = await import("@/services/ilmu/client");

const validAiResponse = JSON.stringify({
  events: [
    {
      title: "Lecture",
      date: "2026-03-16",
      startTime: "08:00",
      endTime: "10:00",
      category: "class",
    },
  ],
});

function mockFetchOnce(handler: (url: string, init?: RequestInit) => { status: number; body: unknown }) {
  const spy = vi.fn(async (url: string | URL, init?: RequestInit) => {
    const { status, body } = handler(String(url), init);
    return new Response(JSON.stringify(body), { status });
  });
  vi.stubGlobal("fetch", spy);
  return spy;
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("scanDocuments (mocked ILMU API)", () => {
  it("sends an OpenAI-compatible chat completion with image parts", async () => {
    const spy = mockFetchOnce(() => ({
      status: 200,
      body: { choices: [{ message: { content: validAiResponse } }] },
    }));

    const out = await scanDocuments(
      [{ dataUrl: "data:image/jpeg;base64,QUJD", mimeType: "image/jpeg", name: "test.jpg" }],
      { timezone: "Asia/Kuala_Lumpur", todayDate: "2026-03-15" }
    );

    expect(out).toBe(validAiResponse);
    const [url, init] = spy.mock.calls[0];
    expect(url).toBe("https://api.ilmu.ai/v1/chat/completions");
    expect((init as RequestInit).headers).toMatchObject({ Authorization: "Bearer test-key" });

    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.model).toBe("ilmu-vision-v1.3");
    expect(body.messages[1].content).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "image_url", image_url: { url: "data:image/jpeg;base64,QUJD" } }),
      ])
    );
  });

  it("maps 401 to a non-retryable IlmuApiError", async () => {
    mockFetchOnce(() => ({ status: 401, body: { error: { message: "bad key" } } }));
    await expect(
      scanDocuments([{ dataUrl: "x", mimeType: "image/jpeg", name: "a" }], { timezone: "UTC", todayDate: "2026-01-01" })
    ).rejects.toMatchObject({ name: "IlmuApiError", retryable: false, status: 401 });
  });

  it("maps 429 to a retryable IlmuApiError with a friendly message", async () => {
    mockFetchOnce(() => ({ status: 429, body: { error: { message: "rate limited" } } }));
    const err = await scanDocuments(
      [{ dataUrl: "x", mimeType: "image/jpeg", name: "a" }],
      { timezone: "UTC", todayDate: "2026-01-01" }
    ).catch((e) => e);
    expect(err).toBeInstanceOf(IlmuApiError);
    expect(err.retryable).toBe(true);
    expect(err.message).toMatch(/busy/i);
  });

  it("throws a clear error when the API returns no content", async () => {
    mockFetchOnce(() => ({ status: 200, body: { choices: [] } }));
    await expect(
      scanDocuments([{ dataUrl: "x", mimeType: "image/jpeg", name: "a" }], { timezone: "UTC", todayDate: "2026-01-01" })
    ).rejects.toMatchObject({ name: "IlmuApiError" });
  });

  it("throws a retryable error on network failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      })
    );
    await expect(
      scanDocuments([{ dataUrl: "x", mimeType: "image/jpeg", name: "a" }], { timezone: "UTC", todayDate: "2026-01-01" })
    ).rejects.toMatchObject({ retryable: true });
  });

  it("rejects when the API key is missing", async () => {
    const prev = process.env.ILMU_API_KEY;
    delete process.env.ILMU_API_KEY;
    mockFetchOnce(() => ({ status: 200, body: {} }));
    await expect(
      scanDocuments([{ dataUrl: "x", mimeType: "image/jpeg", name: "a" }], { timezone: "UTC", todayDate: "2026-01-01" })
    ).rejects.toMatchObject({ status: 503, retryable: false });
    process.env.ILMU_API_KEY = prev;
  });
});
