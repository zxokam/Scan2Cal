import type { CalendarEvent } from "@/types";
import { expandRecurrence, timeToMinutes, parseDate, firstMatchingWeekday, defaultSemesterEnd } from "./datetime";

// Occurrence expansion for dateless events anchors at "next matching weekday
// from today"; freeze the anchor once so preview, conflicts, ICS and Google
// sync all see the same window during a single review session.
let anchorToday: string | null = null;
function effectiveToday(): string {
  if (!anchorToday) anchorToday = new Date().toISOString().slice(0, 10);
  return anchorToday;
}

/**
 * Effective anchor date for an event: its own date, or — for a weekly
 * timetable session scanned without dates — the next matching weekday from
 * today. Null when no anchor can be derived.
 */
export function effectiveDate(e: CalendarEvent): string | null {
  if (e.date) return e.date;
  if (e.recurrence?.byDay?.length) return firstMatchingWeekday(effectiveToday(), e.recurrence.byDay);
  return null;
}

/**
 * Effective "until" date for an event: its own, or — when the user left the
 * semester end blank — a default 14-week semester from the anchor date.
 */
export function effectiveUntil(e: CalendarEvent): string | null {
  if (e.recurrence?.until) return e.recurrence.until;
  const anchor = effectiveDate(e);
  if (anchor && e.recurrence) return defaultSemesterEnd(anchor);
  return null;
}

/** True when two events would land on the same date with overlapping times. */
export function hasTimeOverlap(
  a: { date: string; startTime: string | null; endTime: string | null },
  b: { date: string; startTime: string | null; endTime: string | null }
): boolean {
  if (!a.startTime || !b.startTime) return false;
  const aStart = timeToMinutes(a.startTime);
  const aEnd = a.endTime ? timeToMinutes(a.endTime) : aStart + 60;
  const bStart = timeToMinutes(b.startTime);
  const bEnd = b.endTime ? timeToMinutes(b.endTime) : bStart + 60;
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Expand an event to its occurrence dates (recurrence-aware).
 * Used for conflict detection and calendar preview.
 */
export function eventOccurrences(e: CalendarEvent): { date: string; startTime: string; endTime: string }[] {
  const anchor = effectiveDate(e);
  if (!anchor || !e.startTime) {
    return anchor ? [{ date: anchor, startTime: "00:00", endTime: "23:59" }] : [];
  }
  const endTime = e.endTime ?? e.startTime;
  const until = effectiveUntil(e);
  if (e.recurrence && until && until >= anchor) {
    return expandRecurrence(
      anchor,
      e.startTime,
      endTime,
      e.recurrence.freq,
      e.recurrence.byDay,
      until,
      e.recurrence.excludedDates
    );
  }
  return [{ date: anchor, startTime: e.startTime, endTime }];
}

export interface ConflictPair {
  aId: string;
  bId: string;
  date: string;
  aTime: string;
  bTime: string;
}

/** Detect scheduling conflicts within the user's reviewed event list. */
export function detectConflicts(events: CalendarEvent[]): ConflictPair[] {
  const active = events.filter((e) => e.selected && effectiveDate(e) && !e.deadline);
  const occ: { id: string; date: string; start: number; end: number; time: string }[] = [];
  for (const e of active) {
    for (const o of eventOccurrences(e)) {
      const start = timeToMinutes(o.startTime);
      const end = Math.max(timeToMinutes(o.endTime), start);
      occ.push({ id: e.id, date: o.date, start, end, time: `${o.startTime}–${o.endTime}` });
    }
  }
  occ.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.start - y.start));
  const out: ConflictPair[] = [];
  for (let i = 0; i < occ.length; i++) {
    for (let j = i + 1; j < occ.length && occ[j].date === occ[i].date; j++) {
      if (occ[i].id === occ[j].id) continue;
      if (occ[i].start < occ[j].end && occ[j].start < occ[i].end) {
        out.push({
          aId: occ[i].id,
          bId: occ[j].id,
          date: occ[i].date,
          aTime: occ[i].time,
          bTime: occ[j].time,
        });
      }
    }
    if (out.length >= 50) break; // cap
  }
  return out;
}

/**
 * Detect duplicates within the scanned set. Keyed on title + date/time —
 * or, for recurring timetable sessions without dates, title + weekday +
 * time. Multiple weekly sessions of one subject (different day or slot)
 * are legitimate and never duplicates.
 */
export function detectDuplicates(events: CalendarEvent[]): Set<string> {
  const seen = new Map<string, string>(); // key -> first id
  const dupIds = new Set<string>();
  for (const e of events) {
    const titleKey = e.title.trim().toLowerCase();
    let key: string;
    if (e.recurrence && !e.date) {
      const days = e.recurrence.byDay ?? [];
      key = `${titleKey}|w${days.join(",")}|${e.startTime ?? ""}|${e.endTime ?? ""}`;
    } else {
      key = `${titleKey}|${e.date ?? e.deadline ?? ""}|${e.startTime ?? ""}`;
    }
    const first = seen.get(key);
    if (first) {
      dupIds.add(e.id);
    } else {
      seen.set(key, e.id);
    }
  }
  return dupIds;
}

/** Events missing required info before sync (time, or any anchor at all). */
export function missingInfo(e: CalendarEvent): string[] {
  const missing: string[] = [];
  const anchored = Boolean(e.date) || Boolean(e.deadline) || Boolean(e.recurrence?.byDay?.length);
  if (!anchored) missing.push("date");
  if (anchored && !e.deadline && !e.startTime) missing.push("startTime");
  return missing;
}

export function isSyncable(e: CalendarEvent): boolean {
  return (
    Boolean(e.selected) === true &&
    (Boolean(e.date) || Boolean(e.deadline) || Boolean(e.recurrence?.byDay?.length))
  );
}

// ─── Google-side duplicate key (compares against events already in calendar) ─
// Google echoes start as RFC3339 ("2026-03-15T09:00:00+08:00" timed,
// "2026-03-15" all-day). Normalize both sides to title|date|HH:MM|* so
// a local event and the same event in Google produce identical keys.

export function googleDuplicateKey(e: {
  summary?: string;
  start?: { dateTime?: string; date?: string };
}): string {
  const title = (e.summary ?? "").trim().toLowerCase();
  if (e.start?.dateTime) {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(e.start.dateTime);
    if (m) return `${title}|${m[1]}|${m[2]}`;
  }
  if (e.start?.date) return `${title}|${e.start.date}|allday`;
  return `${title}|`;
}

export function localDuplicateKey(e: {
  title: string;
  date: string | null;
  startTime: string | null;
  deadline?: string | null;
}): string {
  const title = e.title.trim().toLowerCase();
  if (e.date && e.startTime) return `${title}|${e.date}|${e.startTime}`;
  if (e.date) return `${title}|${e.date}|allday`;
  if (e.deadline) {
    const [d, t] = e.deadline.split("T");
    return `${title}|${d}|${t ?? "23:59"}`;
  }
  return `${title}|`;
}

export function datesInRange(from: string, to: string, daysCap = 120): string[] {
  const out: string[] = [];
  let cur = from;
  const limit = parseDate(from);
  limit.setUTCDate(limit.getUTCDate() + daysCap);
  const limitStr = limit.toISOString().slice(0, 10);
  while (cur <= to && cur <= limitStr) {
    out.push(cur);
    cur = addDaysLocal(cur);
  }
  return out;
}

function addDaysLocal(d: string): string {
  const dt = parseDate(d);
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}
