/**
 * Validates and normalises raw ILMU Vision JSON into CalendarEvent[].
 * AI output is untrusted: every field is checked, unknown values dropped,
 * missing critical fields flagged as "uncertain" for user confirmation.
 * Nothing is ever invented here — if it's not in the AI output, it stays null.
 */
import type { CalendarEvent, EventCategory, Reminder } from "@/types";
import {
  isValidDateStr,
  isValidTimeStr,
  normalizeTime,
  isValidWeekdayNum,
  parseWeekdayList,
} from "./datetime";

const VALID_CATEGORIES: EventCategory[] = [
  "class", "assignment", "exam", "event", "meeting", "work", "appointment", "other",
];

const VALID_COLORS = new Set([
  "tomato", "flamingo", "tangerine", "banana", "sage", "basil",
  "peacock", "blueberry", "lavender", "grape", "graphite",
]);

function str(v: unknown, maxLen = 300): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  if (!s) return undefined;
  return s.slice(0, maxLen);
}

function safeReminders(v: unknown): Reminder[] {
  if (!Array.isArray(v)) return [];
  const mapped: Reminder[] = [];
  for (const r of v) {
    if (typeof r === "number") {
      if (r > 0 && r <= 40320) mapped.push({ minutes: r, method: "notification" });
    } else if (r && typeof r === "object") {
      const o = r as Record<string, unknown>;
      const min = Number(o.minutes ?? o.minutesBefore ?? 30);
      const method = o.method === "email" ? "email" : "notification";
      if (min > 0 && min <= 40320) mapped.push({ minutes: min, method });
    }
  }
  return mapped.slice(0, 5);
}

function safeRecurrence(v: unknown): CalendarEvent["recurrence"] {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const freq = o.freq ?? o.frequency;
  if (freq !== "weekly" && freq !== "daily" && freq !== "monthly") return null;
  // Weekly timetables often carry no semester dates, so the model returns
  // until: null. Keep the rule — the review UI collects the end date before
  // sync; a null until must never produce an indefinite recurrence.
  const rawUntil = o.until ?? o.endDate;
  let until: string | null;
  if (rawUntil === null || rawUntil === undefined || rawUntil === "") {
    until = null;
  } else if (isValidDateStr(rawUntil) && rawUntil >= "2000-01-01") {
    until = rawUntil;
  } else {
    return null; // malformed end date — drop the whole rule
  }
  const excluded = Array.isArray(o.excludedDates)
    ? o.excludedDates.filter(isValidDateStr)
    : [];
  const byDayRaw = o.byDay ?? o.weekdays;
  const byDay = parseWeekdayList(byDayRaw).filter(isValidWeekdayNum) as (0 | 1 | 2 | 3 | 4 | 5 | 6)[];
  return { freq, until, excludedDates: excluded, byDay: byDay.length ? byDay : undefined };
}

/**
 * Normalise one raw event object. Preserves identity fields (id, selected,
 * colorId, reminders, recurrence) when already present — the sync route
 * re-runs this on client-reviewed events, and the review UI correlates sync
 * results by id. Returns events with uncertainFields so the UI can highlight
 * what needs the user's attention.
 */
export function normalizeEvent(raw: unknown, idx: number): CalendarEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const prev = raw as Partial<CalendarEvent>;

  const title = str(o.title ?? o.eventTitle ?? o.name, 160);
  const subject = str(o.subject ?? o.subjectName, 160);
  const subjectCode = str(o.subjectCode ?? o.code, 40);
  const rawDate = o.date ?? o.eventDate;
  const date = isValidDateStr(rawDate) ? rawDate : null;
  const rawDeadlineDate = o.deadline ?? o.dueDate;
  const deadlineDate = isValidDateStr(rawDeadlineDate) ? rawDeadlineDate : null;

  const startTime = normalizeTime(o.startTime ?? o.start ?? o.from);
  const endTime = normalizeTime(o.endTime ?? o.end ?? o.to);
  // Deadline datetime: "2026-03-15T23:59" or time-only
  let deadline: string | null = null;
  const rawDeadline = o.deadline ?? o.dueDate;
  if (typeof rawDeadline === "string") {
    const dt = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(rawDeadline);
    if (dt && isValidDateStr(dt[1])) {
      const t = normalizeTime(dt[2]);
      deadline = t ? `${dt[1]}T${t}` : `${dt[1]}T23:59`;
    }
  }
  if (!deadline && deadlineDate) {
    deadline = `${deadlineDate}T${normalizeTime(o.deadlineTime ?? "23:59") ?? "23:59"}`;
  }

  const categoryRaw = (o.category ?? o.type ?? "other") as EventCategory;
  const category = VALID_CATEGORIES.includes(categoryRaw) ? categoryRaw : "other";
  const colorId = typeof o.colorId === "string" && VALID_COLORS.has(o.colorId) ? o.colorId : undefined;

  const effectiveTitle = title ?? subject ?? subjectCode;
  if (!effectiveTitle && !date && !deadlineDate) return null; // nothing usable

  const uncertain: string[] = [];
  if (!effectiveTitle) uncertain.push("title");
  if (!date && !deadlineDate) uncertain.push("date");
  if (date && !startTime) uncertain.push("startTime");
  if (date && startTime && !endTime) uncertain.push("endTime");
  if (o.confidence === "low" || o.uncertain === true) {
    if (typeof o.uncertainFields === "string" && o.uncertainFields) {
      uncertain.push(...o.uncertainFields.split(/[,;]+/).map((s) => s.trim()).filter(Boolean).slice(0, 8));
    } else {
      uncertain.push("ai");
    }
  }

  // safeRecurrence validates both AI output and round-tripped review-UI
  // events; never trust client-provided recurrence blindly.
  const recurrence = safeRecurrence(o.recurrence);
  if (recurrence && !date) uncertain.push("recurrenceStart");
  if (recurrence && !recurrence.until) uncertain.push("recurrenceUntil");

  // safeReminders handles both AI output and round-tripped review-UI events
  // (preserving the method field); re-validates every entry either way.
  const reminders = safeReminders(o.reminders);

  // Preserved color must still be a valid Google color id
  const preservedColor =
    typeof prev.colorId === "string" && VALID_COLORS.has(prev.colorId) ? prev.colorId : undefined;

  return {
    id: typeof prev.id === "string" && prev.id ? prev.id : `evt-${idx}-${Date.now().toString(36)}`,
    title: effectiveTitle ?? "Untitled event",
    subject,
    subjectCode,
    date,
    startTime,
    endTime,
    deadline,
    location: str(o.location ?? o.venue, 200),
    description: str(o.description ?? o.notes, 1000),
    organizer: str(o.organizer ?? o.lecturer, 160),
    category,
    colorId: colorId ?? preservedColor,
    reminders: reminders,
    recurrence,
    uncertainFields: [...new Set(uncertain)],
    selected: typeof prev.selected === "boolean" ? prev.selected : true,
  };
}

/**
 * Timetable models often emit the same grid session twice (once per merged
 * time-column). An event is an exact duplicate only when title, day-of-week,
 * start and end times, and location all match — multiple sessions of one
 * subject per week are legitimate and must survive.
 */
function duplicateKey(e: CalendarEvent): string {
  const days = e.recurrence?.byDay ?? [];
  return [
    e.title.trim().toLowerCase(),
    e.date ?? "",
    e.recurrence ? `w${days.join(",")}` : "",
    e.startTime ?? "",
    e.endTime ?? "",
    (e.location ?? "").trim().toLowerCase(),
  ].join("|");
}

function dedupEvents(e: CalendarEvent, idx: number, all: CalendarEvent[]): boolean {
  if (idx === 0) return true;
  const key = duplicateKey(e);
  return !all.slice(0, idx).some((prev) => duplicateKey(prev) === key);
}

export interface ScanParseOutput {
  events: CalendarEvent[];
  language: "en" | "ms";
  documentTypeHint?: string;
  notes: string[];
}

/**
 * Extract the first balanced JSON object/array from model text
 * (handles ```json fences and prose around them).
 */
export function extractJson(text: string): unknown | null {
  if (typeof text !== "string" || !text.trim()) return null;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const candidate = fenced ? fenced[1] : text;
  const trimmed = candidate.trim();
  const attempts = [trimmed];
  // Allow trailing prose after the JSON body.
  for (const opener of ["{", "["]) {
    const start = trimmed.indexOf(opener);
    if (start >= 0) {
      const closer = opener === "{" ? "}" : "]";
      const end = trimmed.lastIndexOf(closer);
      if (end > start) attempts.push(trimmed.slice(start, end + 1));
    }
  }
  for (const a of attempts) {
    try {
      return JSON.parse(a);
    } catch { /* try next */ }
  }
  return null;
}

export function parseScanResponse(text: string): ScanParseOutput {
  const parsed = extractJson(text);
  if (parsed === null) throw new Error("The AI response was not valid JSON.");
  const root = parsed as Record<string, unknown>;
  const eventsRaw = Array.isArray(root.events) ? root.events : Array.isArray(root) ? parsed : null;
  if (!eventsRaw) throw new Error("The AI response did not contain an events list.");

  const events = (eventsRaw as unknown[])
    .map((e, i) => normalizeEvent(e, i))
    .filter((e): e is CalendarEvent => e !== null)
    .filter(dedupEvents)
    .slice(0, 100);

  const lang = root.language === "ms" ? "ms" : "en";
  const notes = Array.isArray(root.notes)
    ? (root.notes as unknown[]).filter((n): n is string => typeof n === "string").slice(0, 6)
    : [];
  return {
    events,
    language: lang,
    documentTypeHint: typeof root.documentType === "string" ? root.documentType : undefined,
    notes,
  };
}
