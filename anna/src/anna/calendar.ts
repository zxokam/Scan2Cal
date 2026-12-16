/**
 * Client for invoking the bundled `scan2cal-calendar` Executa via `anna.tools.invoke`.
 * All Google OAuth token resolution and Google Calendar API calls run inside the Executa,
 * so raw OAuth tokens never enter the browser iframe.
 */
import type { CalendarEvent, CalendarListEntry, SyncResultItem } from "@/types";
import { connectAnnaRuntime, getCalendarToolId, type AnnaRuntimeHandle } from "./runtime";

export interface AnnaGoogleAccount {
  account_id: string;
  email: string;
  label?: string;
  is_default?: boolean;
  status?: string;
  scopes?: string[];
}

export interface SyncCalendarResponse {
  accountId: string | null;
  calendarId: string;
  results: SyncResultItem[];
  conflictWarnings: string[];
  dupWarnings: string[];
}

interface ExecutaEnvelope<T> {
  success?: boolean;
  data?: T;
  error?: string;
  result?: ExecutaEnvelope<T> | T;
}

function unwrapExecuta<T>(raw: unknown): T {
  const top = (raw && typeof raw === "object" ? raw : {}) as ExecutaEnvelope<T>;
  const inner = (top.result && typeof top.result === "object" ? top.result : top) as ExecutaEnvelope<T>;
  if (inner.success === false) {
    throw new Error(inner.error || "Calendar tool returned an error.");
  }
  if ("data" in inner && inner.data !== undefined) {
    return inner.data as T;
  }
  return inner as unknown as T;
}

function formatInvokeError(err: unknown): Error {
  if (err && typeof err === "object") {
    const e = err as { code?: string; message?: string };
    if (e.code === "agent_waking") {
      return new Error("Your Anna Agent is waking up. Please wait a few seconds and try again.");
    }
    if (e.code === "executa_not_deployed") {
      return new Error("The Scan2Cal Calendar tool is still deploying on your Agent. Retry in a moment.");
    }
    if (e.code === "agent_unavailable") {
      return new Error("Your Anna Agent is offline. Start your Agent or open Anna Cloud Agent and retry.");
    }
    if (e.code === "tool_timeout") {
      return new Error("Google Calendar sync timed out. Check your connection and retry failed events.");
    }
    if (e.message) return new Error(e.message);
  }
  return new Error("Could not reach the Scan2Cal Calendar Executa.");
}

async function callCalendarExecuta<T>(
  method: string,
  args: Record<string, unknown>,
  opts: { timeoutMs?: number; runtime?: AnnaRuntimeHandle | null } = {}
): Promise<T> {
  const anna = opts.runtime ?? (await connectAnnaRuntime());
  if (!anna?.tools?.invoke) {
    throw new Error("Scan2Cal Calendar tool requires running inside Anna (or `anna-app dev`).");
  }
  try {
    const raw = await anna.tools.invoke({
      tool_id: getCalendarToolId(),
      method,
      args,
      timeoutMs: opts.timeoutMs ?? 60_000,
    });
    return unwrapExecuta<T>(raw);
  } catch (err) {
    throw formatInvokeError(err);
  }
}

export async function listGoogleAccounts(
  runtime?: AnnaRuntimeHandle | null
): Promise<{ accounts: AnnaGoogleAccount[]; note?: string }> {
  return callCalendarExecuta<{ accounts: AnnaGoogleAccount[]; note?: string }>(
    "list_accounts",
    {},
    { timeoutMs: 30_000, runtime }
  );
}

export async function listGoogleCalendars(
  accountId?: string | null,
  runtime?: AnnaRuntimeHandle | null
): Promise<{ accountId: string | null; calendars: CalendarListEntry[] }> {
  return callCalendarExecuta<{ accountId: string | null; calendars: CalendarListEntry[] }>(
    "list_calendars",
    accountId ? { account: accountId } : {},
    { timeoutMs: 30_000, runtime }
  );
}

export async function syncGoogleEvents(
  params: {
    events: CalendarEvent[];
    calendarId: string;
    timezone: string;
    accountId?: string | null;
    checkDuplicates?: boolean;
    checkConflicts?: boolean;
  },
  runtime?: AnnaRuntimeHandle | null
): Promise<SyncCalendarResponse> {
  return callCalendarExecuta<SyncCalendarResponse>(
    "sync_events",
    {
      events: params.events,
      calendar_id: params.calendarId,
      timezone: params.timezone,
      check_duplicates: params.checkDuplicates !== false,
      check_conflicts: params.checkConflicts !== false,
      ...(params.accountId ? { account: params.accountId } : {}),
    },
    { timeoutMs: 90_000, runtime }
  );
}
