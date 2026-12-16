/**
 * Zero-dependency Scan2Cal domain logic for the Node.js Executa:
 * date/time normalization, AI output validation, conflict & duplicate checks,
 * and RFC 5545 .ics export.
 */

const VALID_CATEGORIES = new Set([
  "class", "assignment", "exam", "event", "meeting", "work", "appointment", "other",
]);

const VALID_COLORS = new Set([
  "tomato", "flamingo", "tangerine", "banana", "sage", "basil",
  "peacock", "blueberry", "lavender", "grape", "graphite",
]);

const WEEKDAY_LOOKUP = {
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
  ahad: 0, isnin: 1, selasa: 2, rabu: 3, khamis: 4, jumaat: 5, sabtu: 6,
  sel: 2, kha: 4, jum: 5, sab: 6,
};

const WEEKDAY_MAP = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

export function isValidDateStr(d) {
  return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
}

export function parseDate(d) {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

export function addDays(d, days) {
  const date = parseDate(d);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weekdayNum(d) {
  return parseDate(d).getUTCDay();
}

export function buildDate(year, month, day) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return d.toISOString().slice(0, 10);
}

export function firstMatchingWeekday(from, weekdays) {
  if (!weekdays?.length) return null;
  let cursor = from;
  for (let i = 0; i < 7; i++) {
    if (weekdays.includes(weekdayNum(cursor))) return cursor;
    cursor = addDays(cursor, 1);
  }
  return null;
}

export function defaultSemesterEnd(from, weeks = 14) {
  return addDays(from, weeks * 7 - 1);
}

export function lookupWeekday(name) {
  if (typeof name !== "string") return undefined;
  const w = name.trim().toLowerCase().replace(/(esday|day|urs|urday)$/, "");
  return WEEKDAY_LOOKUP[w.slice(0, 3)] ?? WEEKDAY_LOOKUP[w];
}

export function isValidWeekdayNum(n) {
  return typeof n === "number" && n >= 0 && n <= 6 && Number.isInteger(n);
}

export function parseWeekdayList(input) {
  const parts = Array.isArray(input)
    ? input
    : typeof input === "string"
      ? input.split(/[,/\s]+/)
      : [input];
  const out = new Set();
  for (const p of parts) {
    if (isValidWeekdayNum(p)) out.add(p);
    else {
      const w = lookupWeekday(p);
      if (w !== undefined) out.add(w);
    }
  }
  return [...out].sort((a, b) => a - b);
}

export function normalizeTime(raw) {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  let s = String(raw).trim().toLowerCase();
  const amPm = /(a\.?m\.?|p\.?m\.?|pagi|tengah hari|petang|malam)\s*$/.exec(s);
  let suffix = null;
  if (amPm) {
    suffix = amPm[1];
    s = s.slice(0, s.length - amPm[1].length).trim();
  }
  const m = /^(\d{1,2})[.:](\d{2})$/.exec(s) ?? /^(\d{1,2})$/.exec(s);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  if (h > 24 || min > 59) return null;
  if (h === 24) h = 0;
  if (suffix) {
    const isPM = /^p\.?m/.test(suffix) || /^(tengah|petang|malam)/.test(suffix);
    if (isPM) {
      if (h < 12) h += 12;
    } else if (h === 12) {
      h = 0;
    }
  }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

export function timeToMinutes(t) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(total) {
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function endAfterDuration(date, time, durationMinutes) {
  const total = timeToMinutes(time) + durationMinutes;
  const days = Math.floor(total / 1440);
  const rem = total % 1440;
  return { date: days > 0 ? addDays(date, days) : date, time: minutesToTime(rem) };
}

export function endOnOrAfter(date, startTime, endTime) {
  if (timeToMinutes(endTime) > timeToMinutes(startTime)) return { date, time: endTime };
  return { date: addDays(date, 1), time: endTime };
}

export function eventDescription(e) {
  return [
    e.description,
    e.subject ? `Subject: ${e.subject}${e.subjectCode ? ` (${e.subjectCode})` : ""}` : "",
    e.organizer ? `Organiser: ${e.organizer}` : "",
  ].filter(Boolean);
}

export function expandRecurrence(seedDate, startTime, endTime, freq, byDay, until, excludedDates = []) {
  const excluded = new Set(excludedDates);
  const out = [];
  const cap = 400;
  let cursor = seedDate;
  const safetyDate = addDays(until, 1);

  if (freq === "weekly") {
    const weekdays = byDay?.length ? byDay : [weekdayNum(seedDate)];
    while (!weekdays.includes(weekdayNum(cursor)) && cursor <= safetyDate) {
      cursor = addDays(cursor, 1);
    }
    while (cursor <= until && out.length < cap) {
      if (weekdays.includes(weekdayNum(cursor)) && !excluded.has(cursor)) {
        out.push({ date: cursor, startTime, endTime });
      }
      cursor = addDays(cursor, 1);
    }
  } else if (freq === "daily") {
    while (cursor <= until && out.length < cap) {
      if (!excluded.has(cursor)) out.push({ date: cursor, startTime, endTime });
      cursor = addDays(cursor, 1);
    }
  } else {
    const seed = parseDate(seedDate);
    let y = seed.getUTCFullYear();
    let mo = seed.getUTCMonth();
    const dayOfMonth = seed.getUTCDate();
    for (let i = 0; i < 60 && out.length < cap; i++) {
      const d = buildDate(y, mo + 1, dayOfMonth);
      if (d && d >= seedDate && d <= until && !excluded.has(d)) {
        out.push({ date: d, startTime, endTime });
      }
      mo += 1;
      if (mo > 11) {
        mo = 0;
        y += 1;
      }
      if (buildDate(y, mo + 1, 1) > safetyDate) break;
    }
  }
  return out;
}

function str(v, maxLen = 300) {
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  return s ? s.slice(0, maxLen) : undefined;
}

function safeReminders(v) {
  if (!Array.isArray(v)) return [];
  const mapped = [];
  for (const r of v) {
    if (typeof r === "number") {
      if (r > 0 && r <= 40320) mapped.push({ minutes: r, method: "notification" });
    } else if (r && typeof r === "object") {
      const min = Number(r.minutes ?? r.minutesBefore ?? 30);
      const method = r.method === "email" ? "email" : "notification";
      if (min > 0 && min <= 40320) mapped.push({ minutes: min, method });
    }
  }
  return mapped.slice(0, 5);
}

function safeRecurrence(v) {
  if (!v || typeof v !== "object") return null;
  const freq = v.freq ?? v.frequency;
  if (freq !== "weekly" && freq !== "daily" && freq !== "monthly") return null;
  const rawUntil = v.until ?? v.endDate;
  let until;
  if (rawUntil === null || rawUntil === undefined || rawUntil === "") {
    until = null;
  } else if (isValidDateStr(rawUntil) && rawUntil >= "2000-01-01") {
    until = rawUntil;
  } else {
    return null;
  }
  const excluded = Array.isArray(v.excludedDates) ? v.excludedDates.filter(isValidDateStr) : [];
  const byDay = parseWeekdayList(v.byDay ?? v.weekdays).filter(isValidWeekdayNum);
  return { freq, until, excludedDates: excluded, byDay: byDay.length ? byDay : undefined };
}

export function normalizeEvent(raw, idx) {
  if (!raw || typeof raw !== "object") return null;
  const title = str(raw.title ?? raw.eventTitle ?? raw.name, 160);
  const subject = str(raw.subject ?? raw.subjectName, 160);
  const subjectCode = str(raw.subjectCode ?? raw.code, 40);
  const rawDate = raw.date ?? raw.eventDate;
  const date = isValidDateStr(rawDate) ? rawDate : null;
  const rawDeadline = raw.deadline ?? raw.dueDate;
  const deadlineDate = isValidDateStr(rawDeadline) ? rawDeadline : null;
  const startTime = normalizeTime(raw.startTime ?? raw.start ?? raw.from);
  const endTime = normalizeTime(raw.endTime ?? raw.end ?? raw.to);

  let deadline = null;
  if (typeof rawDeadline === "string") {
    const dt = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(rawDeadline);
    if (dt && isValidDateStr(dt[1])) {
      const t = normalizeTime(dt[2]);
      deadline = t ? `${dt[1]}T${t}` : `${dt[1]}T23:59`;
    }
  }
  if (!deadline && deadlineDate) {
    deadline = `${deadlineDate}T${normalizeTime(raw.deadlineTime ?? "23:59") ?? "23:59"}`;
  }

  const categoryRaw = raw.category ?? raw.type ?? "other";
  const category = VALID_CATEGORIES.has(categoryRaw) ? categoryRaw : "other";
  const colorId = typeof raw.colorId === "string" && VALID_COLORS.has(raw.colorId) ? raw.colorId : undefined;

  const effectiveTitle = title ?? subject ?? subjectCode;
  if (!effectiveTitle && !date && !deadlineDate) return null;

  const uncertain = [];
  if (!effectiveTitle) uncertain.push("title");
  if (!date && !deadlineDate) uncertain.push("date");
  if (date && !startTime) uncertain.push("startTime");
  if (date && startTime && !endTime) uncertain.push("endTime");
  if (Array.isArray(raw.uncertainFields)) {
    for (const f of raw.uncertainFields.slice(0, 8)) {
      if (typeof f === "string" && f.trim()) uncertain.push(f.trim());
    }
  } else if (raw.confidence === "low" || raw.uncertain === true) {
    if (typeof raw.uncertainFields === "string" && raw.uncertainFields) {
      uncertain.push(...raw.uncertainFields.split(/[,;]+/).map((s) => s.trim()).filter(Boolean).slice(0, 8));
    } else {
      uncertain.push("ai");
    }
  }

  const recurrence = safeRecurrence(raw.recurrence);
  if (recurrence && !date) uncertain.push("recurrenceStart");
  if (recurrence && !recurrence.until) uncertain.push("recurrenceUntil");

  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : `evt-${idx}-${Date.now().toString(36)}`,
    title: effectiveTitle ?? "Untitled event",
    subject,
    subjectCode,
    date,
    startTime,
    endTime,
    deadline,
    location: str(raw.location ?? raw.venue, 200),
    description: str(raw.description ?? raw.notes, 1000),
    organizer: str(raw.organizer ?? raw.lecturer, 160),
    category,
    colorId,
    reminders: safeReminders(raw.reminders),
    recurrence,
    uncertainFields: [...new Set(uncertain)],
    selected: typeof raw.selected === "boolean" ? raw.selected : true,
  };
}

function duplicateKey(e) {
  const days = e.recurrence?.byDay ?? [];
  return [
    e.title.trim().toLowerCase(),
    e.date ?? "",
    e.recurrence ? `w${days.join(",")}` : "",
    e.startTime ?? "",
    e.endTime ?? "",
    (e.location ?? "").trim().toLowerCase(),
  ].join("|");
}

export function extractJson(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const candidate = fenced ? fenced[1] : text;
  const trimmed = candidate.trim();
  const attempts = [trimmed];
  for (const opener of ["{", "["]) {
    const start = trimmed.indexOf(opener);
    if (start >= 0) {
      const closer = opener === "{" ? "}" : "]";
      const end = trimmed.lastIndexOf(closer);
      if (end > start) attempts.push(trimmed.slice(start, end + 1));
    }
  }
  for (const a of attempts) {
    try {
      return JSON.parse(a);
    } catch {
      // try next candidate
    }
  }
  return null;
}

export function parseScanResponse(text) {
  const parsed = extractJson(text);
  if (parsed === null) throw new Error("The AI response was not valid JSON.");
  const root = parsed;
  const eventsRaw = Array.isArray(root.events) ? root.events : Array.isArray(root) ? parsed : null;
  if (!eventsRaw) throw new Error("The AI response did not contain an events list.");

  const seen = new Set();
  const events = [];
  for (let i = 0; i < eventsRaw.length && events.length < 100; i++) {
    const evt = normalizeEvent(eventsRaw[i], i);
    if (!evt) continue;
    const key = duplicateKey(evt);
    if (seen.has(key)) continue;
    seen.add(key);
    events.push(evt);
  }

  return {
    events,
    language: root.language === "ms" ? "ms" : "en",
    documentTypeHint: typeof root.documentType === "string" ? root.documentType : undefined,
    notes: Array.isArray(root.notes)
      ? root.notes.filter((n) => typeof n === "string").slice(0, 6)
      : [],
  };
}

export function effectiveDate(e, todayIso = new Date().toISOString().slice(0, 10)) {
  if (e.date) return e.date;
  if (e.recurrence?.byDay?.length) return firstMatchingWeekday(todayIso, e.recurrence.byDay);
  return null;
}

export function effectiveUntil(e, todayIso = new Date().toISOString().slice(0, 10)) {
  if (e.recurrence?.until) return e.recurrence.until;
  const anchor = effectiveDate(e, todayIso);
  if (anchor && e.recurrence) return defaultSemesterEnd(anchor);
  return null;
}

export function eventOccurrences(e, todayIso = new Date().toISOString().slice(0, 10)) {
  const anchor = effectiveDate(e, todayIso);
  if (!anchor || !e.startTime) {
    return anchor ? [{ date: anchor, startTime: "00:00", endTime: "23:59" }] : [];
  }
  const endTime = e.endTime ?? e.startTime;
  const until = effectiveUntil(e, todayIso);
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

export function detectConflicts(events, todayIso = new Date().toISOString().slice(0, 10)) {
  const active = events.filter((e) => e.selected && effectiveDate(e, todayIso) && !e.deadline);
  const occ = [];
  for (const e of active) {
    for (const o of eventOccurrences(e, todayIso)) {
      const start = timeToMinutes(o.startTime);
      const end = Math.max(timeToMinutes(o.endTime), start);
      occ.push({ id: e.id, date: o.date, start, end, time: `${o.startTime}–${o.endTime}` });
    }
  }
  occ.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.start - y.start));
  const out = [];
  for (let i = 0; i < occ.length; i++) {
    for (let j = i + 1; j < occ.length && occ[j].date === occ[i].date; j++) {
      if (occ[i].id === occ[j].id) continue;
      if (occ[i].start < occ[j].end && occ[j].start < occ[i].end) {
        out.push({ aId: occ[i].id, bId: occ[j].id, date: occ[i].date, aTime: occ[i].time, bTime: occ[j].time });
      }
    }
    if (out.length >= 50) break;
  }
  return out;
}

export function detectDuplicates(events) {
  const seen = new Map();
  const dupIds = new Set();
  for (const e of events) {
    const titleKey = e.title.trim().toLowerCase();
    const key = e.recurrence && !e.date
      ? `${titleKey}|w${(e.recurrence.byDay ?? []).join(",")}|${e.startTime ?? ""}|${e.endTime ?? ""}`
      : `${titleKey}|${e.date ?? e.deadline ?? ""}|${e.startTime ?? ""}`;
    if (seen.has(key)) dupIds.add(e.id);
    else seen.set(key, e.id);
  }
  return dupIds;
}

export function missingInfo(e) {
  const missing = [];
  const anchored = Boolean(e.date) || Boolean(e.deadline) || Boolean(e.recurrence?.byDay?.length);
  if (!anchored) missing.push("date");
  if (anchored && !e.deadline && !e.startTime) missing.push("startTime");
  return missing;
}

export function isSyncable(e) {
  return (
    Boolean(e.selected) &&
    (Boolean(e.date) || Boolean(e.deadline) || Boolean(e.recurrence?.byDay?.length))
  );
}

export function googleDuplicateKey(e) {
  const title = (e.summary ?? "").trim().toLowerCase();
  if (e.start?.dateTime) {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(e.start.dateTime);
    if (m) return `${title}|${m[1]}|${m[2]}`;
  }
  if (e.start?.date) return `${title}|${e.start.date}|allday`;
  return `${title}|`;
}

export function localDuplicateKey(e, todayIso) {
  const title = e.title.trim().toLowerCase();
  const anchor = effectiveDate(e, todayIso);
  if (anchor && e.startTime) return `${title}|${anchor}|${e.startTime}`;
  if (anchor) return `${title}|${anchor}|allday`;
  if (e.deadline) {
    const [d, t] = e.deadline.split("T");
    return `${title}|${d}|${t ?? "23:59"}`;
  }
  return `${title}|`;
}

function icsEscape(s) {
  return String(s)
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

function icsStamp(date, time) {
  return `${date.replace(/-/g, "")}T${time.replace(":", "")}00`;
}

function foldIcsLine(line) {
  if (line.length <= 75) return [line];
  const out = [line.slice(0, 75)];
  let rest = line.slice(75);
  while (rest.length > 0) {
    out.push(` ${rest.slice(0, 74)}`);
    rest = rest.slice(74);
  }
  return out;
}

export function buildIcs(events, timezone = "Asia/Kuala_Lumpur") {
  const todayIso = new Date().toISOString().slice(0, 10);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Scan2Cal for Anna//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape("Scan2Cal Events")}`,
    `X-WR-TIMEZONE:${timezone}`,
  ];
  for (const e of events) {
    if (e.deadline && !e.date) {
      const [d, t] = e.deadline.split("T");
      const start = t || "23:59";
      const end = endAfterDuration(d, start, 60);
      lines.push(
        "BEGIN:VEVENT",
        `UID:${e.id}@scan2cal`,
        `DTSTAMP:${icsStamp(todayIso, "12:00")}`,
        `DTSTART;TZID=${timezone}:${icsStamp(d, start)}`,
        `DTEND;TZID=${timezone}:${icsStamp(end.date, end.time)}`,
        `SUMMARY:${icsEscape(e.title)}`
      );
      if (e.location) lines.push(`LOCATION:${icsEscape(e.location)}`);
      const desc = eventDescription(e);
      if (desc.length) lines.push(`DESCRIPTION:${icsEscape(desc.join("\n"))}`);
      for (const r of e.reminders ?? []) {
        lines.push("BEGIN:VALARM", `TRIGGER:-PT${r.minutes}M`, "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(e.title)}`, "END:VALARM");
      }
      lines.push("END:VEVENT");
      continue;
    }

    const anchor = effectiveDate(e, todayIso);
    if (!anchor) continue;
    const allDay = !e.startTime;
    const occs = e.recurrence
      ? eventOccurrences(e, todayIso)
      : [{ date: anchor, startTime: e.startTime ?? "00:00", endTime: e.endTime ?? e.startTime ?? "00:00" }];

    lines.push("BEGIN:VEVENT", `UID:${e.id}@scan2cal`, `DTSTAMP:${icsStamp(todayIso, "12:00")}`);
    if (allDay) {
      const next = addDays(occs[0].date, 1);
      lines.push(`DTSTART;VALUE=DATE:${occs[0].date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${next.replace(/-/g, "")}`);
    } else {
      const start = occs[0];
      const endTime = e.endTime ? endOnOrAfter(start.date, start.startTime, e.endTime) : endAfterDuration(start.date, start.startTime, 60);
      lines.push(
        `DTSTART;TZID=${timezone}:${icsStamp(start.date, start.startTime)}`,
        `DTEND;TZID=${timezone}:${icsStamp(endTime.date, endTime.time)}`
      );
    }

    const until = effectiveUntil(e, todayIso);
    if (e.recurrence && until && occs.length > 1) {
      const parts = [`FREQ=${e.recurrence.freq.toUpperCase()}`, `UNTIL=${until.replace(/-/g, "")}T235959Z`];
      if (e.recurrence.freq === "weekly" && e.recurrence.byDay?.length) {
        parts.push(`BYDAY=${e.recurrence.byDay.map((d) => WEEKDAY_MAP[d]).join(",")}`);
      }
      lines.push(`RRULE:${parts.join(";")}`);
      if (e.recurrence.excludedDates?.length) {
        lines.push(`EXDATE:${e.recurrence.excludedDates.map((d) => `${d.replace(/-/g, "")}T000000Z`).join(",")}`);
      }
    }

    lines.push(`SUMMARY:${icsEscape(e.title)}`);
    if (e.location) lines.push(`LOCATION:${icsEscape(e.location)}`);
    const desc = eventDescription(e);
    if (desc.length) lines.push(`DESCRIPTION:${icsEscape(desc.join("\n"))}`);
    for (const r of e.reminders ?? []) {
      lines.push("BEGIN:VALARM", `TRIGGER:-PT${r.minutes}M`, "ACTION:DISPLAY", `DESCRIPTION:${icsEscape(e.title)}`, "END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.flatMap(foldIcsLine).join("\r\n") + "\r\n";
}
