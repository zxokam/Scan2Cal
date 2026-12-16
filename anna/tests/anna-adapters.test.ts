import { describe, expect, it, vi } from "vitest";
import { scanDocumentsWithAnna } from "@anna/anna/vision";
import { listGoogleAccounts, syncGoogleEvents } from "@anna/anna/calendar";
import type { AnnaRuntimeHandle } from "@anna/anna/runtime";
import type { ScanDocument } from "@/types";

const SAMPLE_DOC: ScanDocument = {
  id: "doc-1",
  name: "timetable.jpg",
  mimeType: "image/jpeg",
  sizeBytes: 128,
  dataUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
};

function makeMockRuntime(overrides: Partial<AnnaRuntimeHandle> = {}): AnnaRuntimeHandle {
  return {
    window: { set_title: vi.fn().mockResolvedValue({}) },
    storage: {
      get: vi.fn().mockResolvedValue({ exists: false, value: null }),
      set: vi.fn().mockResolvedValue({}),
      delete: vi.fn().mockResolvedValue({}),
    },
    llm: {
      catalog: vi.fn().mockResolvedValue({
        models: [
          { modelName: "deepseek-text", displayName: "DeepSeek Text", isUserPreferred: true, capabilities: { supportsVision: false } },
          { modelName: "gemini-2.5-flash", displayName: "Gemini 2.5 Flash", isUserPreferred: false, capabilities: { supportsVision: true } },
        ],
      }),
      complete: vi.fn().mockResolvedValue({
        role: "assistant",
        model: "gemini-2.5-flash",
        stopReason: "endTurn",
        content: {
          type: "text",
          text: JSON.stringify({
            language: "en",
            documentType: "assignment-list",
            events: [
              {
                title: "Lab Report 2",
                deadline: "2026-10-15T23:59",
                category: "assignment",
                reminders: [{ minutes: 1440 }],
              },
            ],
          }),
        },
      }),
    },
    tools: {
      invoke: vi.fn().mockResolvedValue({
        success: true,
        data: { accounts: [{ account_id: "a1", email: "zaid@gmail.com", is_default: true }] },
      }),
    },
    ...overrides,
  };
}

describe("Anna Vision Host API adapter", () => {
  it("selects a vision-capable model automatically when user default lacks vision and sends MCP image blocks", async () => {
    const runtime = makeMockRuntime();
    const res = await scanDocumentsWithAnna([SAMPLE_DOC], {
      language: "en",
      timezone: "Asia/Kuala_Lumpur",
      todayDate: "2026-10-01",
      runtime,
    });

    expect(res.events).toHaveLength(1);
    expect(res.events[0].title).toBe("Lab Report 2");
    expect(res.events[0].deadline).toBe("2026-10-15T23:59");
    expect(res.model).toBe("gemini-2.5-flash");

    const callArg = (runtime.llm.complete as ReturnType<typeof vi.fn>).mock.calls[0][0] as {
      thinking: boolean;
      modelPreferences: { hints: { name: string }[] };
      messages: { role: string; content: { type: string; data?: string; mimeType?: string }[] }[];
    };
    expect(callArg.thinking).toBe(false);
    expect(callArg.modelPreferences).toEqual({ hints: [{ name: "gemini-2.5-flash" }] });
    expect(callArg.messages[0].content[1]).toEqual({
      type: "image",
      data: "/9j/4AAQSkZJRg==",
      mimeType: "image/jpeg",
    });
  });

  it("retries with larger maxTokens when a mandatory-reasoning model exhausts output budget", async () => {
    const complete = vi
      .fn()
      .mockResolvedValueOnce({
        role: "assistant",
        stopReason: "maxTokens",
        content: { type: "text", text: "" },
        usage: { outputTokens: 6000, reasoningTokens: 6000 },
      })
      .mockResolvedValueOnce({
        role: "assistant",
        stopReason: "endTurn",
        model: "qwen-vl",
        content: {
          type: "text",
          text: JSON.stringify({
            language: "en",
            events: [{ title: "Midterm Exam", date: "2026-11-02", startTime: "09:00", endTime: "11:00", category: "exam" }],
          }),
        },
      });
    const runtime = makeMockRuntime({
      llm: { catalog: vi.fn().mockResolvedValue({ models: [] }), complete },
    });

    const res = await scanDocumentsWithAnna([SAMPLE_DOC], {
      language: "en",
      timezone: "Asia/Kuala_Lumpur",
      runtime,
    });
    expect(complete).toHaveBeenCalledTimes(2);
    expect(complete.mock.calls[1][0].maxTokens).toBe(8192);
    expect(res.events[0].title).toBe("Midterm Exam");
  });

  it("surfaces a clear message when Anna credits are exhausted", async () => {
    const runtime = makeMockRuntime({
      llm: {
        catalog: vi.fn().mockResolvedValue({ models: [] }),
        complete: vi.fn().mockRejectedValue({ code: "quota_exceeded", message: "out of quota" }),
      },
    });
    await expect(
      scanDocumentsWithAnna([SAMPLE_DOC], { language: "en", timezone: "Asia/Kuala_Lumpur", runtime })
    ).rejects.toThrow(/Insufficient Anna credits/i);
  });
});

describe("Anna Calendar Executa bridge", () => {
  it("lists connected Google accounts and translates agent_waking errors cleanly", async () => {
    const runtime = makeMockRuntime();
    const accounts = await listGoogleAccounts(runtime);
    expect(accounts.accounts[0].email).toBe("zaid@gmail.com");

    const wakingRuntime = makeMockRuntime({
      tools: { invoke: vi.fn().mockRejectedValue({ code: "agent_waking", message: "waking" }) },
    });
    await expect(
      syncGoogleEvents(
        { events: [], calendarId: "primary", timezone: "Asia/Kuala_Lumpur" },
        wakingRuntime
      )
    ).rejects.toThrow(/Agent is waking up/i);
  });
});
