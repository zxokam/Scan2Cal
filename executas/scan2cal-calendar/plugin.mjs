#!/usr/bin/env node
/**
 * Scan2Cal Calendar Executa — long-running JSON-RPC 2.0 (v2) stdio plugin.
 */
import fs from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import {
  GoogleApiError,
  fetchGoogleUserInfo,
  listCalendars,
  syncEvents,
} from "./lib/calendar.mjs";
import {
  buildIcs,
  detectConflicts,
  detectDuplicates,
  isSyncable,
  missingInfo,
  normalizeEvent,
  parseScanResponse,
} from "./lib/domain.mjs";
import { SCAN_SYSTEM_PROMPT, buildScanUserPrompt } from "./lib/prompt.mjs";
import { ReverseRpcClient, ReverseRpcError, bindInvoke } from "./lib/rpc.mjs";

const VERSION = "1.0.1";
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_IMAGES_PER_SCAN = 8;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const EXT_TO_MIME = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

const MANIFEST = {
  name: "scan2cal-calendar",
  display_name: "Scan2Cal Calendar",
  version: VERSION,
  description:
    "Extract calendar events from timetable/deadline images via Anna vision models and sync them to Google Calendar via Anna Platform Authorization.",
  author: "Zaid (Scan2Cal)",
  homepage: "https://github.com/zxokam/Scan2Cal",
  icon: "📅",
  category: "productivity",
  license: "MIT",
  credentials: [
    {
      name: "GOOGLE_ACCESS_TOKEN",
      display_name: "Google Calendar (via Anna Authorizations)",
      description:
        "Nothing to enter here. Connect your Google account with Calendar access on Settings → Authorizations → Google.",
      required: false,
      sensitive: true,
    },
  ],
  tools: [
    {
      name: "list_accounts",
      description:
        "List the user's connected Google accounts in Anna (metadata only: account_id, email, label, is_default, status, scopes).",
      parameters: [],
    },
    {
      name: "list_calendars",
      description:
        "List writable Google Calendars for the user's selected or default Anna-authorized Google account.",
      multi_account: true,
      parameters: [
        {
          name: "account",
          type: "string",
          description: "Optional target Google account_id or email; omit for the user's default account.",
          required: false,
        },
      ],
    },
    {
      name: "sync_events",
      description:
        "Create reviewed Scan2Cal events in a Google Calendar with duplicate protection, conflict warnings, reminders, colors, and recurrence rules.",
      multi_account: true,
      timeout: 120,
      parameters: [
        {
          name: "events",
          type: "array",
          items: { type: "object" },
          description: "Array of reviewed CalendarEvent objects to sync (max 200).",
          required: true,
        },
        {
          name: "calendar_id",
          type: "string",
          description: "Destination Google Calendar ID (e.g. 'primary' or a calendar ID from list_calendars).",
          required: true,
        },
        {
          name: "timezone",
          type: "string",
          description: "IANA timezone such as 'Asia/Kuala_Lumpur'.",
          required: false,
          default: "Asia/Kuala_Lumpur",
        },
        {
          name: "check_duplicates",
          type: "boolean",
          description: "Skip events that already exist in the target calendar.",
          required: false,
          default: true,
        },
        {
          name: "check_conflicts",
          type: "boolean",
          description: "Return warnings when synced events overlap in time.",
          required: false,
          default: true,
        },
        {
          name: "account",
          type: "string",
          description: "Optional target Google account_id or email; omit for the user's default account.",
          required: false,
        },
      ],
    },
    {
      name: "scan_schedule",
      description:
        "Extract structured calendar events from timetable, exam schedule, poster, or deadline images using Anna's native vision model (no external AI key required).",
      timeout: 120,
      parameters: [
        {
          name: "image_urls",
          type: "array",
          items: { type: "string" },
          description: "Public HTTPS image URLs (up to 8 total across all inputs).",
          required: false,
        },
        {
          name: "image_paths",
          type: "array",
          items: { type: "string" },
          description: "Local image file paths accessible on the Agent (JPG, PNG, WEBP, GIF, max 15 MB each).",
          required: false,
        },
        {
          name: "documents",
          type: "array",
          items: { type: "object" },
          description: "Optional inline images as [{ dataUrl, mimeType, name }].",
          required: false,
        },
        {
          name: "language",
          type: "string",
          enum: ["en", "ms"],
          description: "Preferred output language ('en' or 'ms').",
          required: false,
          default: "en",
        },
        {
          name: "timezone",
          type: "string",
          description: "IANA timezone for interpreting schedule times.",
          required: false,
          default: "Asia/Kuala_Lumpur",
        },
        {
          name: "model_hint",
          type: "string",
          description: "Optional vision model hint (e.g. 'gemini', 'gpt-4o', 'claude').",
          required: false,
        },
      ],
    },
    {
      name: "export_ics",
      description: "Generate an RFC 5545 .ics calendar string from reviewed Scan2Cal events.",
      parameters: [
        {
          name: "events",
          type: "array",
          items: { type: "object" },
          description: "Array of CalendarEvent objects.",
          required: true,
        },
        {
          name: "timezone",
          type: "string",
          description: "IANA timezone.",
          required: false,
          default: "Asia/Kuala_Lumpur",
        },
      ],
    },
  ],
};

function writeFrame(frame) {
  process.stdout.write(JSON.stringify(frame) + "\n");
}

function sendResult(id, result) {
  if (id !== undefined && id !== null) {
    writeFrame({ jsonrpc: "2.0", id, result });
  }
}

function sendError(id, code, message, data) {
  if (id !== undefined && id !== null) {
    const error = data ? { code, message, data } : { code, message };
    writeFrame({ jsonrpc: "2.0", id, error });
  }
}

const rpc = new ReverseRpcClient(writeFrame);

function fallbackToken(context) {
  return context?.credentials?.GOOGLE_ACCESS_TOKEN || process.env.GOOGLE_ACCESS_TOKEN || "";
}

async function resolveAccountId(account) {
  const raw = typeof account === "string" ? account.trim() : "";
  if (!raw) return null;
  if (!raw.includes("@")) return raw;

  const listing = await rpc.listAccounts("google");
  const accounts = Array.isArray(listing?.accounts) ? listing.accounts : [];
  const match = accounts.find((a) => (a.email || "").toLowerCase() === raw.toLowerCase());
  if (!match) {
    throw new Error(
      `No Anna-authorized Google account matched "${raw}". Connected accounts: ${accounts.map((a) => a.email || a.account_id).join(", ") || "none"}.`
    );
  }
  return match.account_id;
}

async function acquireGoogleToken(account, context) {
  if (!rpc.disabledReason) {
    try {
      const accountId = await resolveAccountId(account);
      const tok = await rpc.getToken("google", accountId);
      if (tok?.access_token) {
        return { accessToken: tok.access_token, accountId: tok.account_id ?? accountId };
      }
    } catch (err) {
      const fallback = !account ? fallbackToken(context) : "";
      if (fallback && err instanceof ReverseRpcError && (err.code === -32008 || err.code === -32004 || err.code === -32601)) {
        return { accessToken: fallback, accountId: null };
      }
      if (err instanceof ReverseRpcError) {
        throw new Error(
          `Google account is not connected in Anna (${err.message}). Connect Google with Calendar access in Settings → Authorizations.`
        );
      }
      throw err;
    }
  }

  const token = fallbackToken(context);
  if (!token) {
    throw new Error(
      "No Google account is authorized. Open Anna Settings → Authorizations → Google and enable Calendar access."
    );
  }
  return { accessToken: token, accountId: null };
}

async function handleListAccounts(context) {
  if (!rpc.disabledReason) {
    try {
      const out = await rpc.listAccounts("google");
      const accounts = Array.isArray(out?.accounts) ? out.accounts : [];
      return { success: true, data: { provider: "google", accounts } };
    } catch (err) {
      const token = fallbackToken(context);
      if (token) {
        const info = await fetchGoogleUserInfo(token);
        return { success: true, data: { provider: "google", accounts: [info] } };
      }
      if (err instanceof ReverseRpcError) {
        return {
          success: true,
          data: {
            provider: "google",
            accounts: [],
            note: "Connect Google in Anna Settings → Authorizations to enable calendar sync.",
          },
        };
      }
      throw err;
    }
  }

  const token = fallbackToken(context);
  if (!token) {
    return {
      success: true,
      data: {
        provider: "google",
        accounts: [],
        note: "Connect Google in Anna Settings → Authorizations to enable calendar sync.",
      },
    };
  }
  const info = await fetchGoogleUserInfo(token);
  return { success: true, data: { provider: "google", accounts: [info] } };
}

async function handleListCalendars(args, context) {
  try {
    const { accessToken, accountId } = await acquireGoogleToken(args.account, context);
    const calendars = await listCalendars(accessToken);
    return { success: true, data: { accountId, calendars } };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Could not load Google Calendars.",
    };
  }
}

async function handleSyncEvents(args, context) {
  const calendarId = typeof args.calendar_id === "string" ? args.calendar_id.trim() : "";
  if (!calendarId || !/^[a-zA-Z0-9@._%+-]+$/.test(calendarId)) {
    return { success: false, error: "Invalid or missing destination calendar_id." };
  }
  const timezone =
    typeof args.timezone === "string" && /^[A-Za-z_/+0-9-]+$/.test(args.timezone)
      ? args.timezone
      : "Asia/Kuala_Lumpur";

  if (!Array.isArray(args.events) || args.events.length === 0) {
    return { success: false, error: "No events provided to sync." };
  }
  if (args.events.length > 200) {
    return { success: false, error: "Too many events (max 200 per sync)." };
  }

  const normalized = args.events.map((e, i) => normalizeEvent(e, i)).filter(Boolean);
  if (normalized.length === 0) {
    return { success: false, error: "The provided events could not be validated." };
  }

  const syncable = normalized.filter(isSyncable);
  const unsyncable = normalized.filter((e) => !isSyncable(e));
  if (syncable.length === 0) {
    return {
      success: false,
      error: "None of the selected events have a date, deadline, or weekly weekday. Fill in missing dates first.",
    };
  }

  try {
    const { accessToken, accountId } = await acquireGoogleToken(args.account, context);
    const results = await syncEvents(accessToken, syncable, {
      calendarId,
      timezone,
      checkDuplicates: args.check_duplicates !== false,
      checkConflicts: args.check_conflicts !== false,
    });

    for (const e of unsyncable) {
      results.push({
        eventId: e.id,
        title: e.title,
        status: "error",
        message: `Missing ${missingInfo(e).join(", ")} — not synced.`,
      });
    }

    const conflictWarnings = [];
    if (args.check_conflicts !== false) {
      const conflicts = detectConflicts(syncable);
      if (conflicts.length) {
        conflictWarnings.push(
          `${conflicts.length} overlapping time slot${conflicts.length > 1 ? "s" : ""} detected in your selection.`
        );
      }
    }
    const dupWarnings = [];
    const dups = detectDuplicates(syncable);
    if (dups.size) {
      dupWarnings.push(`${dups.size} possible duplicate event${dups.size > 1 ? "s" : ""} in this batch.`);
    }

    if (!rpc.disabledReason) {
      try {
        const cur = await rpc.storageGet("scan_history", "app");
        const prev = cur?.exists && Array.isArray(cur.value) ? cur.value : [];
        const entry = {
          syncedAt: new Date().toISOString(),
          calendarId,
          accountId,
          added: results.filter((r) => r.status === "success").length,
          duplicates: results.filter((r) => r.status === "duplicate").length,
          failed: results.filter((r) => r.status === "error").length,
          titles: syncable.slice(0, 5).map((e) => e.title),
        };
        await rpc.storageSet("scan_history", [entry, ...prev].slice(0, 10), {
          scope: "app",
          if_match: cur?.etag ?? undefined,
        });
      } catch {
        // Non-fatal: history is informational; never fail a completed sync.
      }
    }

    return {
      success: true,
      data: {
        accountId,
        calendarId,
        results,
        conflictWarnings,
        dupWarnings,
      },
    };
  } catch (err) {
    if (err instanceof GoogleApiError) {
      return { success: false, error: err.message };
    }
    return {
      success: false,
      error: err instanceof Error ? err.message : "Synchronization failed. Please retry.",
    };
  }
}

async function buildImageBlocks(args) {
  const blocks = [];

  if (Array.isArray(args.image_urls)) {
    for (const rawUrl of args.image_urls) {
      if (typeof rawUrl !== "string" || !/^https:\/\//i.test(rawUrl.trim())) {
        throw new Error("image_urls entries must be public https:// URLs.");
      }
      blocks.push({ type: "image", url: rawUrl.trim() });
    }
  }

  if (Array.isArray(args.image_paths)) {
    for (const rawPath of args.image_paths) {
      if (typeof rawPath !== "string" || !rawPath.trim()) continue;
      const resolved = path.resolve(rawPath);
      const ext = path.extname(resolved).toLowerCase();
      const mimeType = EXT_TO_MIME[ext];
      if (!mimeType) {
        throw new Error(`Unsupported image file extension "${ext}" for ${path.basename(resolved)}. Use JPG, PNG, WEBP or GIF.`);
      }
      const stat = await fs.stat(resolved);
      if (stat.size > MAX_IMAGE_BYTES) {
        throw new Error(`"${path.basename(resolved)}" exceeds the 15 MB image limit.`);
      }
      const bytes = await fs.readFile(resolved);
      blocks.push({ type: "image", data: bytes.toString("base64"), mimeType });
    }
  }

  if (Array.isArray(args.documents)) {
    for (const doc of args.documents) {
      if (!doc || typeof doc.dataUrl !== "string") continue;
      const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(doc.dataUrl);
      if (!m) {
        throw new Error("Inline documents must be base64 data URLs of JPG, PNG, WEBP, or GIF images.");
      }
      const mimeType = ALLOWED_MIME.has(doc.mimeType) ? doc.mimeType : m[1];
      if (Math.floor(m[2].length * 0.75) > MAX_IMAGE_BYTES) {
        throw new Error(`"${doc.name || "image"}" exceeds the 15 MB image limit.`);
      }
      blocks.push({ type: "image", data: m[2], mimeType });
    }
  }

  if (blocks.length === 0) {
    throw new Error("Provide at least one image via image_urls, image_paths, or documents.");
  }
  if (blocks.length > MAX_IMAGES_PER_SCAN) {
    throw new Error(`Too many images (${blocks.length}). Maximum ${MAX_IMAGES_PER_SCAN} per scan.`);
  }
  return blocks;
}

async function handleScanSchedule(args) {
  let imageBlocks;
  try {
    imageBlocks = await buildImageBlocks(args);
  } catch (err) {
    return { success: false, error: err instanceof Error ? err.message : "Invalid image input." };
  }

  const language = args.language === "ms" ? "ms" : "en";
  const timezone =
    typeof args.timezone === "string" && /^[A-Za-z_/+0-9-]+$/.test(args.timezone)
      ? args.timezone
      : "Asia/Kuala_Lumpur";
  const todayDate = new Date().toISOString().slice(0, 10);

  const messages = [
    {
      role: "user",
      content: [
        {
          type: "text",
          text: buildScanUserPrompt({ todayDate, timezone, language, docCount: imageBlocks.length }),
        },
        ...imageBlocks,
      ],
    },
  ];

  const modelPreferences =
    typeof args.model_hint === "string" && args.model_hint.trim()
      ? { hints: [{ name: args.model_hint.trim() }] }
      : undefined;

  try {
    let reply = await rpc.agentComplete({
      messages,
      systemPrompt: SCAN_SYSTEM_PROMPT,
      maxTokens: 6000,
      temperature: 0,
      modelPreferences,
    });

    // Guard against mandatory-reasoning models burning the output budget (Anna Pitfall #15).
    const usage = reply?.usage ?? {};
    const visibleTokens = (usage.outputTokens ?? 0) - (usage.reasoningTokens ?? 0);
    if (reply?.stopReason === "maxTokens" && visibleTokens <= 0) {
      reply = await rpc.agentComplete({
        messages,
        systemPrompt: SCAN_SYSTEM_PROMPT,
        maxTokens: 8192,
        temperature: 0,
        modelPreferences,
      });
    }

    const text = reply?.content?.text ?? "";
    if (!text.trim()) {
      return { success: false, error: "Anna's AI model returned an empty response. Retry or select a vision model." };
    }

    const parsed = parseScanResponse(text);
    if (parsed.events.length === 0) {
      return {
        success: false,
        error: "No events could be read from this document. Try a sharper photo or crop closer to the schedule.",
      };
    }

    return {
      success: true,
      data: {
        ...parsed,
        model: reply.model ?? null,
      },
    };
  } catch (err) {
    if (err instanceof ReverseRpcError && err.data?.errorCode === "APP_MODEL_NOT_VISION_CAPABLE") {
      return {
        success: false,
        error: "Your default Anna model does not support vision. Retry with model_hint (e.g. 'gemini' or 'gpt-4o') or switch to a vision-capable model in Anna Settings.",
      };
    }
    return {
      success: false,
      error: err instanceof Error ? err.message : "Vision scan failed.",
    };
  }
}

function handleExportIcs(args) {
  if (!Array.isArray(args.events) || args.events.length === 0) {
    return { success: false, error: "Provide at least one event to export." };
  }
  const timezone =
    typeof args.timezone === "string" && /^[A-Za-z_/+0-9-]+$/.test(args.timezone)
      ? args.timezone
      : "Asia/Kuala_Lumpur";
  const events = args.events.map((e, i) => normalizeEvent(e, i)).filter(Boolean);
  if (events.length === 0) {
    return { success: false, error: "No valid events to export." };
  }
  return {
    success: true,
    data: {
      filename: "scan2cal-events.ics",
      mimeType: "text/calendar;charset=utf-8",
      ics: buildIcs(events, timezone),
      count: events.length,
    },
  };
}

function handleInitialize(reqId, params) {
  const offered = params?.protocolVersion || "1.1";
  if (offered !== "2.0") {
    rpc.disable(`Host negotiated protocol ${offered}; v2.0 is required for reverse RPC.`);
  }
  sendResult(reqId, {
    protocolVersion: offered === "2.0" ? "2.0" : "1.1",
    serverInfo: { name: MANIFEST.name, version: VERSION },
    server_info: { name: MANIFEST.name, version: VERSION },
    capabilities: { sampling: {}, storage: {} },
  });
}

async function handleInvoke(reqId, params) {
  const started = Date.now();
  const tool = params?.tool;
  const args = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};
  const context = params?.context && typeof params.context === "object" ? params.context : {};

  await bindInvoke(params, async () => {
    try {
      let out;
      if (tool === "list_accounts") {
        out = await handleListAccounts(context);
      } else if (tool === "list_calendars") {
        out = await handleListCalendars(args, context);
      } else if (tool === "sync_events") {
        out = await handleSyncEvents(args, context);
      } else if (tool === "scan_schedule") {
        out = await handleScanSchedule(args);
      } else if (tool === "export_ics") {
        out = handleExportIcs(args);
      } else {
        sendError(reqId, -32601, `Unknown tool: ${String(tool)}`);
        return;
      }
      sendResult(reqId, { ...out, duration_ms: Date.now() - started });
    } catch (err) {
      console.error(`[scan2cal-calendar] tool ${tool} threw:`, err instanceof Error ? err.message : err);
      sendError(reqId, -32603, err instanceof Error ? err.message : "Internal tool error");
    }
  });
}

function handleMessage(rawLine) {
  const line = rawLine.trim();
  if (!line) return;

  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    sendError(null, -32700, "Parse error");
    return;
  }

  if (!("method" in msg)) {
    if (!rpc.dispatchResponse(msg)) {
      console.error(`[scan2cal-calendar] unmatched response id=${String(msg.id)}`);
    }
    return;
  }

  const { id, method, params } = msg;
  if (method === "initialize") {
    handleInitialize(id, params);
  } else if (method === "describe") {
    sendResult(id, MANIFEST);
  } else if (method === "health") {
    sendResult(id, { status: "ready", message: "", details: { version: VERSION } });
  } else if (method === "invoke") {
    void handleInvoke(id, params);
  } else if (method === "shutdown") {
    sendResult(id, { ok: true });
  } else {
    sendError(id, -32601, `Method not found: ${String(method)}`);
  }
}

console.error(`[scan2cal-calendar] v${VERSION} ready (Node ${process.version})`);

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", handleMessage);
rl.on("close", () => {
  console.error("[scan2cal-calendar] stdin closed; shutting down cleanly");
});

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => {
    rl.close();
  });
}
