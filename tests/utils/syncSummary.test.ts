import { describe, it, expect } from "vitest";
import type { SyncResultItem } from "@/types";
import { summarizeSyncResults } from "@/utils/syncSummary";

function r(eventId: string, status: SyncResultItem["status"]): SyncResultItem {
  return { eventId, title: `Event ${eventId}`, status };
}

describe("summarizeSyncResults", () => {
  it("idle: null results → idle phase, all zero", () => {
    expect(summarizeSyncResults(null)).toEqual({
      phase: "idle",
      ok: 0,
      failed: 0,
      duplicates: 0,
      partial: false,
    });
  });

  it("all success → done, not partial", () => {
    const s = summarizeSyncResults([r("1", "success"), r("2", "success")]);
    expect(s.phase).toBe("done");
    expect(s.ok).toBe(2);
    expect(s.failed).toBe(0);
    expect(s.partial).toBe(false);
  });

  it("all failed → done, partial false (nothing added)", () => {
    const s = summarizeSyncResults([r("1", "error"), r("2", "error")]);
    expect(s.phase).toBe("done");
    expect(s.ok).toBe(0);
    expect(s.failed).toBe(2);
    expect(s.partial).toBe(false);
  });

  it("mixed success/error → done, partial true", () => {
    const s = summarizeSyncResults([r("1", "success"), r("2", "error"), r("3", "duplicate")]);
    expect(s.phase).toBe("done");
    expect(s.ok).toBe(1);
    expect(s.failed).toBe(1);
    expect(s.duplicates).toBe(1);
    expect(s.partial).toBe(true);
  });
});
