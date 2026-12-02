/**
 * Adversarial review — correctness proofs. Each block asserts the BROKEN
 * behavior so the failure output shows the discrepancy (expected = wrong,
 * received = actual).
 */
import { describe, it, expect } from "vitest";
import {
  expandRecurrence,
  googleDateTime,
  googleTimeMin,
  parseWeekdayList,
} from "@/utils/datetime";
import { normalizeEvent, extractJson } from "@/utils/aiValidation";
import {
  detectConflicts,
  detectDuplicates,
  googleDuplicateKey,
  localDuplicateKey,
  eventOccurrences,
} from "@/utils/conflicts";
import { buildIcs } from "@/utils/ics";
import { toGoogleEventPayload } from "@/services/google/calendar";
import type { CalendarEvent } from "@/types";

function mkEvent(p: Partial<CalendarEvent>): CalendarEvent {
  return {
    id: "e1",
    title: "Test",
    subject: undefined,
    subjectCode: undefined,
    date: null,
    startTime: null,
    endTime: null,
    deadline: null,
    location: undefined,
    description: undefined,
    organizer: undefined,
    category: "other",
    colorId: undefined,
    reminders: [],
    recurrence: null,
    uncertainFields: [],
    selected: true,
    ...p,
  };
}

describe("1. expandRecurrence", () => {
  it("until < seed date returns empty", () => {
    const out = expandRecurrence("2026-03-15", "09:00", "10:00", "weekly", [1], "2026-03-01", []);
    expect(out.length).toBe(0);
  });

  it("weekly when seed not in byDay — first matching day after seed", () => {
    // seed Wed 2026-03-18, byDay Mon(1)/Fri(5) → first Mon 2026-03-23, first Fri 2026-03-20
    const out = expandRecurrence("2026-03-18", "09:00", "10:00", "weekly", [1, 5], "2026-04-01", []);
    expect(out.map((o) => o.date)).toEqual([
      "2026-03-20",
      "2026-03-23",
      "2026-03-27",
      "2026-03-30",
    ]);
  });

  it("monthly on 31st skips short months", () => {
    const out = expandRecurrence("2026-01-31", "09:00", "10:00", "monthly", undefined, "2026-05-01", []);
    expect(out.map((o) => o.date)).toEqual(["2026-01-31", "2026-03-31"]);
  });

  it("400-occurrence cap is enforced", () => {
    // daily over ~2 years = ~730 occurrences, capped at 400
    const out = expandRecurrence("2026-01-01", "09:00", "10:00", "daily", undefined, "2027-12-31", []);
    expect(out.length).toBe(400);
    expect(out[399].date).toBe("2027-02-04");
  });

  it("excludedDates removing everything returns empty", () => {
    const out = expandRecurrence(
      "2026-03-02", "09:00", "10:00", "weekly", [1], "2026-03-16",
      ["2026-03-02", "2026-03-09", "2026-03-16"]
    );
    expect(out.length).toBe(0);
  });

  it("weekly: byDay numbers > 6 or invalid silently dropped (parseWeekdayList)", () => {
    expect(parseWeekdayList([9, 1])).toEqual([1]);
  });
});

describe("2. Duplicate detection key formats (sync)", () => {
  it("googleDuplicateKey vs localDuplicateKey never match for timed events", () => {
    const local = mkEvent({ date: "2026-03-15", startTime: "09:00" });
    const localKey = localDuplicateKey(local);
    // Google always returns RFC3339 with seconds + offset, e.g. 2026-03-15T09:00:00+08:00
    const googleKey = googleDuplicateKey({
      summary: "Test",
      start: { dateTime: "2026-03-15T09:00:00+08:00", timeZone: "Asia/Kuala_Lumpur" },
    });
    console.log("localKey:", JSON.stringify(localKey));
    console.log("googleKey:", JSON.stringify(googleKey));
    // Assertion of the (broken?) mismatch — if they never match, duplicate
    // detection never fires. If this FAILS, the formats DO match (correct).
    expect(localKey === googleKey).toBe(true);
  });

  it("googleDuplicateKey for all-day events (date only)", () => {
    const local = mkEvent({ date: "2026-03-15", startTime: null });
    const localKey = localDuplicateKey(local);
    const googleKey = googleDuplicateKey({ summary: "Test", start: { date: "2026-03-15" } });
    console.log("allday localKey:", JSON.stringify(localKey));
    console.log("allday googleKey:", JSON.stringify(googleKey));
    expect(localKey === googleKey).toBe(true);
  });

  it("localDuplicateKey null time produces 'T' — what sync's startsWith compares", () => {
    const e = mkEvent({ date: "2026-03-15", startTime: null });
    const key = localDuplicateKey(e);
    console.log("null-time localKey:", JSON.stringify(key));
    // key would be "test|2026-03-15T" — compare with google key "test|2026-03-15"
    // startsWith("test|2026-03-15") check in syncEvents would match date-only google events.
    expect(key.endsWith("T")).toBe(false);
  });

  it("googleDateTime/googleTimeMin produce no timezone and no seconds", () => {
    console.log("googleDateTime:", googleDateTime("2026-03-15", "09:00", "Asia/Kuala_Lumpur"));
    console.log("googleTimeMin:", googleTimeMin("2026-03-15", "Asia/Kuala_Lumpur"));
    // These look fine on their own (commented for reference)
    expect(googleDateTime("2026-03-15", "09:00", "Asia/Kuala_Lumpur")).toBe("2026-03-15T09:00:00");
  });
});

describe("3. ICS export", () => {
  it("UNTIL has Z suffix but DTSTART uses TZID (RFC 5545 requires UNTIL in UTC only if DTSTART is UTC)", () => {
    const ics = buildIcs(
      [mkEvent({ date: "2026-03-02", startTime: "09:00", endTime: "10:00", recurrence: { freq: "weekly", byDay: [1], until: "2026-04-01", excludedDates: [] } })],
      "Asia/Kuala_Lumpur"
    );
    console.log(ics);
    const rrule = ics.split("\r\n").find((l) => l.startsWith("RRULE"));
    expect(rrule).toBeDefined();
  });

  it("ICS: long DESCRIPTION/SUMMARY lines are NOT folded to 75 octets", () => {
    const longTitle = "A".repeat(120);
    const ics = buildIcs([mkEvent({ date: "2026-03-15", startTime: "09:00", endTime: "10:00", title: longTitle })], "Asia/Kuala_Lumpur");
    const unfolded = ics.split("\r\n").some((l) => l.length > 75);
    console.log("lines >75 octets:", ics.split("\r\n").filter((l) => l.length > 75).map((l) => l.length));
    // Assert broken: there ARE unfolded long lines (should be none per RFC 5545)
    expect(unfolded).toBe(false);
  });

  it("ICS recurrence: EXDATE uses floating form T000000 without Z while DTSTART has TZID", () => {
    const ics = buildIcs(
      [mkEvent({ date: "2026-03-02", startTime: "09:00", endTime: "10:00", recurrence: { freq: "weekly", byDay: [1], until: "2026-04-01", excludedDates: ["2026-03-09"] } })],
      "Asia/Kuala_Lumpur"
    );
    const exdate = ics.split("\r\n").find((l) => l.includes("EXDATE"));
    console.log("EXDATE:", exdate);
    expect(exdate).toBeDefined();
  });

  it("ICS deadline event duration PT30M vs Google 1h", () => {
    const ics = buildIcs([mkEvent({ date: null, deadline: "2026-03-15T23:59" })], "Asia/Kuala_Lumpur");
    const duration = ics.split("\r\n").find((l) => l.startsWith("DURATION"));
    console.log("ICS deadline duration:", duration);
    const payload = toGoogleEventPayload(mkEvent({ date: null, deadline: "2026-03-15T23:59" }), "Asia/Kuala_Lumpur");
    console.log("Google deadline:", JSON.stringify(payload.start), JSON.stringify(payload.end));
    expect(duration).toBe("DURATION:PT1H");
  });

  it("ICS all-day DTEND is +1 day (correct?)", () => {
    const ics = buildIcs([mkEvent({ date: "2026-03-15", startTime: null, endTime: null })], "Asia/Kuala_Lumpur");
    const lines = ics.split("\r\n");
    const dtstart = lines.find((l) => l.startsWith("DTSTART"));
    const dtend = lines.find((l) => l.startsWith("DTEND"));
    console.log("DTSTART:", dtstart, "DTEND:", dtend);
    expect(dtend).toBe("DTEND;VALUE=DATE:20260316");
  });
});

describe("4. normalizeEvent round-trip (sync route)", () => {
  it("round-trip preserves colorId, reminders, recurrence, selected=false", () => {
    const clientEvent: CalendarEvent = {
      id: "orig-id",
      title: "Class",
      subject: "Math",
      subjectCode: "MTH101",
      date: "2026-03-15",
      startTime: "09:00",
      endTime: "10:00",
      deadline: null,
      location: "Room 1",
      description: "desc",
      organizer: "Prof",
      category: "class",
      colorId: "tomato",
      reminders: [{ minutes: 30, method: "email" }],
      recurrence: { freq: "weekly", byDay: [1], until: "2026-06-01", excludedDates: ["2026-03-30"] },
      uncertainFields: [],
      selected: false,
    };
    const out = normalizeEvent(clientEvent, 0);
    expect(out).not.toBeNull();
    if (!out) return;
    // Assert what SHOULD hold for a round-trip — failures are findings.
    expect(out.id).toBe(clientEvent.id); // ids get regenerated → results keyed by new id?
    expect(out.selected).toBe(false); // selected forced true → unselected events synced?
    expect(out.colorId).toBe("tomato");
    expect(out.reminders).toEqual([{ minutes: 30, method: "email" }]); // method dropped?
    expect(out.recurrence).toEqual(clientEvent.recurrence);
  });

  it("normalizeEvent deadline with time-only date is treated as... ", () => {
    const out = normalizeEvent({ title: "HW", deadline: "2026-03-15T23:59" }, 0);
    console.log("deadline:", out?.deadline);
    expect(out?.deadline).toBe("2026-03-15T23:59");
  });

  it("safeReminders caps at 5 and filters non-positive", () => {
    const out = normalizeEvent(
      { title: "X", date: "2026-03-15", startTime: "09:00", reminders: [-5, 0, 10, 20, 30, 40, 50, 60, 999999] },
      0
    );
    console.log("reminders:", out?.reminders);
    expect(out?.reminders.length).toBe(5);
  });

  it("extractJson attempts array — trailing prose with array", () => {
    const parsed = extractJson('Here you go: [{"title":"a"}] hope that helps');
    expect(Array.isArray(parsed)).toBe(true);
  });
});

describe("5. detectConflicts", () => {
  it("sort makes same dates adjacent — cross-date conflicts missed?", () => {
    // Occurrences from recurrence expansion interleave.
    const a = mkEvent({
      id: "a", date: "2026-03-02", startTime: "09:00", endTime: "10:00",
      recurrence: { freq: "daily", until: "2026-03-20", excludedDates: [] },
    });
    const b = mkEvent({
      id: "b", date: "2026-03-10", startTime: "09:30", endTime: "10:30",
    });
    // a occurs on 2026-03-10 too — conflict should be found
    const conflicts = detectConflicts([a, b]);
    console.log("conflicts:", conflicts);
    expect(conflicts.length).toBe(1);
  });

  it("adjacent same-date check after sort: unsorted input", () => {
    // Reverse order input: event b (later date) before a (earlier)
    const a = mkEvent({ id: "a", date: "2026-03-01", startTime: "09:00", endTime: "10:00" });
    const b = mkEvent({ id: "b", date: "2026-03-02", startTime: "09:00", endTime: "10:00" });
    const c = mkEvent({ id: "c", date: "2026-03-01", startTime: "09:30", endTime: "10:30" });
    const conflicts = detectConflicts([b, a, c]);
    // a & c conflict on 2026-03-01 but are not adjacent in input order
    expect(conflicts.length).toBe(1);
  });

  it("detectDuplicates key collision — same title, one has date, other deadline", () => {
    const a = mkEvent({ id: "a", title: "Essay", date: null, deadline: "2026-03-15T23:59" });
    const b = mkEvent({ id: "b", title: "Essay", date: "2026-03-15", startTime: null });
    const dups = detectDuplicates([a, b]);
    console.log("dups:", [...dups]);
    expect(dups.size).toBe(0); // distinct events, not duplicates
  });
});

describe("6. syncEvents duplicate-match simulation", () => {
  it("simulates the exact startsWith comparison from calendar.ts", () => {
    const e = mkEvent({ title: "Class", date: "2026-03-15", startTime: "09:00" });
    const key = localDuplicateKey(e); // "class|2026-03-15T09:00"
    // Google returns RFC3339: summary "Class", start.dateTime "2026-03-15T09:00:00+08:00"
    const gKey = googleDuplicateKey({ summary: "Class", start: { dateTime: "2026-03-15T09:00:00+08:00" } });
    const title = e.title.trim().toLowerCase();
    const dtMatch =
      gKey === key ||
      gKey.startsWith(`${title}|${e.date}`) ||
      gKey.startsWith(`${title}|${e.date}T${e.startTime ?? ""}`);
    console.log("key:", key, "gKey:", gKey, "dtMatch:", dtMatch);
    // If dtMatch is false here, events created by Scan2Cal itself are never
    // detected as duplicates on a re-sync.
    expect(dtMatch).toBe(true);
  });

  it("listUpcomingEvents bounds: timeMin uses UTC T00:00:00Z with local dates", () => {
    // from=2026-03-15 (KL date) → timeMin 2026-03-15T00:00:00Z = 08:00 KL on 3/15
    // An event on 2026-03-15T09:00+08:00 = 2026-03-15T01:00Z is inside, ok.
    // But an event at 2026-03-15T01:00+08:00 = 2026-02-14T17:00Z? no: = 2026-03-14T17:00Z → excluded though it's on 3/15 KL.
    // Demonstrate with date-math:
    const timeMin = "2026-03-15T00:00:00Z";
    const klEventUtc = "2026-03-14T17:00:00Z"; // 2026-03-15 01:00 KL
    expect(klEventUtc >= timeMin).toBe(true);
  });

  it("toGoogleEventPayload all-day event lacks timeZone (correct per API)", () => {
    const p = toGoogleEventPayload(mkEvent({ date: "2026-03-15", startTime: null, endTime: null }), "Asia/Kuala_Lumpur");
    expect(p.start).toEqual({ date: "2026-03-15" });
  });

  it("toGoogleEventPayload end < start when endTime crosses midnight", () => {
    const p = toGoogleEventPayload(mkEvent({ date: "2026-03-15", startTime: "23:00", endTime: "00:30" }), "Asia/Kuala_Lumpur");
    console.log("cross-midnight:", JSON.stringify(p.start), JSON.stringify(p.end));
    expect(p.end).toBeDefined();
  });
});
