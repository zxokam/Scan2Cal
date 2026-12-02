import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { CalendarEvent } from "@/types";
import { EVENT_COLORS } from "@/types";

// MOCKED Google API tests — verify payload formatting and sync logic,
// not real Google connectivity.

process.env.GOOGLE_CLIENT_ID = "cid";
process.env.GOOGLE_CLIENT_SECRET = "csecret";
process.env.GOOGLE_REDIRECT_URI = "http://localhost:3000/api/auth/google/callback";

const { buildAuthUrl, exchangeCodeForTokens, toGoogleEventPayload, syncEvents, listCalendars } =
  await import("@/services/google/calendar");

function ev(partial: Partial<CalendarEvent>): CalendarEvent {
  return {
    id: partial.id ?? "e1",
    title: partial.title ?? "Lecture",
    date: partial.date ?? "2026-03-16",
    startTime: partial.startTime ?? "08:00",
    endTime: partial.endTime ?? "10:00",
    deadline: partial.deadline ?? null,
    category: "class",
    reminders: partial.reminders ?? [],
    recurrence: partial.recurrence ?? null,
    uncertainFields: [],
    selected: true,
    ...partial,
  };
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status });
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("buildAuthUrl", () => {
  it("builds a PKCE auth URL with minimal scopes", () => {
    const url = new URL(buildAuthUrl("state123", "challenge456"));
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    const p = url.searchParams;
    expect(p.get("client_id")).toBe("cid");
    expect(p.get("state")).toBe("state123");
    expect(p.get("code_challenge")).toBe("challenge456");
    expect(p.get("code_challenge_method")).toBe("S256");
    const scope = p.get("scope") ?? "";
    // minimum: events + calendar readonly + profile/email, nothing more
    expect(scope).toContain("calendar.events");
    expect(scope).toContain("calendar.readonly");
    expect(scope.split(" ")).toHaveLength(5);
  });
});

describe("exchangeCodeForTokens (mocked)", () => {
  it("posts the code + verifier to Google's token endpoint", async () => {
    const spy = vi.fn(async (url: string | URL, init?: RequestInit) => {
      expect(String(url)).toBe("https://oauth2.googleapis.com/token");
      const body = new URLSearchParams((init as RequestInit).body as string);
      expect(body.get("code")).toBe("the-code");
      expect(body.get("code_verifier")).toBe("the-verifier");
      expect(body.get("grant_type")).toBe("authorization_code");
      return jsonResponse(200, { access_token: "at", refresh_token: "rt", expires_in: 3600 });
    });
    vi.stubGlobal("fetch", spy);

    const tokens = await exchangeCodeForTokens("the-code", "the-verifier");
    expect(tokens.accessToken).toBe("at");
    expect(tokens.refreshToken).toBe("rt");
    expect(tokens.expiresAt).toBeGreaterThan(Date.now());
  });

  it("throws a GoogleApiError on a bad code", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(400, { error: { message: "invalid_grant" } }))
    );
    await expect(exchangeCodeForTokens("bad", "v")).rejects.toMatchObject({ status: 400 });
  });
});

describe("toGoogleEventPayload", () => {
  it("formats a timed event with timezone", () => {
    const p = toGoogleEventPayload(ev({}), "Asia/Kuala_Lumpur");
    expect(p.start).toEqual({ dateTime: "2026-03-16T08:00:00", timeZone: "Asia/Kuala_Lumpur" });
    expect(p.end).toEqual({ dateTime: "2026-03-16T10:00:00", timeZone: "Asia/Kuala_Lumpur" });
    expect(p.summary).toBe("Lecture");
  });

  it("defaults end to start + 1h when missing", () => {
    const p = toGoogleEventPayload(ev({ endTime: null }), "UTC");
    expect(p.end).toEqual({ dateTime: "2026-03-16T09:00:00", timeZone: "UTC" });
  });

  it("formats all-day events with exclusive end date", () => {
    const p = toGoogleEventPayload(ev({ startTime: null, endTime: null }), "UTC");
    expect(p.start).toEqual({ date: "2026-03-16" });
    expect(p.end).toEqual({ date: "2026-03-17" });
  });

  it("formats deadline events as timed", () => {
    const p = toGoogleEventPayload(ev({ date: null, deadline: "2026-03-20T23:59" }), "Asia/Kuala_Lumpur");
    expect(p.start).toEqual({ dateTime: "2026-03-20T23:59:00", timeZone: "Asia/Kuala_Lumpur" });
  });

  it("formats weekly RRULE with UNTIL and byDay (full RRULE: property line, as Google requires)", () => {
    const p = toGoogleEventPayload(
      ev({ recurrence: { freq: "weekly", byDay: [1, 3], until: "2026-06-30", excludedDates: [] } }),
      "UTC"
    );
    expect(p.recurrence).toEqual(["RRULE:FREQ=WEEKLY;UNTIL=20260630T235959Z;BYDAY=MO,WE"]);
  });

  it("dateless weekly session anchors and emits a full RRULE line", () => {
    const p = toGoogleEventPayload(
      ev({
        date: null,
        startTime: "07:00",
        endTime: "08:50",
        recurrence: { freq: "weekly", byDay: [1], until: null, excludedDates: [] },
      }),
      "Asia/Kuala_Lumpur"
    );
    const [rrule] = p.recurrence as string[];
    expect(rrule).toMatch(/^RRULE:FREQ=WEEKLY;UNTIL=\d{8}T235959Z;BYDAY=MO$/);
    expect((p.start as { dateTime?: string }).dateTime).toMatch(/^\d{4}-\d{2}-\d{2}T07:00:00$/);
  });

  it("never produces an RRULE without UNTIL", () => {
    const p = toGoogleEventPayload(ev({ recurrence: { freq: "daily", until: "2026-05-01", excludedDates: [] } }), "UTC");
    expect((p.recurrence as string[])[0]).toContain("UNTIL=20260501T235959Z");
  });

  it("includes EXDATE for excluded dates", () => {
    const p = toGoogleEventPayload(
      ev({ recurrence: { freq: "weekly", until: "2026-06-30", excludedDates: ["2026-03-23"] } }),
      "UTC"
    );
    expect((p.recurrence as string[]).some((r) => r.startsWith("EXDATE"))).toBe(true);
  });

  it("limits reminders to 5 with overrides", () => {
    const p = toGoogleEventPayload(
      ev({
        reminders: [
          { minutes: 5, method: "notification" },
          { minutes: 15, method: "notification" },
          { minutes: 30, method: "notification" },
          { minutes: 60, method: "notification" },
          { minutes: 1440, method: "notification" },
          { minutes: 4320, method: "notification" },
        ],
      }),
      "UTC"
    );
    const overrides = (p.reminders as { overrides: unknown[] }).overrides;
    expect(overrides).toHaveLength(5);
    expect(p.reminders).toMatchObject({ useDefault: false });
  });

  it("maps color names to Google numeric colorIds", () => {
    const p = toGoogleEventPayload(ev({ colorId: "tomato" }), "UTC");
    expect(p.colorId).toBe("11");
  });

  it("maps every EVENT_COLORS key to a valid Google id 1–11", () => {
    for (const name of Object.keys(EVENT_COLORS)) {
      const p = toGoogleEventPayload(ev({ colorId: name }), "UTC");
      expect(p.colorId, `color ${name}`).toMatch(/^([1-9]|10|11)$/);
    }
  });

  it("omits colorId when the event has no color", () => {
    const p = toGoogleEventPayload(ev({ colorId: undefined }), "UTC");
    expect(p.colorId).toBeUndefined();
  });
});

describe("syncEvents (mocked)", () => {
  const token = "fake-access-token";

  it("creates events and returns success results", async () => {
    const spy = vi.fn(async (url: string | URL, init?: RequestInit) => {
      if (String(url).includes("/calendarList")) {
        return jsonResponse(200, { items: [{ id: "cal1", summary: "Main", primary: true }] });
      }
      if (String(url).includes("timeMin")) {
        return jsonResponse(200, { items: [] }); // no existing events
      }
      expect(String(url)).toBe("https://www.googleapis.com/calendar/v3/calendars/cal1/events");
      expect((init as RequestInit).method).toBe("POST");
      return jsonResponse(200, { id: "g1", htmlLink: "https://calendar.google.com/e/g1" });
    });
    vi.stubGlobal("fetch", spy);

    const results = await syncEvents(token, [ev({ id: "a" })], {
      calendarId: "cal1",
      timezone: "Asia/Kuala_Lumpur",
      checkDuplicates: true,
      checkConflicts: true,
    });
    expect(results).toEqual([
      { eventId: "a", title: "Lecture", status: "success", calendarLink: "https://calendar.google.com/e/g1" },
    ]);
  });

  it("skips events that duplicate existing calendar entries", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        if (String(url).includes("timeMin")) {
          return jsonResponse(200, {
            items: [
              {
                id: "existing",
                summary: "Lecture",
                start: { dateTime: "2026-03-16T08:00:00+08:00" },
              },
            ],
          });
        }
        throw new Error("should not create a duplicate");
      })
    );

    const results = await syncEvents(token, [ev({ id: "a" })], {
      calendarId: "cal1",
      timezone: "Asia/Kuala_Lumpur",
      checkDuplicates: true,
      checkConflicts: false,
    });
    expect(results[0].status).toBe("duplicate");
  });

  it("reports per-event errors without failing the batch", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        if (String(url).includes("timeMin")) return jsonResponse(200, { items: [] });
        return jsonResponse(403, { error: { message: "forbidden for this event" } });
      })
    );

    const results = await syncEvents(token, [ev({ id: "a" }), ev({ id: "b", title: "Second" })], {
      calendarId: "cal1",
      timezone: "UTC",
      checkDuplicates: false,
      checkConflicts: false,
    });
    expect(results.every((r) => r.status === "error")).toBe(true);
    expect(results[0].message).toMatch(/forbidden/);
  });

  it("includes Google's field-level error details on a 400", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        if (String(url).includes("timeMin")) return jsonResponse(200, { items: [] });
        return jsonResponse(400, {
          error: {
            message: "Bad Request",
            errors: [
              {
                domain: "global",
                reason: "invalid",
                message: "Invalid value for colorId",
                location: "colorId",
                locationType: "other",
              },
            ],
          },
        });
      })
    );

    const results = await syncEvents(token, [ev({ id: "a" })], {
      calendarId: "cal1",
      timezone: "UTC",
      checkDuplicates: false,
      checkConflicts: false,
    });
    expect(results[0].status).toBe("error");
    expect(results[0].message).toMatch(/Bad Request/);
    expect(results[0].message).toMatch(/colorId/);
  });

  it("retries once without colorId/reminders when an event gets a 400 (old-client compat)", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        if (String(url).includes("timeMin")) return jsonResponse(200, { items: [] });
        const body = JSON.parse((init as RequestInit).body as string) as { colorId?: string };
        calls.push(body.colorId ?? "<none>");
        if (body.colorId) {
          // First attempt with an invalid color id → 400
          return jsonResponse(400, { error: { message: "Bad Request" } });
        }
        return jsonResponse(200, { id: "g1", htmlLink: "https://calendar.google.com/e/g1" });
      })
    );

    const results = await syncEvents(token, [ev({ id: "a", colorId: "peacock" })], {
      calendarId: "cal1",
      timezone: "UTC",
      checkDuplicates: false,
      checkConflicts: false,
    });
    expect(calls).toEqual(["9", "<none>"]); // mapped id sent, then stripped on retry
    expect(results[0].status).toBe("success");
    expect(results[0].calendarLink).toBe("https://calendar.google.com/e/g1");
  });

  it("retries without reminders when a reminders-bearing event 400s", async () => {
    const bodies: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL, init?: RequestInit) => {
        if (String(url).includes("timeMin")) return jsonResponse(200, { items: [] });
        const body = (init as RequestInit).body as string;
        bodies.push(body);
        if (JSON.parse(body).reminders) {
          return jsonResponse(400, { error: { message: "Bad Request", errors: [] } });
        }
        return jsonResponse(200, { id: "g1", htmlLink: "https://calendar.google.com/e/g1" });
      })
    );

    const results = await syncEvents(token, [ev({ id: "a", reminders: [{ minutes: 30, method: "notification" }] })], {
      calendarId: "cal1",
      timezone: "UTC",
      checkDuplicates: false,
      checkConflicts: false,
    });
    expect(bodies).toHaveLength(2);
    expect(JSON.parse(bodies[0]).reminders).toBeDefined();
    expect(JSON.parse(bodies[1]).reminders).toBeUndefined();
    expect(results[0].status).toBe("success");
  });

  it("omits the reminders block entirely when the event has none", () => {
    const p = toGoogleEventPayload(ev({ reminders: [] }), "UTC");
    expect(p.reminders).toBeUndefined();
  });

  it("listCalendars returns items from the calendarList endpoint", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) => {
        expect(String(url)).toContain("/users/me/calendarList");
        return jsonResponse(200, { items: [{ id: "cal1", summary: "Main", primary: true }] });
      })
    );
    const calendars = await listCalendars(token);
    expect(calendars).toHaveLength(1);
    expect(calendars[0].primary).toBe(true);
  });
});
