/**
 * ICS calendar export (RFC 5545). Events are exported with VTIMEZONE for
 * Asia/Kuala_Lumpur when used, otherwise floating times.
 */
import type { CalendarEvent } from "@/types";
import { eventOccurrences } from "./conflicts";
import { addMinutes } from "./datetime";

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
  if (!e.recurrence || !e.date) return null;
  const r = e.recurrence;
  const parts: string[] = [`FREQ=${r.freq.toUpperCase()}`];
  parts.push(`UNTIL=${r.until.replace(/-/g, "")}T235959Z`);
  if (r.freq === "weekly" && r.byDay?.length) {
    parts.push(`BYDAY=${r.byDay.map((d) => WEEKDAY_MAP[d]).join(",")}`);
  }
  if (r.excludedDates.length) {
    parts.push(`EXDATE=${r.excludedDates.map((d) => `${d.replace(/-/g, "")}T000000`).join(",")}`);
  }
  return `RRULE:${parts.join(";")}`;
}

function eventVevent(e: CalendarEvent, tzid: string | null): string[] {
  const lines: string[] = [];
  const push = (s: string) => lines.push(s);

  if (e.deadline && !e.date) {
    // Deadline as a timed event
    const [d, t] = e.deadline.split("T");
    push("BEGIN:VEVENT");
    push(`UID:${e.id}@scan2cal`);
    push(`DTSTAMP:${icsStamp(new Date().toISOString().slice(0, 10), "12:00")}`);
    if (tzid) push(`DTSTART;TZID=${tzid}:${icsStamp(d, t)}`);
    else push(`DTSTART:${icsStamp(d, t)}`);
    push(`DURATION:PT30M`);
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

  if (!e.date) return [];

  const allDay = !e.startTime;
  const occs = e.recurrence ? eventOccurrences(e) : [{ date: e.date, startTime: e.startTime ?? "00:00", endTime: e.endTime ?? e.startTime ?? "00:00" }];

  push("BEGIN:VEVENT");
  push(`UID:${e.id}@scan2cal`);
  push(`DTSTAMP:${icsStamp(new Date().toISOString().slice(0, 10), "12:00")}`);

  if (allDay) {
    const next = addDaysIcs(occs[0].date, 1);
    push(`DTSTART;VALUE=DATE:${occs[0].date.replace(/-/g, "")}`);
    push(`DTEND;VALUE=DATE:${next.replace(/-/g, "")}`);
  } else {
    const start = occs[0];
    const endTime = e.endTime ?? addMinutes(start.startTime, 60);
    if (tzid) {
      push(`DTSTART;TZID=${tzid}:${icsStamp(start.date, start.startTime)}`);
      push(`DTEND;TZID=${tzid}:${icsStamp(start.date, endTime)}`);
    } else {
      push(`DTSTART:${icsStamp(start.date, start.startTime)}`);
      push(`DTEND:${icsStamp(start.date, endTime)}`);
    }
  }

  const rrule = icsRecurrenceRule(e);
  if (rrule && occs.length > 1) push(rrule);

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

function addDaysIcs(d: string, days: number): string {
  const dt = new Date(Date.parse(d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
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
  return lines.join("\r\n") + "\r\n";
}
