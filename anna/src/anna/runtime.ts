/**
 * Thin wrapper around Anna's browser runtime SDK (`/static/anna-apps/_sdk/latest/index.js`).
 * - Resolves the server-minted `tool_id` for `scan2cal-calendar` from `anna-tool-ids.js`.
 * - Provides typed APS (`anna.storage`) helpers with graceful fallback for standalone previews.
 */

export interface AnnaLlmCatalogModel {
  modelName: string;
  displayName?: string;
  isUserPreferred?: boolean;
  capabilities?: {
    supportsVision?: boolean;
    maxOutputTokens?: number;
    supportsStructuredOutput?: boolean;
  };
  pricing?: {
    costMultiplier?: number;
  };
}

export interface AnnaLlmCompleteResponse {
  role: "assistant";
  content: { type: "text"; text: string };
  model?: string;
  stopReason?: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    reasoningTokens?: number;
  };
  _meta?: Record<string, unknown>;
}

export interface AnnaRuntimeHandle {
  theme?: "light" | "dark";
  themeMode?: "light" | "dark" | "system";
  locale?: string;
  runtimeState?: Record<string, unknown>;
  entryPayload?: unknown;
  onThemeChange?: (cb: (ev: { theme: "light" | "dark" }) => void) => () => void;
  onLocaleChange?: (cb: (ev: { lang: string }) => void) => () => void;
  on?: (event: string, cb: (payload: unknown) => void) => () => void;
  window: {
    set_title: (args: { title: string }) => Promise<unknown>;
  };
  storage: {
    get: (args: { key: string }) => Promise<{ value: unknown; exists?: boolean; etag?: string | null }>;
    set: (args: { key: string; value: unknown; if_match?: string }) => Promise<unknown>;
    delete: (args: { key: string }) => Promise<unknown>;
  };
  llm: {
    catalog: (args?: { serviceType?: string }) => Promise<{ models?: AnnaLlmCatalogModel[] }>;
    complete: (args: Record<string, unknown>, opts?: { timeoutMs?: number }) => Promise<AnnaLlmCompleteResponse>;
  };
  tools: {
    invoke: (args: {
      tool_id: string;
      method?: string;
      args?: Record<string, unknown>;
      timeoutMs?: number;
    }) => Promise<unknown>;
  };
  mobile?: {
    camera_capture?: (args?: Record<string, unknown>) => Promise<{ dataUrl?: string; base64?: string; mimeType?: string }>;
  };
}

declare global {
  interface Window {
    __ANNA_TOOL_IDS__?: Record<string, string>;
  }
}

export const CALENDAR_EXECUTA_HANDLE = "scan2cal-calendar";
export const DEV_FALLBACK_TOOL_ID = "tool-dev-scan2cal-calendar";

export function getCalendarToolId(): string {
  if (typeof window !== "undefined" && window.__ANNA_TOOL_IDS__?.[CALENDAR_EXECUTA_HANDLE]) {
    return window.__ANNA_TOOL_IDS__[CALENDAR_EXECUTA_HANDLE];
  }
  return DEV_FALLBACK_TOOL_ID;
}

export function isInsideAnnaHost(): boolean {
  if (typeof window === "undefined") return false;
  const qs = new URLSearchParams(window.location.search);
  return qs.has("wid") || qs.has("sdk") || window.parent !== window;
}

let connectPromise: Promise<AnnaRuntimeHandle | null> | null = null;
let cachedRuntime: AnnaRuntimeHandle | null = null;

export async function connectAnnaRuntime(): Promise<AnnaRuntimeHandle | null> {
  if (cachedRuntime) return cachedRuntime;
  if (!connectPromise) {
    connectPromise = (async () => {
      if (typeof window === "undefined" || !isInsideAnnaHost()) {
        return null;
      }
      try {
        // Support per-app origin `?sdk=` URL if provided, else default SDK path.
        const sdkUrl =
          new URLSearchParams(window.location.search).get("sdk") ||
          "/static/anna-apps/_sdk/latest/index.js";
        const mod = (await import(/* @vite-ignore */ sdkUrl)) as {
          AnnaAppRuntime?: { connect: () => Promise<AnnaRuntimeHandle> };
        };
        if (!mod.AnnaAppRuntime?.connect) return null;
        const runtime = await mod.AnnaAppRuntime.connect();
        cachedRuntime = runtime;
        return runtime;
      } catch (err) {
        console.warn("[Scan2Cal] Could not connect to AnnaAppRuntime (running standalone):", err);
        return null;
      }
    })();
  }
  return connectPromise;
}

export function getCachedAnnaRuntime(): AnnaRuntimeHandle | null {
  return cachedRuntime;
}

export function setTestAnnaRuntime(mock: AnnaRuntimeHandle | null): void {
  cachedRuntime = mock;
  connectPromise = mock ? Promise.resolve(mock) : null;
}

// ─── APS storage helpers (falls back cleanly only when opened outside Anna) ─

export async function apsGet<T>(key: string): Promise<T | null> {
  const anna = await connectAnnaRuntime();
  if (anna) {
    try {
      const res = await anna.storage.get({ key });
      if (res && typeof res === "object") {
        if ("exists" in res && res.exists === false) return null;
        return (res.value ?? null) as T | null;
      }
      return null;
    } catch {
      return null;
    }
  }
  // shortcut: fallback for `npm run dev:ui` outside Anna; production always uses APS
  try {
    const raw = window.localStorage.getItem(`s2c_anna_${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function apsSet(key: string, value: unknown): Promise<void> {
  const anna = await connectAnnaRuntime();
  if (anna) {
    await anna.storage.set({ key, value });
    return;
  }
  try {
    window.localStorage.setItem(`s2c_anna_${key}`, JSON.stringify(value));
  } catch {
    // Non-fatal in standalone preview
  }
}

export async function apsDelete(key: string): Promise<void> {
  const anna = await connectAnnaRuntime();
  if (anna) {
    await anna.storage.delete({ key });
    return;
  }
  try {
    window.localStorage.removeItem(`s2c_anna_${key}`);
  } catch {
    // Non-fatal in standalone preview
  }
}
