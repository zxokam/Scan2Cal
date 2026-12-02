/**
 * Date/time helpers. All dates are stored as YYYY-MM-DD and times as HH:MM
 * (24h) in the user's chosen timezone. Google/ICS conversion combines them
 * with the timezone name — no local Date arithmetic on wall times.
 */

export const MS_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function isValidDateStr(d: unknown): d is string {
  return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d));
}

export function isValidTimeStr(t: unknown): t is string {
  if (typeof t !== "string") return false;
  if (!/^\d{2}:\d{2}$/.test(t)) return false;
  const [h, m] = t.split(":").map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Parse "YYYY-MM-DD" into a UTC-anchored Date (no TZ shifting). */
export function parseDate(d: string): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

export function addDays(d: string, days: number): string {
  const date = parseDate(d);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weekdayNum(d: string): number {
  return parseDate(d).getUTCDay();
}

/**
 * Malaysian date text often omits the year ("15/3", "15 Mac").
 * Anchor an ambiguous year to `contextYear` (e.g. semester year) when provided,
 * otherwise the current year — but only when the day+month fully resolved.
 */
export function resolveYear(possibleYear: unknown, contextYear?: number): number | undefined {
  if (typeof possibleYear === "number" && possibleYear >= 2000 && possibleYear <= 2099) {
    return possibleYear;
  }
  if (contextYear && contextYear >= 2000 && contextYear <= 2099) return contextYear;
  return new Date().getFullYear();
}

export function buildDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Anchor date for a dateless recurring event: the first matching weekday
 * on/after `from` (typically today). Returns null when no weekday is given.
 */
export function firstMatchingWeekday(from: string, weekdays: number[] | undefined): string | null {
  if (!weekdays?.length) return null;
  let cursor = from;
  for (let i = 0; i < 7; i++) {
    if (weekdays.includes(weekdayNum(cursor))) return cursor;
    cursor = addDays(cursor, 1);
  }
  return null; // unreachable with valid weekday numbers
}

/** Default semester length when the user leaves "repeats until" blank. */
export function defaultSemesterEnd(from: string, weeks = 14): string {
  return addDays(from, weeks * 7 - 1);
}

const MONTHS_EN = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];
const MONTHS_MS = [
  "januari", "februari", "mac", "april", "mei", "jun",
  "julai", "ogos", "september", "oktober", "november", "disember",
];
const WEEKDAY_LOOKUP: Record<string, number> = {
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
  ahad: 0, isnin: 1, selasa: 2, rabu: 3, khamis: 4, jumaat: 5, sabtu: 6,
  sel: 2, kha: 4, jum: 5, sab: 6,
};

export function lookupMonth(name: unknown): number | undefined {
  if (typeof name !== "string") return undefined;
  const n = name.trim().toLowerCase();
  const i = MONTHS_EN.findIndex((m) => m.startsWith(n) && n.length >= 3);
  if (i >= 0) return i + 1;
  const j = MONTHS_MS.findIndex((m) => m.startsWith(n) && n.length >= 3);
  if (j >= 0) return j + 1;
  return undefined;
}

export function lookupWeekday(name: unknown): number | undefined {
  if (typeof name !== "string") return undefined;
  const w = name.trim().toLowerCase().replace(/(esday|day|urs|urday)$/, "");
  return WEEKDAY_LOOKUP[w.slice(0, 3)] ?? WEEKDAY_LOOKUP[w];
}

/** Normalise "8.30", "8:30 AM", "8.30 pagi" → "08:30". Returns null if unparseable. */
export function normalizeTime(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  let s = String(raw).trim().toLowerCase();

  const amPm = /(a\.?m\.?|p\.?m\.?|pagi|tengah hari|petang|malam)\s*$/.exec(s);
  let suffix: string | null = null;
  if (amPm) {
    suffix = amPm[1];
    s = s.slice(0, s.length - amPm[1].length).trim();
  }

  const m = /^(\d{1,2})[.:](\d{2})$/.exec(s) ?? /^(\d{1,2})$/.exec(s);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  if (h > 24 || min > 59) return null;
  if (h === 24) h = 0;

  if (suffix) {
    // "pagi" (morning) is AM despite starting with 'p'
    const isPM = /^p\.?m/.test(suffix) || /^(tengah|petang|malam)/.test(suffix);
    if (isPM) {
      if (h < 12) h += 12;
    } else if (h === 12) {
      h = 0;
    }
  }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(total: number): string {
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function addMinutes(t: string, minutes: number): string {
  return minutesToTime(timeToMinutes(t) + minutes);
}

export function isValidWeekdayNum(n: unknown): n is 0 | 1 | 2 | 3 | 4 | 5 | 6 {
  return typeof n === "number" && n >= 0 && n <= 6 && Number.isInteger(n);
}

/** "Mon,Wed" / ["ISNIN", "Selasa"] / 1 → [1, 2]. */
export function parseWeekdayList(input: unknown): number[] {
  const parts: unknown[] = Array.isArray(input) ? input : typeof input === "string" ? input.split(/[,\/\s]+/) : [input];
  const out = new Set<number>();
  for (const p of parts) {
    if (isValidWeekdayNum(p)) out.add(p);
    else {
      const w = lookupWeekday(p);
      if (w !== undefined) out.add(w);
    }
  }
  return [...out].sort((a, b) => a - b);
}

// ─── Recurrence expansion (used for calendar preview & ICS) ────────────────

export interface Occurrence {
  date: string;
  startTime: string;
  endTime: string;
}

/**
 * Expand a weekly/daily/monthly rule between until-date and exclusions.
 * Daily/monthly occurrences keep the anchor's weekday/day-of-month from the
 * seed date. Maximum 400 occurrences as a safety cap.
 */
export function expandRecurrence(
  seedDate: string,
  startTime: string,
  endTime: string,
  freq: "weekly" | "daily" | "monthly",
  byDay: number[] | undefined,
  until: string,
  excludedDates: string[]
): Occurrence[] {
  const excluded = new Set(excludedDates);
  const out: Occurrence[] = [];
  const cap = 400;
  let cursor = seedDate;
  const safetyDate = addDays(until, 1);

  if (freq === "weekly") {
    const weekdays = byDay?.length ? byDay : [weekdayNum(seedDate)];
    // Jump to the first matching weekday on/after the seed.
    while (!weekdays.includes(weekdayNum(cursor)) && cursor <= safetyDate) {
      cursor = addDays(cursor, 1);
    }
    while (cursor <= until && out.length < cap) {
      if (weekdays.includes(weekdayNum(cursor)) && !excluded.has(cursor)) {
        out.push({ date: cursor, startTime, endTime });
      }
      cursor = addDays(cursor, 1);
    }
  } else if (freq === "daily") {
    while (cursor <= until && out.length < cap) {
      if (!excluded.has(cursor)) out.push({ date: cursor, startTime, endTime });
      cursor = addDays(cursor, 1);
    }
  } else {
    // monthly: same day-of-month as seed
    const seed = parseDate(seedDate);
    let y = seed.getUTCFullYear();
    let mo = seed.getUTCMonth();
    const dayOfMonth = seed.getUTCDate();
    for (let i = 0; i < 60 && out.length < cap; i++) {
      const d = buildDate(y, mo + 1, dayOfMonth);
      if (d && d >= seedDate && d <= until && !excluded.has(d)) {
        out.push({ date: d, startTime, endTime });
      }
      mo += 1;
      if (mo > 11) { mo = 0; y += 1; }
      if (buildDate(y, mo + 1, 1)! > safetyDate) break;
    }
  }
  return out;
}

// ─── Google/ICS datetime formatting (timezone-aware) ────────────────────────

/** Combine date + time into a Google Calendar API dateTime with TZ prefix. */
export function googleDateTime(date: string, time: string, timezone: string): string {
  return `${date}T${time}:00`;
}

/** Google's events.list timeMin/timeMax bounds. */
export function googleTimeMin(date: string, timezone: string): string {
  return `${date}T00:00:00`;
}

/** Google event end = start + duration; all-day events use date only. */
export function allDayEnd(date: string): string {
  return addDays(date, 1);
}

export function formatDateTimeHuman(date: string, time: string | null, endTime?: string | null): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = parseDate(date);
  const wd = MS_WEEKDAYS[dt.getUTCDay()];
  const month = MONTHS_EN[dt.getUTCMonth()].slice(0, 3);
  if (!time) return `${wd}, ${d} ${month} ${y}`;
  const end = endTime ? `–${endTime}` : "";
  return `${wd}, ${d} ${month} ${y} · ${time}${end}`;
}
