import { describe, it, expect } from "vitest";
import {
  normalizeTime,
  isValidDateStr,
  isValidTimeStr,
  addDays,
  weekdayNum,
  lookupMonth,
  lookupWeekday,
  parseWeekdayList,
  expandRecurrence,
  addMinutes,
} from "@/utils/datetime";

describe("normalizeTime", () => {
  it("parses 24h times", () => {
    expect(normalizeTime("14:30")).toBe("14:30");
    expect(normalizeTime("08:00")).toBe("08:00");
  });

  it("parses dotted Malaysian times", () => {
    expect(normalizeTime("8.30")).toBe("08:30");
    expect(normalizeTime("10.00")).toBe("10:00");
  });

  it("parses AM/PM", () => {
    expect(normalizeTime("8:30 AM")).toBe("08:30");
    expect(normalizeTime("2:30 PM")).toBe("14:30");
    expect(normalizeTime("12:00 PM")).toBe("12:00");
    expect(normalizeTime("12:00 AM")).toBe("00:00");
  });

  it("parses Bahasa Melayu day parts", () => {
    expect(normalizeTime("8.30 pagi")).toBe("08:30");
    expect(normalizeTime("2.30 petang")).toBe("14:30");
    expect(normalizeTime("8.00 malam")).toBe("20:00");
    expect(normalizeTime("2.00 tengah hari")).toBe("14:00");
  });

  it("handles hour-only and numeric input", () => {
    expect(normalizeTime("9")).toBe("09:00");
    expect(normalizeTime(9)).toBe("09:00");
  });

  it("returns null for garbage", () => {
    expect(normalizeTime("abc")).toBeNull();
    expect(normalizeTime(null)).toBeNull();
    expect(normalizeTime("25:99")).toBeNull();
    expect(normalizeTime("")).toBeNull();
  });
});

describe("date helpers", () => {
  it("validates date strings strictly", () => {
    expect(isValidDateStr("2026-03-15")).toBe(true);
    expect(isValidDateStr("2026-13-15")).toBe(false); // invalid month, rejected by Date.parse
    expect(isValidDateStr("15/03/2026")).toBe(false);
    expect(isValidDateStr(42)).toBe(false);
  });

  it("validates time strings", () => {
    expect(isValidTimeStr("08:30")).toBe(true);
    expect(isValidTimeStr("24:00")).toBe(false);
    expect(isValidTimeStr("8:30")).toBe(false);
  });

  it("adds days across months", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("computes weekday numbers", () => {
    expect(weekdayNum("2026-03-16")).toBe(1); // Monday
    expect(weekdayNum("2026-03-15")).toBe(0); // Sunday
  });
});

describe("month and weekday lookup (en + ms)", () => {
  it("matches English months", () => {
    expect(lookupMonth("March")).toBe(3);
    expect(lookupMonth("SEPTEMBER")).toBe(9);
    expect(lookupMonth("Jan")).toBe(1); // 3-char abbreviations match
    expect(lookupMonth("Ja")).toBeUndefined(); // too short
  });

  it("matches Bahasa Melayu months", () => {
    expect(lookupMonth("Mac")).toBe(3);
    expect(lookupMonth("OGOS")).toBe(8);
    expect(lookupMonth("Januari")).toBe(1);
  });

  it("matches weekdays in both languages", () => {
    expect(lookupWeekday("Monday")).toBe(1);
    expect(lookupWeekday("isnin")).toBe(1);
    expect(lookupWeekday("Jumaat")).toBe(5);
    expect(lookupWeekday("Sabtu")).toBe(6);
  });

  it("parses weekday lists", () => {
    expect(parseWeekdayList("Mon,Wed")).toEqual([1, 3]);
    expect(parseWeekdayList(["ISNIN", "Selasa"])).toEqual([1, 2]);
    expect(parseWeekdayList(3)).toEqual([3]);
    expect(parseWeekdayList("junk")).toEqual([]);
  });
});

describe("expandRecurrence", () => {
  it("expands weekly Monday classes with until date", () => {
    // 2026-03-16 is a Monday
    const occ = expandRecurrence("2026-03-16", "08:00", "10:00", "weekly", [1], "2026-04-06", []);
    expect(occ).toHaveLength(4); // Mar 16, 23, 30, Apr 6
    expect(occ.every((o) => weekdayNum(o.date) === 1)).toBe(true);
    expect(occ[0]).toEqual({ date: "2026-03-16", startTime: "08:00", endTime: "10:00" });
  });

  it("uses seed weekday when byDay empty", () => {
    const occ = expandRecurrence("2026-03-17", "09:00", "10:00", "weekly", undefined, "2026-03-31", []);
    expect(occ).toHaveLength(3); // three Tuesdays: Mar 17, 24, 31
    expect(occ.map((o) => o.date)).toEqual(["2026-03-17", "2026-03-24", "2026-03-31"]);
  });

  it("skips excluded dates (semester break)", () => {
    const occ = expandRecurrence("2026-03-16", "08:00", "10:00", "daily", undefined, "2026-03-20", ["2026-03-18"]);
    expect(occ.map((o) => o.date)).toEqual(["2026-03-16", "2026-03-17", "2026-03-19", "2026-03-20"]);
  });

  it("advances to first matching weekday after seed", () => {
    // seed is Friday Mar 13; weekly Mon from Mar 9
    const occ = expandRecurrence("2026-03-13", "10:00", "12:00", "weekly", [1], "2026-03-31", []);
    expect(occ.map((o) => o.date)).toEqual(["2026-03-16", "2026-03-23", "2026-03-30"]);
  });

  it("expands monthly same day-of-month", () => {
    const occ = expandRecurrence("2026-01-15", "09:00", "10:00", "monthly", undefined, "2026-04-30", []);
    expect(occ.map((o) => o.date)).toEqual(["2026-01-15", "2026-02-15", "2026-03-15", "2026-04-15"]);
  });

  it("caps occurrence count", () => {
    const occ = expandRecurrence("2020-01-01", "09:00", "10:00", "daily", undefined, "2030-01-01", []);
    expect(occ.length).toBeLessThanOrEqual(400);
  });
});

describe("time arithmetic", () => {
  it("adds minutes with day wrap", () => {
    expect(addMinutes("23:30", 60)).toBe("00:30");
    expect(addMinutes("09:15", 45)).toBe("10:00");
  });
});
