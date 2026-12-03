"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import {
  EVENT_COLORS,
  CATEGORY_LABELS,
  REMINDER_CHOICES,
  MAX_REMINDERS_PER_EVENT,
  type CalendarEvent,
  type EventCategory,
  type RecurrenceFreq,
  type WeekdayNum,
} from "@/types";
import { isValidDateStr, isValidTimeStr } from "@/utils/datetime";
import { missingInfo } from "@/utils/conflicts";
import { cn } from "@/utils/misc";

const WEEKDAYS: { n: WeekdayNum; label: string }[] = [
  { n: 1, label: "Mon" },
  { n: 2, label: "Tue" },
  { n: 3, label: "Wed" },
  { n: 4, label: "Thu" },
  { n: 5, label: "Fri" },
  { n: 6, label: "Sat" },
  { n: 0, label: "Sun" },
];

const CATEGORIES = Object.entries(CATEGORY_LABELS) as [EventCategory, string][];

interface EventEditModalProps {
  event: CalendarEvent | null;
  onClose: () => void;
  onSave: (e: CalendarEvent) => void;
  onDelete?: (id: string) => void;
}

export function EventEditModal({ event, onClose, onSave, onDelete }: EventEditModalProps) {
  const [draft, setDraft] = useState<CalendarEvent | null>(event);
  const [tab, setTab] = useState<"details" | "recurrence" | "reminders">("details");
  const [customReminder, setCustomReminder] = useState("");

  useEffect(() => {
    setDraft(event);
    setTab("details");
  }, [event]);

  if (!draft) return null;

  const set = (patch: Partial<CalendarEvent>) => setDraft({ ...draft, ...patch });
  const missing = missingInfo(draft);

  const toggleReminder = (minutes: number) => {
    const has = draft.reminders.some((r) => r.minutes === minutes);
    const next = has
      ? draft.reminders.filter((r) => r.minutes !== minutes)
      : [...draft.reminders, { minutes, method: "notification" as const }].slice(0, MAX_REMINDERS_PER_EVENT);
    set({ reminders: next });
  };

  const toggleWeekday = (n: WeekdayNum) => {
    const cur = draft.recurrence?.byDay ?? [];
    const next = cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n];
    if (!draft.recurrence) return;
    set({
      recurrence: {
        ...draft.recurrence,
        byDay: next.sort((a, b) => a - b).length ? (next.sort((a, b) => a - b) as WeekdayNum[]) : undefined,
      },
    });
  };

  const addCustomReminder = () => {
    const raw = parseInt(customReminder, 10);
    if (Number.isNaN(raw) || raw <= 0 || raw > 40320) return;
    if (draft.reminders.length >= MAX_REMINDERS_PER_EVENT) return;
    if (draft.reminders.some((r) => r.minutes === raw)) return;
    set({ reminders: [...draft.reminders, { minutes: raw, method: "notification" }] });
    setCustomReminder("");
  };

  const deadlineDate = draft.deadline?.split("T")[0] ?? "";
  const deadlineTime = draft.deadline?.split("T")[1] ?? "";

  return (
    <Modal
      open={Boolean(event)}
      onClose={onClose}
      title="Edit event"
      className="sm:max-w-xl"
      footer={
        <>
          {onDelete && (
            <Button variant="ghost" onClick={() => { onDelete(draft.id); onClose(); }} className="mr-auto bg-danger/10 !text-danger hover:!bg-danger/15">
              Delete event
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onSave(draft)} disabled={missing.length > 0 && !draft.deadline}>
            Save changes
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-surface-400">Review the extracted details before saving.</p>
      <Segmented
        ariaLabel="Edit sections"
        value={tab}
        onChange={setTab}
        className="mb-4"
        options={[
          { value: "details", label: "Details" },
          { value: "recurrence", label: "Repeat" },
          { value: "reminders", label: "Reminders" },
        ]}
      />

      {missing.length > 0 && (
        <p className="mb-4 rounded-lg bg-warn/10 px-3 py-2 text-xs text-warn">
          Missing {missing.join(" and ")}. Review the source before saving.
        </p>
      )}

      {tab === "details" && (
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="ev-title">Title</label>
            <input
              id="ev-title"
              className="input"
              value={draft.title}
              maxLength={160}
              onChange={(e) => set({ title: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="ev-subject">Subject</label>
              <input
                id="ev-subject"
                className="input"
                value={draft.subject ?? ""}
                maxLength={160}
                placeholder="e.g. Mathematics"
                onChange={(e) => set({ subject: e.target.value || undefined })}
              />
            </div>
            <div>
              <label className="label" htmlFor="ev-code">Code</label>
              <input
                id="ev-code"
                className="input"
                value={draft.subjectCode ?? ""}
                maxLength={40}
                placeholder="e.g. MTH301"
                onChange={(e) => set({ subjectCode: e.target.value || undefined })}
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label" htmlFor="ev-date">Date</label>
              <input
                id="ev-date"
                type="date"
                className="input"
                value={draft.date ?? ""}
                onChange={(e) =>
                  set({ date: isValidDateStr(e.target.value) ? e.target.value : null })
                }
              />
              <p className="mt-1 text-[11px] text-surface-400">
                Blank is fine for weekly classes — it starts from the next matching day.
              </p>
            </div>
            <div>
              <label className="label" htmlFor="ev-start">Start</label>
              <input
                id="ev-start"
                type="time"
                className="input"
                value={draft.startTime ?? ""}
                onChange={(e) =>
                  set({ startTime: isValidTimeStr(e.target.value) ? e.target.value : null })
                }
              />
            </div>
            <div>
              <label className="label" htmlFor="ev-end">End</label>
              <input
                id="ev-end"
                type="time"
                className="input"
                value={draft.endTime ?? ""}
                onChange={(e) =>
                  set({ endTime: isValidTimeStr(e.target.value) ? e.target.value : null })
                }
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="ev-location">Location</label>
            <input
              id="ev-location"
              className="input"
              value={draft.location ?? ""}
              maxLength={200}
              placeholder="e.g. Block C, Room 214"
              onChange={(e) => set({ location: e.target.value || undefined })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="ev-category">Category</label>
              <select
                id="ev-category"
                className="input"
                value={draft.category}
                onChange={(e) => set({ category: e.target.value as EventCategory })}
              >
                {CATEGORIES.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </div>
            <div>
              <span className="label">Colour</span>
              <div className="flex flex-wrap gap-1.5 pt-1" role="radiogroup" aria-label="Event colour">
                {Object.entries(EVENT_COLORS).map(([id, c]) => (
                  <button
                    key={id}
                    role="radio"
                    aria-checked={draft.colorId === id}
                    aria-label={c.label}
                    onClick={() => set({ colorId: draft.colorId === id ? undefined : id })}
                    className={cn(
                      "w-6 h-6 rounded-full border-2 transition-transform",
                      draft.colorId === id ? "scale-110 border-slate-900 dark:border-white" : "border-transparent"
                    )}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>
          </div>
          <details className="rounded-lg border border-surface-200">
            <summary className="cursor-pointer rounded-lg px-3 py-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
              Deadline, organiser and description
            </summary>
            <div className="space-y-4 border-t border-surface-200 p-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label" htmlFor="ev-deadline-date">Deadline date (optional)</label>
                  <input
                    id="ev-deadline-date"
                    type="date"
                    className="input"
                    value={deadlineDate}
                    onChange={(e) =>
                      set({
                        deadline: isValidDateStr(e.target.value)
                          ? `${e.target.value}T${deadlineTime || "23:59"}`
                          : null,
                      })
                    }
                  />
                </div>
                <div>
                  <label className="label" htmlFor="ev-deadline-time">Deadline time</label>
                  <input
                    id="ev-deadline-time"
                    type="time"
                    className="input"
                    value={deadlineTime}
                    onChange={(e) =>
                      deadlineDate
                        ? set({ deadline: `${deadlineDate}T${e.target.value || "23:59"}` })
                        : undefined
                    }
                  />
                </div>
              </div>
              <div>
                <label className="label" htmlFor="ev-organizer">Lecturer / organiser</label>
                <input
                  id="ev-organizer"
                  className="input"
                  value={draft.organizer ?? ""}
                  maxLength={160}
                  onChange={(e) => set({ organizer: e.target.value || undefined })}
                />
              </div>
              <div>
                <label className="label" htmlFor="ev-desc">Description</label>
                <textarea
                  id="ev-desc"
                  className="input min-h-[72px]"
                  value={draft.description ?? ""}
                  maxLength={1000}
                  onChange={(e) => set({ description: e.target.value || undefined })}
                />
              </div>
            </div>
          </details>
        </div>
      )}

      {tab === "recurrence" && (
        <div className="space-y-4">
          <p className="text-sm text-surface-400 flex items-center gap-2">
            Great for weekly classes — the event repeats until the semester end date you choose.
          </p>
          <div>
            <span className="label">Repeats</span>
            <Segmented<RecurrenceFreq>
              ariaLabel="Repeat frequency"
              value={draft.recurrence?.freq ?? "weekly"}
              onChange={(freq) =>
                set({
                  recurrence: draft.recurrence
                    ? { ...draft.recurrence, freq }
                    : { freq, until: draft.date ?? null, excludedDates: [] },
                })
              }
              options={[
                { value: "weekly", label: "Weekly" },
                { value: "daily", label: "Daily" },
                { value: "monthly", label: "Monthly" },
              ]}
            />
            {!draft.recurrence && (
              <Button variant="secondary" size="sm" className="mt-2" onClick={() => set({ recurrence: { freq: "weekly", until: draft.date ?? null, excludedDates: [] } })}>
                Enable recurrence
              </Button>
            )}
          </div>
          {draft.recurrence && (
            <>
              {draft.recurrence.freq === "weekly" && (
                <div>
                  <span className="label">Days of week</span>
                  <div className="flex gap-1.5 flex-wrap">
                    {WEEKDAYS.map((d) => {
                      const active = (draft.recurrence?.byDay ?? []).includes(d.n);
                      return (
                        <button
                          key={d.n}
                          onClick={() => toggleWeekday(d.n)}
                          aria-pressed={active}
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors",
                            active
                              ? "bg-accent text-on-accent border-accent"
                              : "border-surface-300 hover:bg-surface-100"
                          )}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-surface-400 mt-1">
                    Leave empty to repeat on the event's own weekday.
                  </p>
                </div>
              )}
              <div>
                <label className="label" htmlFor="ev-until">Repeats until (semester end)</label>
                <input
                  id="ev-until"
                  type="date"
                  className="input"
                  value={draft.recurrence.until ?? ""}
                  onChange={(e) =>
                    isValidDateStr(e.target.value) &&
                    draft.recurrence &&
                    set({ recurrence: { ...draft.recurrence, until: e.target.value } })
                  }
                />
                {!draft.recurrence.until && (
                  <p className="text-xs text-surface-400 mt-1 flex items-center gap-1">
                    Leave blank and it defaults to 14 weeks (a typical semester).
                  </p>
                )}
              </div>
              <div>
                <label className="label" htmlFor="ev-excluded">Excluded dates (semester break, holidays)</label>
                <input
                  id="ev-excluded"
                  type="date"
                  className="input"
                  value=""
                  onChange={(e) => {
                    if (!isValidDateStr(e.target.value) || !draft.recurrence) return;
                    if (draft.recurrence.excludedDates.includes(e.target.value)) return;
                    set({
                      recurrence: {
                        ...draft.recurrence,
                        excludedDates: [...draft.recurrence.excludedDates, e.target.value].sort(),
                      },
                    });
                  }}
                />
                {draft.recurrence.excludedDates.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5 mt-2">
                    {draft.recurrence.excludedDates.map((d) => (
                      <li key={d} className="chip bg-surface-100 border border-surface-200">
                        {d}
                        <button
                          onClick={() =>
                            draft.recurrence &&
                            set({
                              recurrence: {
                                ...draft.recurrence,
                                excludedDates: draft.recurrence.excludedDates.filter((x) => x !== d),
                              },
                            })
                          }
                          aria-label={`Remove excluded date ${d}`}
                          className="ml-1 text-surface-400 hover:text-danger"
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {tab === "reminders" && (
        <div className="space-y-4">
          <p className="text-sm text-surface-400 flex items-center gap-2">
            Uses Google Calendar's own notification system. Max {MAX_REMINDERS_PER_EVENT} per event.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {REMINDER_CHOICES.map((r) => {
              const active = draft.reminders.some((x) => x.minutes === r.minutes);
              return (
                <button
                  key={r.minutes}
                  onClick={() => toggleReminder(r.minutes)}
                  aria-pressed={active}
                  className={cn(
                    "px-3 py-2.5 rounded-xl text-sm font-medium border text-left transition-colors",
                    active
                      ? "bg-accent-soft text-accent border-accent"
                      : "border-surface-300 hover:bg-surface-100"
                  )}
                >
                  {r.label}
                </button>
              );
            })}
          </div>
          <div>
            <span className="label">Custom reminder</span>
            <div className="flex gap-2">
              <input
                className="input"
                inputMode="numeric"
                placeholder="Minutes before (e.g. 120)"
                value={customReminder}
                onChange={(e) => setCustomReminder(e.target.value.replace(/[^0-9]/g, ""))}
                onKeyDown={(e) => e.key === "Enter" && addCustomReminder()}
              />
              <Button
                variant="secondary"
                onClick={addCustomReminder}
                disabled={!customReminder || draft.reminders.length >= MAX_REMINDERS_PER_EVENT}
              >
                Add
              </Button>
            </div>
          </div>
          {draft.reminders.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {draft.reminders.map((r) => (
                <li key={r.minutes} className="chip bg-accent-soft text-accent">
                  {r.minutes < 60
                    ? `${r.minutes} min`
                    : r.minutes < 1440
                      ? `${r.minutes / 60} h`
                      : `${r.minutes / 1440} d`}{" "}
                  before
                  <button
                    onClick={() => toggleReminder(r.minutes)}
                    className="ml-1"
                    aria-label={`Remove ${r.minutes} minute reminder`}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

    </Modal>
  );
}
