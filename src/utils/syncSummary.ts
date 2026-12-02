import type { SyncResultItem } from "@/types";

export type SyncPhase = "idle" | "loading" | "done";

export interface SyncSummary {
  phase: SyncPhase;
  ok: number;
  failed: number;
  duplicates: number;
  partial: boolean;
}

/**
 * Fold raw per-event results into the single phase the UI drives everything
 * from. Called exactly once per finished sync — components never derive
 * phase from multiple booleans again (that's how the flicker started).
 */
export function summarizeSyncResults(results: SyncResultItem[] | null): SyncSummary {
  if (!results) return { phase: "idle", ok: 0, failed: 0, duplicates: 0, partial: false };
  const ok = results.filter((r) => r.status === "success").length;
  const failed = results.filter((r) => r.status === "error").length;
  const duplicates = results.filter((r) => r.status === "duplicate").length;
  return {
    phase: "done",
    ok,
    failed,
    duplicates,
    partial: ok > 0 && failed > 0,
  };
}
