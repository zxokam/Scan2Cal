/**
 * Anna native Vision scanner powered by `anna.llm.catalog` + `anna.llm.complete`.
 * Runs directly through Anna's Host API (no ILMU API key, billed to each user's
 * own Anna credits, supports up to 20 MB per image without hitting tools.invoke's
 * 4 MiB NATS payload ceiling).
 */
import type { ScanDocument, ScanResult } from "@/types";
import { parseScanResponse } from "@/utils/aiValidation";
import {
  connectAnnaRuntime,
  type AnnaLlmCatalogModel,
  type AnnaRuntimeHandle,
} from "./runtime";

export const SCAN_SYSTEM_PROMPT = `You are Scan2Cal's document scanner. You analyse images of timetables, exam schedules, assignment lists, event posters, work rosters and screenshots, and extract calendar events.

STRICT RULES:
- Extract ONLY information visibly present in the document. NEVER invent dates, years, times, locations or titles.
- If a date is written without a year, set "yearInferred": true. Use the provided current date to infer the most plausible year (prefer the semester in progress).
- If the time is ambiguous or missing, leave it null and add the field name to "uncertainFields".
- Mark any value you are not fully confident about in "uncertainFields" (e.g. ["endTime","location"]).
- Return ONLY valid JSON. No prose, no markdown fences.

WEEKLY TIMETABLE GRIDS (rows = days Mon-Sun, columns = time slots) — read them like this:
- ONE event per distinct class session. The same subject code on different days or at different times is a SEPARATE event, never a duplicate — a subject with several lectures/labs per week is normal. Extract every session you can see.
- Consecutive time columns holding the SAME subject code, group and room on one row form a SINGLE session spanning the whole block: a cell pair at "07:00 - 07:50" and "08:00 - 08:50" is one 07:00-08:50 session. Do NOT emit one event per column, and never emit the same session twice.
- Each grid session gets "date": null, recurrence: {"freq":"weekly","byDay":[<weekday of its row>],"until":null}, the block's start/end times, and category "class". Weekday numbers: Sun=0, Mon=1, Tue=2, Wed=3, Thu=4, Fri=5, Sat=6.
- Empty day rows (weekends with no cells) produce no events.

For other weekly patterns (class every Monday on a poster), set recurrence: {"freq":"weekly","byDay":[1],"until":null} and leave "date" null ONLY if no session date is visible; the app will ask the user for semester dates. If any concrete first date is visible, fill "date".

OUTPUT JSON SCHEMA:
{
  "language": "en" | "ms",
  "documentType": "university-timetable" | "school-timetable" | "exam-schedule" | "assignment-list" | "event-poster" | "work-schedule" | "meeting-schedule" | "other",
  "notes": ["optional warnings, e.g. 'low image quality on page 2'"],
  "events": [
    {
      "title": "string (required if possible)",
      "subject": "string|null",
      "subjectCode": "string|null",
      "date": "YYYY-MM-DD|null",
      "yearInferred": true|false,
      "startTime": "HH:MM (24h)|null",
      "endTime": "HH:MM (24h)|null",
      "deadline": "YYYY-MM-DDTHH:MM|null",
      "location": "string|null",
      "description": "string|null",
      "organizer": "string|null",
      "category": "class|assignment|exam|event|meeting|work|appointment|other",
      "recurrence": {"freq":"weekly|daily|monthly","byDay":[0-6],"until":"YYYY-MM-DD|null","excludedDates":["YYYY-MM-DD"]}|null,
      "reminders": [{"minutes": 30}],
      "uncertainFields": ["field names"],
      "confidence": "high|medium|low"
    }
  ]
}

Date formats to expect (Malaysian context): 15/03/2026, 15/3/26, 15 Mac 2026, 15 March 2026, 2026-03-15, "Setiap Isnin" (every Monday). Times: 8:00 AM, 8.00 pagi, 2.30 petang, 14:00, 8.30-10.00.`;

export interface VisionModelOption {
  modelName: string;
  displayName: string;
  isUserPreferred: boolean;
  costMultiplier?: number;
}

export interface ScanWithAnnaOptions {
  language: "en" | "ms";
  timezone: string;
  todayDate?: string;
  preferredModel?: string | null;
  runtime?: AnnaRuntimeHandle | null;
}

export interface AnnaScanOutcome extends ScanResult {
  model?: string;
}

export async function listVisionModels(runtimeOverride?: AnnaRuntimeHandle | null): Promise<VisionModelOption[]> {
  const anna = runtimeOverride ?? (await connectAnnaRuntime());
  if (!anna?.llm?.catalog) return [];
  try {
    const res = await anna.llm.catalog({ serviceType: "text" });
    const models: AnnaLlmCatalogModel[] = Array.isArray(res?.models) ? res.models : [];
    return models
      .filter((m) => m.capabilities?.supportsVision !== false)
      .map((m) => ({
        modelName: m.modelName,
        displayName: m.displayName || m.modelName,
        isUserPreferred: Boolean(m.isUserPreferred),
        costMultiplier: m.pricing?.costMultiplier,
      }));
  } catch {
    return [];
  }
}

function buildImageBlock(doc: ScanDocument): { type: "image"; data: string; mimeType: string } {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(doc.dataUrl);
  if (!match) {
    throw new Error(`"${doc.name}" is not a valid base64 image.`);
  }
  return {
    type: "image",
    data: match[2],
    mimeType: doc.mimeType || match[1],
  };
}

function extractErrorCode(err: unknown): string {
  if (!err || typeof err !== "object") return "";
  const e = err as { code?: string; data?: { errorCode?: string }; details?: { errorCode?: string } };
  return e.data?.errorCode || e.details?.errorCode || e.code || "";
}

async function resolveVisionModelHint(
  anna: AnnaRuntimeHandle,
  preferredModel?: string | null
): Promise<string | null> {
  if (preferredModel) return preferredModel;
  try {
    const res = await anna.llm.catalog({ serviceType: "text" });
    const models = Array.isArray(res?.models) ? res.models : [];
    const userPref = models.find((m) => m.isUserPreferred);
    // If user's default model supports vision, omit modelPreferences so their exact default runs.
    if (userPref && userPref.capabilities?.supportsVision) return null;
    const visionFallback = models.find((m) => m.capabilities?.supportsVision);
    return visionFallback?.modelName ?? null;
  } catch {
    return null;
  }
}

export async function scanDocumentsWithAnna(
  documents: ScanDocument[],
  options: ScanWithAnnaOptions
): Promise<AnnaScanOutcome> {
  if (!documents.length) {
    throw new Error("Add at least one image or PDF before scanning.");
  }

  const anna = options.runtime ?? (await connectAnnaRuntime());
  if (!anna?.llm?.complete) {
    throw new Error(
      "Anna LLM runtime is unavailable. Launch this app inside Anna (or via `anna-app dev` while logged in)."
    );
  }

  const todayDate = options.todayDate ?? new Date().toISOString().slice(0, 10);
  const langLabel = options.language === "ms" ? "Bahasa Melayu for descriptions" : "English";
  const contentBlocks: Array<{ type: "text"; text: string } | { type: "image"; data: string; mimeType: string }> = [
    {
      type: "text",
      text: `Current date: ${todayDate}. Timezone: ${options.timezone}. Response language: ${langLabel}. Extract all events from the attached document${documents.length > 1 ? "s" : ""} and reply with valid JSON only.`,
    },
    ...documents.map(buildImageBlock),
  ];

  const hint = await resolveVisionModelHint(anna, options.preferredModel);
  const buildArgs = (maxTokens: number, modelHint: string | null) => ({
    messages: [{ role: "user", content: contentBlocks }],
    systemPrompt: SCAN_SYSTEM_PROMPT,
    maxTokens,
    temperature: 0,
    thinking: false,
    ...(modelHint ? { modelPreferences: { hints: [{ name: modelHint }] } } : {}),
  });

  let reply;
  try {
    reply = await anna.llm.complete(buildArgs(6000, hint), { timeoutMs: 180_000 });
  } catch (err) {
    const code = extractErrorCode(err);
    if (code === "APP_MODEL_NOT_VISION_CAPABLE") {
      // Retry once targeting a vision-capable model from the catalog if available.
      const models = await listVisionModels(anna);
      const fallback = models.find((m) => m.modelName !== hint);
      if (fallback) {
        reply = await anna.llm.complete(buildArgs(6000, fallback.modelName), { timeoutMs: 180_000 });
      } else {
        throw new Error(
          "Your current Anna model does not support images. Pick a vision-capable model (such as Gemini, GPT-4o, or Claude) in Settings."
        );
      }
    } else if (code === "quota_exceeded" || code === "APP_QUOTA_EXCEEDED") {
      throw new Error("Insufficient Anna credits to run this vision scan. Top up your Anna credits and retry.");
    } else if (code === "not_implemented" || code === "llm_disabled") {
      throw new Error("Anna LLM is disabled in this session. Log in with `anna-app login` and run `anna-app dev`.");
    } else {
      throw err instanceof Error ? err : new Error("Vision scan failed.");
    }
  }

  // Retry once with full sync cap if a mandatory-reasoning model spent all tokens thinking (Anna Pitfall #15).
  const usage = reply.usage ?? {};
  const visibleTokens = (usage.outputTokens ?? 0) - (usage.reasoningTokens ?? 0);
  if (reply.stopReason === "maxTokens" && visibleTokens <= 0) {
    reply = await anna.llm.complete(buildArgs(8192, hint), { timeoutMs: 180_000 });
  }

  const text = reply.content?.text ?? "";
  if (!text.trim()) {
    throw new Error("Anna's vision model returned an empty response. Please retry.");
  }

  const parsed = parseScanResponse(text);
  if (parsed.events.length === 0) {
    throw new Error(
      "No events could be read from this document. Try a sharper photo with better lighting, or crop closer to the timetable."
    );
  }

  return {
    ...parsed,
    model: reply.model,
  };
}
