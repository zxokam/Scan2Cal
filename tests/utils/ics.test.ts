import { describe, it, expect } from "vitest";
import { buildIcs } from "@/utils/ics";
import type { CalendarEvent } from "@/types";

function ev(partial: Partial<CalendarEvent>): CalendarEvent {
  return {
    id: partial.id ?? "e1",
    title: partial.title ?? "Lecture",
    date: partial.date ?? null,
    startTime: partial.startTime ?? null,
    endTime: partial.endTime ?? null,
    deadline: partial.deadline ?? null,
    category: "class",
    reminders: partial.reminders ?? [],
    recurrence: partial.recurrence ?? null,
    uncertainFields: [],
    selected: true,
    ...partial,
  };
}

describe("buildIcs", () => {
  it("produces a valid VCALENDAR envelope", () => {
    const ics = buildIcs([], "Asia/Kuala_Lumpur");
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("END:VCALENDAR");
    expect(ics).toContain("PRODID:-//Scan2Cal//EN");
    expect(ics).toContain("X-WR-TIMEZONE:Asia/Kuala_Lumpur");
  });

  it("emits a timed VEVENT with TZID", () => {
    const ics = buildIcs(
      [ev({ date: "2026-03-16", startTime: "08:00", endTime: "10:00", location: "Room 214" })],
      "Asia/Kuala_Lumpur"
    );
    expect(ics).toContain("BEGIN:VEVENT");
    expect(ics).toContain("DTSTART;TZID=Asia/Kuala_Lumpur:20260316T080000");
    expect(ics).toContain("DTEND;TZID=Asia/Kuala_Lumpur:20260316T100000");
    expect(ics).toContain("SUMMARY:Lecture");
    expect(ics).toContain("LOCATION:Room 214");
  });

  it("emits all-day VEVENT with exclusive end", () => {
    const ics = buildIcs([ev({ date: "2026-03-16", startTime: null })], "Asia/Kuala_Lumpur");
    expect(ics).toContain("DTSTART;VALUE=DATE:20260316");
    expect(ics).toContain("DTEND;VALUE=DATE:20260317");
  });

  it("emits RRULE for weekly recurrence with UNTIL", () => {
    const ics = buildIcs(
      [ev({ date: "2026-03-16", startTime: "08:00", endTime: "10:00", recurrence: { freq: "weekly", byDay: [1, 3], until: "2026-06-30", excludedDates: [] } })],
      "Asia/Kuala_Lumpur"
    );
    expect(ics).toContain("RRULE:FREQ=WEEKLY;UNTIL=20260630T235959Z;BYDAY=MO,WE");
  });

  it("never emits RRULE when the end date is missing (until: null)", () => {
    const ics = buildIcs(
      [ev({ date: "2026-03-16", startTime: "08:00", endTime: "10:00", recurrence: { freq: "weekly", byDay: [1], until: null, excludedDates: [] } })],
      "Asia/Kuala_Lumpur"
    );
    expect(ics).not.toContain("RRULE");
    // Still exported as a single event
    expect(ics).toContain("BEGIN:VEVENT");
  });

  it("emits EXDATE for excluded dates", () => {
    const ics = buildIcs(
      [ev({ date: "2026-03-16", startTime: "08:00", recurrence: { freq: "weekly", until: "2026-06-30", excludedDates: ["2026-03-23"] } })],
      "Asia/Kuala_Lumpur"
    );
    expect(ics).toMatch(/EXDATE[^\\n]*20260323/);
  });

  it("emits VALARM reminders", () => {
    const ics = buildIcs(
      [ev({ date: "2026-03-16", startTime: "08:00", endTime: "10:00", reminders: [{ minutes: 30, method: "notification" }] })],
      "Asia/Kuala_Lumpur"
    );
    expect(ics).toContain("BEGIN:VALARM");
    expect(ics).toContain("TRIGGER:-PT30M");
    expect(ics).toContain("END:VALARM");
  });

  it("handles deadline events", () => {
    const ics = buildIcs([ev({ title: "Assignment 2", date: null, deadline: "2026-03-20T23:59" })], "Asia/Kuala_Lumpur");
    expect(ics).toContain("DTSTART;TZID=Asia/Kuala_Lumpur:20260320T235900");
    expect(ics).toContain("SUMMARY:Assignment 2");
  });

  it("escapes special characters", () => {
    const ics = buildIcs(
      [
        ev({
          date: "2026-03-16",
          startTime: "08:00",
          endTime: "10:00",
          title: "Math; Extra",
          description: "Bring\nnotes, calculator",
        }),
      ],
      "Asia/Kuala_Lumpur"
    );
    expect(ics).toContain("SUMMARY:Math\\; Extra");
    expect(ics).toContain("DESCRIPTION:Bring\\nnotes\\, calculator");
  });
});
