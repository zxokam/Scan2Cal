import { describe, it, expect } from "vitest";
import { normalizeEvent, parseScanResponse, extractJson } from "@/utils/aiValidation";

describe("normalizeEvent", () => {
  it("normalises a complete well-formed event", () => {
    const e = normalizeEvent(
      {
        title: "Data Structures Lecture",
        subject: "Data Structures",
        subjectCode: "TCS2013",
        date: "2026-03-16",
        startTime: "08:00",
        endTime: "10:00",
        location: "BK 1.03",
        category: "class",
        recurrence: { freq: "weekly", byDay: [1], until: "2026-07-03" },
      },
      0
    );
    expect(e).not.toBeNull();
    expect(e!.title).toBe("Data Structures Lecture");
    expect(e!.date).toBe("2026-03-16");
    expect(e!.startTime).toBe("08:00");
    expect(e!.recurrence?.freq).toBe("weekly");
    expect(e!.recurrence?.until).toBe("2026-07-03");
    expect(e!.uncertainFields).toEqual([]);
  });

  it("flags missing time as uncertain, never invents it", () => {
    const e = normalizeEvent({ title: "Poster submission", date: "2026-04-10" }, 0);
    expect(e!.startTime).toBeNull();
    expect(e!.uncertainFields).toContain("startTime");
  });

  it("flags missing date and does not guess", () => {
    const e = normalizeEvent({ title: "Study group" }, 0);
    expect(e!.date).toBeNull();
    expect(e!.uncertainFields).toContain("date");
  });

  it("drops unknown categories and colors safely", () => {
    const e = normalizeEvent(
      { title: "X", date: "2026-05-01", category: "hologram", colorId: "neonpink", startTime: "09:00", endTime: "10:00" },
      0
    );
    expect(e!.category).toBe("other");
    expect(e!.colorId).toBeUndefined();
  });

  it("caps reminders to 5 and rejects absurd values", () => {
    const e = normalizeEvent(
      { title: "X", date: "2026-05-01", reminders: [{ minutes: 5 }, { minutes: 15 }, { minutes: 30 }, { minutes: 60 }, { minutes: 1440 }, { minutes: 4320 }] },
      0
    );
    expect(e!.reminders).toHaveLength(5);
  });

  it("rejects events with no usable content at all", () => {
    expect(normalizeEvent({ date: "2026-01-01" }, 0)).not.toBeNull(); // has date
    expect(normalizeEvent({ foo: "bar" }, 0)).toBeNull();
    expect(normalizeEvent(null, 0)).toBeNull();
  });

  it("parses deadline datetime strings", () => {
    const e = normalizeEvent({ title: "Assignment 2", deadline: "2026-03-20T23:59" }, 0);
    expect(e!.deadline).toBe("2026-03-20T23:59");
  });

  it("normalises messy times from AI output", () => {
    const e = normalizeEvent({ title: "Class", date: "2026-03-16", startTime: "8.30 pagi", endTime: "10.30" }, 0);
    expect(e!.startTime).toBe("08:30");
    expect(e!.endTime).toBe("10:30");
  });

  it("marks low-confidence events as uncertain", () => {
    const e = normalizeEvent({ title: "Guess", date: "2026-01-01", confidence: "low" }, 0);
    expect(e!.uncertainFields).toContain("ai");
  });

  it("keeps open-ended weekly rules from dateless timetables (until: null)", () => {
    // The shape the model returns for a weekly timetable with no semester dates
    const e = normalizeEvent(
      {
        title: "ARTIFICIAL INTELLIGENCE TECHNIQUES",
        subjectCode: "BCS2313",
        startTime: "16:00",
        endTime: "17:50",
        location: "BZ-03-076",
        category: "class",
        date: null,
        recurrence: { freq: "weekly", byDay: [1], until: null },
      },
      0
    );
    expect(e).not.toBeNull();
    expect(e!.recurrence).not.toBeNull();
    expect(e!.recurrence!.freq).toBe("weekly");
    expect(e!.recurrence!.byDay).toEqual([1]);
    expect(e!.recurrence!.until).toBeNull();
    expect(e!.uncertainFields).toContain("date");
    expect(e!.uncertainFields).toContain("recurrenceUntil");
  });

  it("still drops recurrence with a malformed end date", () => {
    const e = normalizeEvent(
      { title: "X", date: "2026-03-16", recurrence: { freq: "weekly", byDay: [1], until: "not-a-date" } },
      0
    );
    expect(e!.recurrence).toBeNull();
  });
});

describe("extractJson", () => {
  it("parses fenced JSON with prose around it", () => {
    const text = 'Here is the result:\n```json\n{"events":[{"title":"A"}]}\n```\nHope that helps!';
    expect(extractJson(text)).toEqual({ events: [{ title: "A" }] });
  });

  it("parses raw JSON", () => {
    expect(extractJson('{"events":[]}')).toEqual({ events: [] });
  });

  it("parses JSON with trailing text", () => {
    const text = '{"events":[]} This is the answer.';
    expect(extractJson(text)).toEqual({ events: [] });
  });

  it("returns null for non-JSON", () => {
    expect(extractJson("I could not read the document.")).toBeNull();
    expect(extractJson("")).toBeNull();
  });
});

describe("parseScanResponse", () => {
  it("parses a full valid response", () => {
    const out = parseScanResponse(
      JSON.stringify({
        language: "ms",
        documentType: "university-timetable",
        notes: ["Low resolution on page 2"],
        events: [
          { title: "Kuliah Matematik", date: "2026-03-16", startTime: "08:00", endTime: "09:00", category: "class" },
          { title: "Peperiksaan Akhir", date: "2026-06-15", startTime: "09:00", category: "exam" },
        ],
      })
    );
    expect(out.events).toHaveLength(2);
    expect(out.language).toBe("ms");
    expect(out.notes).toHaveLength(1);
  });

  it("collapses a session the model emitted twice (merged grid columns)", () => {
    const session = {
      title: "ALGORITHM & COMPLEXITY",
      subjectCode: "BCI2313",
      date: null,
      startTime: "07:00",
      endTime: "08:50",
      location: "BZ-01-112",
      category: "class",
      recurrence: { freq: "weekly", byDay: [1], until: null },
    };
    const out = parseScanResponse(JSON.stringify({ events: [session, { ...session }] }));
    expect(out.events).toHaveLength(1);
  });

  it("keeps distinct sessions of one subject (different day = different session)", () => {
    const mon = {
      title: "ALGORITHM & COMPLEXITY",
      date: null,
      startTime: "07:00",
      endTime: "08:50",
      location: "BZ-01-112",
      recurrence: { freq: "weekly", byDay: [1], until: null },
    };
    const fri = { ...mon, startTime: "10:00", endTime: "11:50", location: "BZ-03-083", recurrence: { freq: "weekly", byDay: [5], until: null } };
    const out = parseScanResponse(JSON.stringify({ events: [mon, fri] }));
    expect(out.events).toHaveLength(2);
  });

  it("throws on invalid JSON", () => {
    expect(() => parseScanResponse("no json here")).toThrow();
  });

  it("throws when events key is missing", () => {
    expect(() => parseScanResponse('{"foo":1}')).toThrow();
  });
});
