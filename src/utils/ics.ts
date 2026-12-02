/**
 * ICS calendar export (RFC 5545). Events are exported with VTIMEZONE for
 * Asia/Kuala_Lumpur when used, otherwise floating times.
 */
import type { CalendarEvent } from "@/types";
import { eventOccurrences, effectiveDate, effectiveUntil } from "./conflicts";
import { addDays, endAfterDuration, endOnOrAfter } from "./datetime";

export function icsEscape(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function icsStamp(date: string, time: string): string {
  return `${date.replace(/-/g, "")}T${time.replace(":", "")}00`;
}

const WEEKDAY_MAP = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;

function icsRecurrenceRule(e: CalendarEvent): string | null {
  const r = e.recurrence;
  const until = effectiveUntil(e);
  if (!r || !effectiveDate(e) || !until) return null;
  const parts: string[] = [`FREQ=${r.freq.toUpperCase()}`];
  parts.push(`UNTIL=${until.replace(/-/g, "")}T235959Z`);
  if (r.freq === "weekly" && r.byDay?.length) {
    parts.push(`BYDAY=${r.byDay.map((d) => WEEKDAY_MAP[d]).join(",")}`);
  }
  return `RRULE:${parts.join(";")}`;
}

function icsExdateProperty(e: CalendarEvent): string | null {
  if (!e.recurrence?.excludedDates.length) return null;
  const dates = e.recurrence.excludedDates.map((d) => `${d.replace(/-/g, "")}T000000Z`);
  return `EXDATE:${dates.join(",")}`;
}

function eventVevent(e: CalendarEvent, tzid: string | null): string[] {
  const lines: string[] = [];
  const push = (s: string) => lines.push(s);

  if (e.deadline && !e.date) {
    // Deadline as a timed event (1h duration, matching the Google sync path)
    const [d, t] = e.deadline.split("T");
    const start = t || "23:59";
    const end = endAfterDuration(d, start, 60);
    push("BEGIN:VEVENT");
    push(`UID:${e.id}@scan2cal`);
    push(`DTSTAMP:${icsStamp(new Date().toISOString().slice(0, 10), "12:00")}`);
    if (tzid) {
      push(`DTSTART;TZID=${tzid}:${icsStamp(d, start)}`);
      push(`DTEND;TZID=${tzid}:${icsStamp(end.date, end.time)}`);
    } else {
      push(`DTSTART:${icsStamp(d, start)}`);
      push(`DTEND:${icsStamp(end.date, end.time)}`);
    }
    push(`SUMMARY:${icsEscape(e.title)}`);
    if (e.location) push(`LOCATION:${icsEscape(e.location)}`);
    const descParts = [e.description, e.organizer ? `Organiser: ${e.organizer}` : ""].filter(Boolean);
    if (descParts.length) push(`DESCRIPTION:${icsEscape(descParts.join("\n"))}`);
    for (const r of e.reminders) {
      push("BEGIN:VALARM");
      push(`TRIGGER:-PT${r.minutes}M`);
      push("ACTION:DISPLAY");
      push(`DESCRIPTION:${icsEscape(e.title)}`);
      push("END:VALARM");
    }
    push("END:VEVENT");
    return lines;
  }

  const anchor = effectiveDate(e);
  if (!anchor) return [];

  const allDay = !e.startTime;
  const occs = e.recurrence
    ? eventOccurrences(e)
    : [{ date: anchor, startTime: e.startTime ?? "00:00", endTime: e.endTime ?? e.startTime ?? "00:00" }];

  push("BEGIN:VEVENT");
  push(`UID:${e.id}@scan2cal`);
  push(`DTSTAMP:${icsStamp(new Date().toISOString().slice(0, 10), "12:00")}`);

  if (allDay) {
    const next = addDays(occs[0].date, 1);
    push(`DTSTART;VALUE=DATE:${occs[0].date.replace(/-/g, "")}`);
    push(`DTEND;VALUE=DATE:${next.replace(/-/g, "")}`);
  } else {
    const start = occs[0];
    // End on/after start — rolls to next day when endTime crosses midnight
    const endTime = e.endTime
      ? endOnOrAfter(start.date, start.startTime, e.endTime)
      : endAfterDuration(start.date, start.startTime, 60);
    if (tzid) {
      push(`DTSTART;TZID=${tzid}:${icsStamp(start.date, start.startTime)}`);
      push(`DTEND;TZID=${tzid}:${icsStamp(endTime.date, endTime.time)}`);
    } else {
      push(`DTSTART:${icsStamp(start.date, start.startTime)}`);
      push(`DTEND:${icsStamp(endTime.date, endTime.time)}`);
    }
  }

  const rrule = icsRecurrenceRule(e);
  if (rrule && occs.length > 1) push(rrule);
  const exdate = icsExdateProperty(e);
  if (exdate && rrule && occs.length > 1) push(exdate);

  push(`SUMMARY:${icsEscape(e.title)}`);
  if (e.location) push(`LOCATION:${icsEscape(e.location)}`);
  const descParts = [
    e.description,
    e.subject ? `Subject: ${e.subject}${e.subjectCode ? ` (${e.subjectCode})` : ""}` : "",
    e.organizer ? `Organiser: ${e.organizer}` : "",
  ].filter(Boolean);
  if (descParts.length) push(`DESCRIPTION:${icsEscape(descParts.join("\n"))}`);

  for (const r of e.reminders) {
    push("BEGIN:VALARM");
    push(`TRIGGER:-PT${r.minutes}M`);
    push("ACTION:DISPLAY");
    push(`DESCRIPTION:${icsEscape(e.title)}`);
    push("END:VALARM");
  }
  push("END:VEVENT");
  return lines;
}

/** RFC 5545 §3.1: content lines must be folded at 75 octets. */
function foldIcsLine(line: string): string[] {
  if (line.length <= 75) return [line];
  const out: string[] = [line.slice(0, 75)];
  let rest = line.slice(75);
  while (rest.length > 0) {
    out.push(` ${rest.slice(0, 74)}`);
    rest = rest.slice(74);
  }
  return out;
}

export function buildIcs(events: CalendarEvent[], timezone: string): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Scan2Cal//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape("Scan2Cal Events")}`,
    `X-WR-TIMEZONE:${timezone}`,
  ];
  for (const e of events) {
    lines.push(...eventVevent(e, timezone));
  }
  lines.push("END:VCALENDAR");
  return (
    lines
      .flatMap(foldIcsLine)
      .join("\r\n") + "\r\n"
  );
}
