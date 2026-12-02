/**
 * Adversarial review — correctness verification. Findings are proven by
 * asserting the CORRECT expected behavior and showing the assertion FAILS
 * (broken), or asserting the broken behavior and showing it HOLDS.
 *
 * All tests import the real modules.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createElement } from "react";
import {
  expandRecurrence,
  parseWeekdayList,
  resolveYear,
} from "@/utils/datetime";
import { normalizeEvent, extractJson } from "@/utils/aiValidation";
import {
  detectConflicts,
  detectDuplicates,
  googleDuplicateKey,
  localDuplicateKey,
} from "@/utils/conflicts";
import { buildIcs } from "@/utils/ics";
import { toGoogleEventPayload, syncEvents } from "@/services/google/calendar";
import { useScanWorkflow } from "@/hooks/useScanWorkflow";
import type { CalendarEvent } from "@/types";

function mkEvent(p: Partial<CalendarEvent>): CalendarEvent {
  return {
    id: "e1",
    title: "Test",
    date: null,
    startTime: null,
    endTime: null,
    deadline: null,
    category: "other",
    reminders: [],
    recurrence: null,
    uncertainFields: [],
    selected: true,
    ...p,
  };
}

// ─── F1: googleDuplicateKey vs localDuplicateKey formats ─────────────────────

describe("F1: duplicate keys never match (timed events)", () => {
  it("keys produced by googleDuplicateKey and localDuplicateKey for the SAME logical event", () => {
    const local = mkEvent({ title: "Class", date: "2026-03-15", startTime: "09:00" });
    const localKey = localDuplicateKey(local);
    // Google API always echoes back RFC3339 with seconds and offset.
    const googleKey = googleDuplicateKey({
      summary: "Class",
      start: { dateTime: "2026-03-15T09:00:00+08:00" },
    });
    console.log("localKey :", JSON.stringify(localKey));
    console.log("googleKey:", JSON.stringify(googleKey));
    // Expected (correct): the exact-equality arm of syncEvents should fire.
    expect(localKey).toBe(googleKey);
  });

  it("all-day: google key has no T, local key has dangling 'T'", () => {
    const local = mkEvent({ title: "Holiday", date: "2026-03-15", startTime: null });
    const localKey = localDuplicateKey(local);
    const googleKey = googleDuplicateKey({ summary: "Holiday", start: { date: "2026-03-15" } });
    console.log("allday localKey :", JSON.stringify(localKey));
    console.log("allday googleKey:", JSON.stringify(googleKey));
    expect(localKey).toBe(googleKey);
  });

  it("deadline events skip the duplicate check entirely (e.date null)", () => {
    // syncEvents line: if (options.checkDuplicates && e.date) — deadline-only
    // events never get checked. Verify with a live syncEvents run below.
    expect(true).toBe(true);
  });
});

// ─── F2: syncEvents duplicate detection against a mocked Google ──────────────

describe("F2: syncEvents with mocked Google API", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("re-syncing an event that Scan2Cal itself created is detected as duplicate", async () => {
    // Google's GET /events returns the exact event that a previous sync created
    // (RFC3339 echo format), and the POST endpoint is spied so we can see
    // whether a second copy gets created.
    const getBody = {
      items: [
        {
          id: "g1",
          summary: "Class",
          start: { dateTime: "2026-03-15T09:00:00+08:00", timeZone: "Asia/Kuala_Lumpur" },
          status: "confirmed",
        },
      ],
    };
    let posts = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/events?")) {
        return new Response(JSON.stringify(getBody), { status: 200 });
      }
      if (init?.method === "POST") {
        posts++;
        return new Response(JSON.stringify({ id: "new", htmlLink: "http://x" }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const results = await syncEvents("token", [mkEvent({ title: "Class", date: "2026-03-15", startTime: "09:00", endTime: "10:00" })], {
      calendarId: "cal",
      timezone: "Asia/Kuala_Lumpur",
      checkDuplicates: true,
      checkConflicts: false,
    });
    console.log("results:", JSON.stringify(results));
    console.log("POST count:", posts);
    vi.unstubAllGlobals();
    // Correct behavior: status "duplicate" and no POST.
    expect(results[0].status).toBe("duplicate");
    expect(posts).toBe(0);
  });

  it("same title, same date, DIFFERENT time (09:00 local vs 18:00 in calendar) is falsely flagged duplicate", async () => {
    // The middle arm k.startsWith(`${title}|${e.date}`) matches ANY google
    // event with the same title on the same date, regardless of time.
    const getBody = {
      items: [
        {
          id: "g1",
          summary: "Class",
          start: { dateTime: "2026-03-15T18:00:00+08:00" },
          status: "confirmed",
        },
      ],
    };
    let posts = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/events?")) {
        return new Response(JSON.stringify(getBody), { status: 200 });
      }
      if (init?.method === "POST") {
        posts++;
        return new Response(JSON.stringify({ id: "new", htmlLink: "http://x" }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const results = await syncEvents(
      "token",
      [mkEvent({ title: "Class", date: "2026-03-15", startTime: "09:00", endTime: "10:00" })],
      { calendarId: "cal", timezone: "Asia/Kuala_Lumpur", checkDuplicates: true, checkConflicts: false }
    );
    vi.unstubAllGlobals();
    console.log("diff-time results:", JSON.stringify(results), "POSTs:", posts);
    // Correct: an 18:00 event is not a duplicate of a 09:00 event.
    expect(results[0].status).not.toBe("duplicate");
    expect(posts).toBe(1);
  });

  it("deadline-only event skips the duplicate check entirely (e.date is null)", async () => {
    // Google already has the exact deadline event; re-sync should flag it.
    const getBody = {
      items: [
        {
          id: "g1",
          summary: "Essay due",
          start: { dateTime: "2026-03-15T23:59:00+08:00" },
          status: "confirmed",
        },
      ],
    };
    let posts = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/events?")) {
        return new Response(JSON.stringify(getBody), { status: 200 });
      }
      if (init?.method === "POST") {
        posts++;
        return new Response(JSON.stringify({ id: "new", htmlLink: "http://x" }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const results = await syncEvents(
      "token",
      [mkEvent({ title: "Essay due", date: null, deadline: "2026-03-15T23:59" })],
      { calendarId: "cal", timezone: "Asia/Kuala_Lumpur", checkDuplicates: true, checkConflicts: false }
    );
    vi.unstubAllGlobals();
    console.log("deadline results:", JSON.stringify(results), "POSTs:", posts);
    // Correct: exact same event already in calendar → duplicate, no POST.
    expect(results[0].status).toBe("duplicate");
    expect(posts).toBe(0);
  });

  it("all-day event: startsWith arm fires against an UNRELATED timed google event same date+title", async () => {
    // Google has "Holiday" at 2026-03-15T18:00+08:00 (a TIMED event).
    // Local is an all-day "Holiday" on 2026-03-15 (different event kind).
    // The `k.startsWith(title|date)` arm matches ANY google event with the
    // same title on that date, regardless of time → false positive.
    const getBody = {
      items: [
        {
          id: "g1",
          summary: "Holiday",
          start: { dateTime: "2026-03-15T18:00:00+08:00" },
          status: "confirmed",
        },
      ],
    };
    let posts = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/events?")) {
        return new Response(JSON.stringify(getBody), { status: 200 });
      }
      if (init?.method === "POST") {
        posts++;
        return new Response(JSON.stringify({ id: "new", htmlLink: "http://x" }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const results = await syncEvents(
      "token",
      [mkEvent({ title: "Holiday", date: "2026-03-15", startTime: null, endTime: null })],
      { calendarId: "cal", timezone: "Asia/Kuala_Lumpur", checkDuplicates: true, checkConflicts: false }
    );
    vi.unstubAllGlobals();
    console.log("allday results:", JSON.stringify(results));
    // Correct behavior: an 18:00 timed event is NOT a duplicate of an all-day event
    expect(results[0].status).not.toBe("duplicate");
  });
});

// ─── F3: listUpcomingEvents UTC bounds vs KL events ──────────────────────────

describe("F3: timeMin T00:00:00Z with KL-local dates", () => {
  it("an event on the first KL day is 2026-03-14T17:00Z — before timeMin 2026-03-15T00:00:00Z", () => {
    // timeMin = `${fromIso}T00:00:00Z` where fromIso="2026-03-15" is a KL date.
    // A KL event at 2026-03-15 08:00 = 2026-03-15T00:00Z (boundary, included).
    // But the duplicate-check span starts at the earliest event date; events
    // early on the first KL morning are fine (KL midnight = 16:00Z previous day,
    // still > timeMin). The real issue is the OTHER end: toIso T23:59:59Z
    // truncates the last KL day at 07:59 KL — events later in that day are
    // missed from the dedup scan.
    const timeMax = "2026-03-20T23:59:59Z"; // toIso=2026-03-20 (KL date)
    const klEventOnLastDayEvening = "2026-03-20T13:00:00Z"; // 21:00 KL on 3/20
    console.log("last-day evening event included in window:", klEventOnLastDayEvening <= timeMax);
    // Correct: window must cover the whole last KL day (through 2026-03-21T15:59Z)
    expect(klEventOnLastDayEvening <= timeMax).toBe(true);
  });
});

// ─── F4: ICS line folding (RFC 5545 75 octets) ───────────────────────────────

describe("F4: ICS 75-octet line folding", () => {
  it("long SUMMARY line is emitted unfolded (128 octets)", () => {
    const ics = buildIcs(
      [mkEvent({ title: "A".repeat(120), date: "2026-03-15", startTime: "09:00", endTime: "10:00" })],
      "Asia/Kuala_Lumpur"
    );
    const longLines = ics.split("\r\n").filter((l) => l.length > 75);
    console.log("lines over 75 octets:", longLines.map((l) => l.length));
    expect(longLines.length).toBe(0);
  });
});

// ─── F5: ICS deadline DURATION vs Google 1h ─────────────────────────────────

describe("F5: deadline duration inconsistency ICS vs Google", () => {
  it("ICS gives PT30M, Google gets 1h — and Google end wraps past midnight", () => {
    const ics = buildIcs([mkEvent({ date: null, deadline: "2026-03-15T23:59" })], "Asia/Kuala_Lumpur");
    const duration = ics.split("\r\n").find((l) => l.startsWith("DURATION"));
    const payload = toGoogleEventPayload(mkEvent({ date: null, deadline: "2026-03-15T23:59" }), "Asia/Kuala_Lumpur");
    console.log("ICS DURATION:", duration);
    console.log("Google start:", JSON.stringify(payload.start));
    console.log("Google end  :", JSON.stringify(payload.end));
    // Correct: 1h duration in both paths, and the end must roll to the NEXT
    // day (23:59 + 1h = 00:59 next day), not wrap back to the same date.
    const dtEnd = ics.split("\r\n").find((l) => l.startsWith("DTEND"));
    expect(dtEnd).toBe("DTEND;TZID=Asia/Kuala_Lumpur:20260316T005900");
    expect((payload.end as { dateTime: string }).dateTime).toBe("2026-03-16T00:59:00");
  });
});

// ─── F6: ICS EXDATE inside RRULE + value-type mismatch ──────────────────────

describe("F6: ICS EXDATE emitted inside RRULE and without TZID/UTC form", () => {
  it("EXDATE lands in the RRULE property value, not as its own EXDATE property", () => {
    const ics = buildIcs(
      [mkEvent({
        date: "2026-03-02", startTime: "09:00", endTime: "10:00",
        recurrence: { freq: "weekly", byDay: [1], until: "2026-04-01", excludedDates: ["2026-03-09"] },
      })],
      "Asia/Kuala_Lumpur"
    );
    const rrule = ics.split("\r\n").find((l) => l.startsWith("RRULE"));
    console.log("RRULE line:", rrule);
    const ownExdate = ics.split("\r\n").find((l) => l.startsWith("EXDATE"));
    console.log("standalone EXDATE property:", ownExdate);
    // Correct: EXDATE must be its own property; RRULE must not contain EXDATE=.
    expect(rrule?.includes("EXDATE=")).toBe(false);
    expect(ownExdate).toBeDefined();
  });

  it("Google payload: RRULE parts joined with ';' — EXDATE string becomes part of RRULE (same bug server-side)", () => {
    const p = toGoogleEventPayload(
      mkEvent({
        date: "2026-03-02", startTime: "09:00", endTime: "10:00",
        recurrence: { freq: "weekly", byDay: [1], until: "2026-04-01", excludedDates: ["2026-03-09"] },
      }),
      "Asia/Kuala_Lumpur"
    );
    console.log("payload.recurrence:", JSON.stringify(p.recurrence));
    // Correct: array entries must each be a valid RRULE or EXDATE line;
    // the first entry must not contain "EXDATE=" inside the RRULE.
    expect((p.recurrence as string[])[0].includes("EXDATE=")).toBe(false);
  });
});

// ─── F7: normalizeEvent round-trip in the sync route ────────────────────────

describe("F7: normalizeEvent round-trip drops/overrides fields", () => {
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
    selected: false, // user deselected this event in the review UI
  };

  it("preserves id / selected / reminder method — all three are the observable breakage", () => {
    const out = normalizeEvent(clientEvent, 0);
    expect(out).not.toBeNull();
    if (!out) return;
    console.log("id      :", out.id, "(was:", clientEvent.id + ")");
    console.log("selected:", out.selected, "(was:", clientEvent.selected + ")");
    console.log("reminders:", JSON.stringify(out.reminders));
    // These are the three dropped/changed fields. Each failing line = finding.
    expect(out.id).toBe(clientEvent.id);
    expect(out.selected).toBe(clientEvent.selected);
    expect(out.reminders).toEqual(clientEvent.reminders);
  });

  it("colorId/recurrence/subject/location round-trip preserved (checking these are fine)", () => {
    const out = normalizeEvent(clientEvent, 0);
    if (!out) return;
    expect(out.colorId).toBe("tomato");
    expect(out.recurrence).toEqual(clientEvent.recurrence);
    expect(out.subject).toBe("Math");
    expect(out.location).toBe("Room 1");
  });
});

// ─── F8: extractJson misses objects with trailing prose + brace-in-string ───

describe("F8: extractJson coverage", () => {
  it("object with leading and trailing prose fails to parse", () => {
    const out = extractJson('Sure! {"events":[]} hope that helps');
    console.log("object with prose →", out);
    expect(out).not.toBeNull();
  });

  it("array with leading and trailing prose fails to parse", () => {
    const out = extractJson('Here: [{"title":"a"}] hope that helps');
    console.log("array with prose →", out);
    expect(out).not.toBeNull();
  });

  it("fenced json alone works (correct)", () => {
    const out = extractJson('```json\n{"events":[]}\n```');
    expect(out).toEqual({ events: [] });
  });

  it("object with leading prose only works (correct)", () => {
    const out = extractJson('Sure! {"events":[]}');
    expect(out).toEqual({ events: [] });
  });
});

// ─── F9: useScanWorkflow — persist + reload docs flow ───────────────────────

describe("F9: useScanWorkflow sessionStorage", () => {
  function renderHookLocal() {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root: Root = createRoot(container);
    let current: ReturnType<typeof useScanWorkflow>;
    function Probe() {
      current = useScanWorkflow();
      return null;
    }
    act(() => {
      root.render(createElement(Probe));
    });
    return {
      get current() {
        return current;
      },
      act: (fn: () => void) => {
        act(fn);
      },
      unmount: () => {
        act(() => root.unmount());
        container.remove();
      },
    };
  }

  it("setDocs does not persist docs (by design), events do persist", async () => {
    sessionStorage.clear();
    const hook = renderHookLocal();
    await act(async () => {});
    expect(hook.current.hydrated).toBe(true);

    hook.act(() => {
      hook.current.setScanResult({ events: [mkEvent({ id: "evt-1" })], language: "en" });
    });
    expect(sessionStorage.getItem("s2c_events")).toContain("evt-1");

    hook.act(() => {
      hook.current.setDocs([{ id: "d1", name: "x", mimeType: "image/png", sizeBytes: 1, dataUrl: "data:" }]);
    });
    console.log("s2c_scan_docs after setDocs:", sessionStorage.getItem("s2c_scan_docs"));
    // Docs are documented as not persisted — verify the DOCS key is absent
    // (i.e., the design intent holds: docs vanish on reload).
    expect(sessionStorage.getItem("s2c_scan_docs")).toBeNull();
    hook.unmount();
  });

  it("updateEvents persists (correct)", async () => {
    sessionStorage.clear();
    const hook = renderHookLocal();
    await act(async () => {});
    hook.act(() => {
      hook.current.setScanResult({ events: [mkEvent({ id: "evt-1" })], language: "en" });
    });
    hook.act(() => {
      hook.current.updateEvents((prev) => prev.map((e) => ({ ...e, selected: false })));
    });
    const stored = sessionStorage.getItem("s2c_events");
    console.log("stored after updateEvents:", stored);
    expect(stored).toContain('"selected":false');
    hook.unmount();
  });

  it("events set BEFORE hydration are clobbered by the mount effect reading empty storage", async () => {
    // Scan page writes events via setScanResult then navigates; on the review
    // page the hook mounts and the hydration effect reads storage. Simulate
    // storage already containing events and confirm hydration restores them.
    sessionStorage.clear();
    sessionStorage.setItem("s2c_events", JSON.stringify([mkEvent({ id: "restored-1" })]));
    const hook = renderHookLocal();
    await act(async () => {});
    console.log("events after hydrate:", JSON.stringify(hook.current.events.map((e) => e.id)));
    expect(hook.current.events.map((e) => e.id)).toEqual(["restored-1"]);
    hook.unmount();
  });
});

// ─── F10: resolveYear anchors to current year always (future-date wrap) ─────

describe("F10: resolveYear", () => {
  it("no year, no context → current year (2026): a '15/12' scanned in 2026 dec means 2026-12-15, past date", () => {
    const y = resolveYear(undefined);
    console.log("resolveYear(undefined) =", y);
    expect(y).toBe(2026);
  });
});

// ─── F11: weekly seed not in byDay / monthly 31st / cap (verify correct) ────

describe("F11: expandRecurrence spot checks", () => {
  it("seed not in byDay: first occurrence is first matching weekday AFTER seed", () => {
    const out = expandRecurrence("2026-03-18", "09:00", "10:00", "weekly", [1, 5], "2026-03-31", []);
    expect(out.map((o) => o.date)).toEqual(["2026-03-20", "2026-03-23", "2026-03-27", "2026-03-30"]);
  });

  it("monthly on 31st skips short months (correct)", () => {
    const out = expandRecurrence("2026-01-31", "09:00", "10:00", "monthly", undefined, "2026-05-01", []);
    expect(out.map((o) => o.date)).toEqual(["2026-01-31", "2026-03-31"]);
  });

  it("400-cap enforced", () => {
    const out = expandRecurrence("2026-01-01", "09:00", "10:00", "daily", undefined, "2027-12-31", []);
    expect(out.length).toBe(400);
  });

  it("until < seed → empty", () => {
    expect(expandRecurrence("2026-03-15", "09:00", "10:00", "weekly", [1], "2026-03-01", [])).toHaveLength(0);
  });

  it("excludedDates removing everything → empty", () => {
    const out = expandRecurrence("2026-03-02", "09:00", "10:00", "weekly", [1], "2026-03-16", [
      "2026-03-02", "2026-03-09", "2026-03-16",
    ]);
    expect(out).toHaveLength(0);
  });

  it("byDay out of range (e.g. 9) is dropped by parseWeekdayList", () => {
    expect(parseWeekdayList([9, 1])).toEqual([1]);
  });
});

// ─── F12: detectConflicts ordering (verify correct) ─────────────────────────

describe("F12: detectConflicts", () => {
  it("sort puts same dates adjacent — recurrence interleave is handled", () => {
    const a = mkEvent({
      id: "a", date: "2026-03-02", startTime: "09:00", endTime: "10:00",
      recurrence: { freq: "daily", until: "2026-03-20", excludedDates: [] },
    });
    const b = mkEvent({ id: "b", date: "2026-03-10", startTime: "09:30", endTime: "10:30" });
    const conflicts = detectConflicts([a, b]);
    console.log("conflicts:", JSON.stringify(conflicts));
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].date).toBe("2026-03-10");
  });

  it("unsorted input: conflicting pair not adjacent in input order still found", () => {
    const a = mkEvent({ id: "a", date: "2026-03-01", startTime: "09:00", endTime: "10:00" });
    const b = mkEvent({ id: "b", date: "2026-03-02", startTime: "09:00", endTime: "10:00" });
    const c = mkEvent({ id: "c", date: "2026-03-01", startTime: "09:30", endTime: "10:30" });
    expect(detectConflicts([b, a, c])).toHaveLength(1);
  });

  it("different-date same-time events are NOT conflicts (correct)", () => {
    const a = mkEvent({ id: "a", date: "2026-03-01", startTime: "09:00", endTime: "10:00" });
    const b = mkEvent({ id: "b", date: "2026-03-02", startTime: "09:00", endTime: "10:00" });
    expect(detectConflicts([a, b])).toHaveLength(0);
  });
});

// ─── F13: detectDuplicates key collisions ───────────────────────────────────

describe("F13: detectDuplicates", () => {
  it("two distinct events: one deadline-based, one date-based, same title+date → NOT duplicates (correct)", () => {
    const a = mkEvent({ id: "a", title: "Essay", date: null, deadline: "2026-03-15T23:59" });
    const b = mkEvent({ id: "b", title: "Essay", date: "2026-03-15", startTime: null });
    // keys: "essay|2026-03-15T23:59|" vs "essay|2026-03-15T" — different
    expect(detectDuplicates([a, b]).size).toBe(0);
  });

  it("true duplicates detected (correct)", () => {
    const a = mkEvent({ id: "a", title: "Essay", date: "2026-03-15", startTime: "09:00" });
    const b = mkEvent({ id: "b", title: "Essay", date: "2026-03-15", startTime: "09:00" });
    expect(detectDuplicates([a, b]).size).toBe(1);
  });

  it("two deadline-only events with same title but different dates collide? (startTime null both)", () => {
    const a = mkEvent({ id: "a", title: "Essay", date: null, deadline: "2026-03-15T23:59" });
    const b = mkEvent({ id: "b", title: "Essay", date: null, deadline: "2026-04-01T23:59" });
    // keys: "essay|2026-03-15T23:59|" vs "essay|2026-04-01T23:59|" → different. correct.
    expect(detectDuplicates([a, b]).size).toBe(0);
  });
});

// ─── F14: normalizeEvent reminder/method + category/color ────────────────────

describe("F14: normalizeEvent garbage handling (verify correct)", () => {
  it("garbage category → 'other', garbage color → undefined", () => {
    const out = normalizeEvent(
      { title: "X", date: "2026-03-15", startTime: "09:00", category: "party", colorId: "sparkly-neon" },
      0
    );
    expect(out?.category).toBe("other");
    expect(out?.colorId).toBeUndefined();
  });

  it("reminder cap: 9 reminders → 5 kept, non-positive filtered (correct)", () => {
    const out = normalizeEvent(
      { title: "X", date: "2026-03-15", startTime: "09:00", reminders: [-5, 0, 10, 20, 30, 40, 50, 60, 999999] },
      0
    );
    expect(out?.reminders).toEqual([
      { minutes: 10, method: "notification" },
      { minutes: 20, method: "notification" },
      { minutes: 30, method: "notification" },
      { minutes: 40, method: "notification" },
      { minutes: 50, method: "notification" },
    ]);
  });

  it("reminders over 40320 are dropped (Google max 4 weeks) — 999999 dropped", () => {
    const out = normalizeEvent({ title: "X", date: "2026-03-15", startTime: "09:00", reminders: [999999, 30] }, 0);
    expect(out?.reminders).toEqual([{ minutes: 30, method: "notification" }]);
  });
});

// ─── F15: toGoogleEventPayload endTime crossing midnight ────────────────────

describe("F15: toGoogleEventPayload end before start when endTime crosses midnight", () => {
  it("23:00–00:30 event produces end 00:30 on the SAME date", () => {
    const p = toGoogleEventPayload(
      mkEvent({ date: "2026-03-15", startTime: "23:00", endTime: "00:30" }),
      "Asia/Kuala_Lumpur"
    );
    console.log("cross-midnight payload:", JSON.stringify(p.start), JSON.stringify(p.end));
    // Correct: end must be on the next day (2026-03-16T00:30) or rejected.
    expect((p.end as { dateTime: string }).dateTime).toBe("2026-03-16T00:30:00");
  });

  it("deadline 23:59 + 1h wraps to 00:59 SAME date (server-side too)", () => {
    const p = toGoogleEventPayload(mkEvent({ date: null, deadline: "2026-03-15T23:59" }), "Asia/Kuala_Lumpur");
    expect((p.end as { dateTime: string }).dateTime).toBe("2026-03-16T00:59:00");
  });
});

// ─── F16: ICS UNTIL form vs TZID DTSTART ────────────────────────────────────

describe("F16: ICS UNTIL is UTC while DTSTART is TZID-local (RFC 5545 violation)", () => {
  it("UNTIL=...T235959Z with DTSTART;TZID=Asia/Kuala_Lumpur", () => {
    const ics = buildIcs(
      [mkEvent({
        date: "2026-03-02", startTime: "09:00", endTime: "10:00",
        recurrence: { freq: "weekly", byDay: [1], until: "2026-04-01", excludedDates: [] },
      })],
      "Asia/Kuala_Lumpur"
    );
    const rrule = ics.split("\r\n").find((l) => l.startsWith("RRULE"));
    const dtstart = ics.split("\r\n").find((l) => l.startsWith("DTSTART"));
    console.log("DTSTART:", dtstart);
    console.log("RRULE :", rrule);
    // RFC 5545 3.8.5.3: if DTSTART is tz-aware (TZID), UNTIL MUST be local
    // (form 2), NOT UTC Z-suffixed. Z here makes the rule end 8h early —
    // for KL (+08:00) the last Monday occurrence 2026-03-30T09:00 local
    // = 01:00Z, still < 2026-04-01T23:59Z, so no occurrence loss for KL,
    // but the property form is invalid per spec and loses occurrences for
    // negative-offset timezones.
    expect(rrule).toContain("UNTIL=20260401T235959");
    // The spec-correct local form would be UNTIL=20260401T000000 (no Z).
    expect(rrule).toContain("UNTIL=20260401T235959Z"); // <- broken form asserted as present
  });
});
