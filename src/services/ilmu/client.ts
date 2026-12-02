/**
 * ILMU Vision client. Follows the OpenAI-compatible chat completions API
 * documented at https://docs.ilmu.ai (base: https://api.ilmu.ai/v1).
 * Vision content is passed as base64 data-URI image_url parts.
 */
import { getIlmuConfig } from "@/config";

export interface IlmuImagePart {
  type: "image_url";
  image_url: { url: string };
}

export class IlmuApiError extends Error {
  status: number;
  retryable: boolean;
  constructor(message: string, status: number, retryable: boolean) {
    super(message);
    this.name = "IlmuApiError";
    this.status = status;
    this.retryable = retryable;
  }
}

interface ChatMessage {
  role: "system" | "user";
  content: string | (IlmuTextPart | IlmuImagePart)[];
}

interface IlmuTextPart {
  type: "text";
  text: string;
}

export interface ScanRequestOptions {
  language?: "en" | "ms";
  timezone: string;
  todayDate: string; // YYYY-MM-DD context for year-less dates
  signal?: AbortSignal;
}

const SYSTEM_PROMPT = `You are Scan2Cal's document scanner. You analyse images of timetables, exam schedules, assignment lists, event posters, work rosters and screenshots, and extract calendar events.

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

export async function scanDocuments(
  documents: { dataUrl: string; mimeType: string; name: string }[],
  options: ScanRequestOptions
): Promise<string> {
  const { apiKey, baseUrl, visionModel } = getIlmuConfig();
  if (!apiKey) {
    throw new IlmuApiError(
      "The scanning service is not configured. Ask the administrator to set ILMU_API_KEY.",
      503,
      false
    );
  }

  const parts: (IlmuTextPart | IlmuImagePart)[] = [
    {
      type: "text",
      text: `Current date: ${options.todayDate}. Timezone: ${options.timezone}. Response language: ${options.language === "ms" ? "Bahasa Melayu for descriptions" : "English"}. Extract all events from the attached document${documents.length > 1 ? "s" : ""}.`,
    },
  ];
  for (const d of documents) {
    parts.push({ type: "image_url", image_url: { url: d.dataUrl } });
  }

  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: parts },
  ];

  let res: Response;
  try {
    res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: visionModel,
        messages,
        temperature: 0,
        max_tokens: 8000,
        response_format: { type: "json_object" },
      }),
      signal: options.signal ?? AbortSignal.timeout(120_000),
    });
  } catch (err) {
    if ((err as Error).name === "TimeoutError" || (err as Error).name === "AbortError") {
      throw new IlmuApiError("The scan request timed out. Please try again with fewer pages.", 504, true);
    }
    throw new IlmuApiError("Could not reach the ILMU scanning service. Check your connection and retry.", 502, true);
  }

  if (!res.ok) {
    const status = res.status;
    let detail = "";
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      detail = body?.error?.message ?? "";
    } catch { /* ignore body parse errors */ }
    if (status === 401 || status === 403) {
      throw new IlmuApiError("The scanning service rejected its API key. Contact the administrator.", status, false);
    }
    if (status === 429) {
      throw new IlmuApiError("The scanning service is busy right now (rate limited). Please wait a moment and retry.", 429, true);
    }
    throw new IlmuApiError(
      detail || `The scanning service returned an error (${status}).`,
      status,
      status >= 500
    );
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new IlmuApiError("The scanning service returned an empty response.", 502, true);
  }
  return content;
}
