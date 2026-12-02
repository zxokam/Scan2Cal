import { describe, it, expect } from "vitest";
import { detectConflicts, detectDuplicates, eventOccurrences, missingInfo, isSyncable } from "@/utils/conflicts";
import type { CalendarEvent } from "@/types";

function ev(partial: Partial<CalendarEvent>): CalendarEvent {
  return {
    id: partial.id ?? "e1",
    title: partial.title ?? "Event",
    date: partial.date ?? null,
    startTime: partial.startTime ?? null,
    endTime: partial.endTime ?? null,
    deadline: partial.deadline ?? null,
    category: partial.category ?? "class",
    reminders: [],
    recurrence: partial.recurrence ?? null,
    uncertainFields: [],
    selected: partial.selected ?? true,
    ...partial,
  };
}

describe("detectConflicts", () => {
  it("detects overlapping events on the same day", () => {
    const conflicts = detectConflicts([
      ev({ id: "a", date: "2026-03-16", startTime: "08:00", endTime: "10:00" }),
      ev({ id: "b", date: "2026-03-16", startTime: "09:00", endTime: "11:00" }),
    ]);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].aId).toBe("a");
    expect(conflicts[0].bId).toBe("b");
  });

  it("ignores back-to-back events (touching is fine)", () => {
    const conflicts = detectConflicts([
      ev({ id: "a", date: "2026-03-16", startTime: "08:00", endTime: "10:00" }),
      ev({ id: "b", date: "2026-03-16", startTime: "10:00", endTime: "12:00" }),
    ]);
    expect(conflicts).toHaveLength(0);
  });

  it("ignores events on different dates", () => {
    const conflicts = detectConflicts([
      ev({ id: "a", date: "2026-03-16", startTime: "08:00", endTime: "10:00" }),
      ev({ id: "b", date: "2026-03-17", startTime: "08:00", endTime: "10:00" }),
    ]);
    expect(conflicts).toHaveLength(0);
  });

  it("ignores unselected events", () => {
    const conflicts = detectConflicts([
      ev({ id: "a", date: "2026-03-16", startTime: "08:00", endTime: "10:00" }),
      ev({ id: "b", date: "2026-03-16", startTime: "09:00", endTime: "11:00", selected: false }),
    ]);
    expect(conflicts).toHaveLength(0);
  });

  it("detects conflicts across recurring occurrences", () => {
    const conflicts = detectConflicts([
      ev({ id: "a", date: "2026-03-16", startTime: "08:00", endTime: "10:00", recurrence: { freq: "weekly", until: "2026-03-30", excludedDates: [] } }),
      ev({ id: "b", date: "2026-03-23", startTime: "09:00", endTime: "10:00" }),
    ]);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].date).toBe("2026-03-23");
  });
});

describe("detectDuplicates", () => {
  it("flags same title + date + time", () => {
    const dups = detectDuplicates([
      ev({ id: "a", title: "Lecture", date: "2026-03-16", startTime: "08:00" }),
      ev({ id: "b", title: "lecture ", date: "2026-03-16", startTime: "08:00" }),
    ]);
    expect(dups.has("b")).toBe(true);
    expect(dups.has("a")).toBe(false);
  });

  it("keeps events with different dates", () => {
    const dups = detectDuplicates([
      ev({ id: "a", title: "Lecture", date: "2026-03-16", startTime: "08:00" }),
      ev({ id: "b", title: "Lecture", date: "2026-03-17", startTime: "08:00" }),
    ]);
    expect(dups.size).toBe(0);
  });

  it("does NOT flag weekly sessions of one subject on different days", () => {
    const dups = detectDuplicates([
      ev({
        id: "a",
        title: "ALGORITHM & COMPLEXITY",
        date: null,
        startTime: "07:00",
        endTime: "08:50",
        recurrence: { freq: "weekly", byDay: [1], until: null, excludedDates: [] },
      }),
      ev({
        id: "b",
        title: "ALGORITHM & COMPLEXITY",
        date: null,
        startTime: "10:00",
        endTime: "11:50",
        recurrence: { freq: "weekly", byDay: [5], until: null, excludedDates: [] },
      }),
    ]);
    expect(dups.size).toBe(0);
  });

  it("flags a genuinely duplicated weekly session (same day and time)", () => {
    const dups = detectDuplicates([
      ev({
        id: "a",
        title: "ALGORITHM & COMPLEXITY",
        date: null,
        startTime: "07:00",
        endTime: "08:50",
        recurrence: { freq: "weekly", byDay: [1], until: null, excludedDates: [] },
      }),
      ev({
        id: "b",
        title: "ALGORITHM & COMPLEXITY",
        date: null,
        startTime: "07:00",
        endTime: "08:50",
        recurrence: { freq: "weekly", byDay: [1], until: null, excludedDates: [] },
      }),
    ]);
    expect(dups.has("b")).toBe(true);
    expect(dups.has("a")).toBe(false);
  });
});

describe("eventOccurrences", () => {
  it("returns single occurrence without recurrence", () => {
    const occ = eventOccurrences(ev({ date: "2026-03-16", startTime: "08:00", endTime: "10:00" }));
    expect(occ).toEqual([{ date: "2026-03-16", startTime: "08:00", endTime: "10:00" }]);
  });

  it("expands with exclusions", () => {
    const occ = eventOccurrences(
      ev({
        date: "2026-03-16",
        startTime: "08:00",
        endTime: "10:00",
        recurrence: { freq: "weekly", until: "2026-03-30", excludedDates: ["2026-03-23"] },
      })
    );
    expect(occ.map((o) => o.date)).toEqual(["2026-03-16", "2026-03-30"]);
  });
});

describe("missingInfo / isSyncable", () => {
  it("reports missing date", () => {
    expect(missingInfo(ev({ date: null }))).toContain("date");
    expect(isSyncable(ev({ date: null }))).toBe(false);
  });

  it("deadline-only events are syncable", () => {
    const e = ev({ date: null, deadline: "2026-03-20T23:59" });
    expect(missingInfo(e)).toEqual([]);
    expect(isSyncable(e)).toBe(true);
  });

  it("reports missing start time", () => {
    expect(missingInfo(ev({ date: "2026-03-16", startTime: null }))).toContain("startTime");
  });
});
