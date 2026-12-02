"use client";

import { AlertTriangle, Copy, MapPin, Pencil, User } from "lucide-react";
import type { CalendarEvent } from "@/types";
import { EVENT_COLORS, CATEGORY_LABELS } from "@/types";
import { formatDateTimeHuman, MS_WEEKDAYS } from "@/utils/datetime";
import { effectiveDate } from "@/utils/conflicts";
import { cn } from "@/utils/misc";

interface EventCardProps {
  event: CalendarEvent;
  duplicate?: boolean;
  conflict?: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onAddSimilar?: () => void;
}

export function EventCard({ event: e, duplicate, conflict, onToggle, onEdit, onAddSimilar }: EventCardProps) {
  const missing: string[] = [];
  const anchor = effectiveDate(e);
  if (!anchor && !e.deadline) missing.push("date");
  if (anchor && !e.startTime && !e.deadline) missing.push("time");

  // date / recurrenceUntil / recurrenceStart are auto-resolved for weekly
  // timetable sessions (anchored to next matching day, 14-week default)
  const uncertain = e.uncertainFields.filter(
    (f) => !["ai", "date", "recurrenceUntil", "recurrenceStart"].includes(f)
  );

  return (
    <li className={cn("card p-4 transition-opacity", !e.selected && "opacity-55")}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={e.selected}
          onChange={onToggle}
          aria-label={`Include ${e.title} in sync`}
          className="mt-1 w-4 h-4 accent-[var(--accent)] rounded"
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: EVENT_COLORS[e.colorId ?? "blueberry"]?.hex ?? "var(--accent)" }}
              aria-hidden
            />
            <p className="text-sm font-medium truncate">{e.title}</p>
            <span className="chip bg-surface-100 text-surface-400 border border-surface-200">
              {CATEGORY_LABELS[e.category]}
            </span>
          </div>

          <p className="text-sm text-surface-400 mt-1.5">
            {e.deadline && !anchor
              ? `Due ${e.deadline.replace("T", " at ")}`
              : anchor
                ? formatDateTimeHuman(anchor, e.startTime, e.endTime)
                : "No date detected"}
            {e.recurrence?.byDay?.length ? (
              <span className="text-accent">
                {" "}· every {e.recurrence.byDay.map((d) => MS_WEEKDAYS[d]).join(", ")}
              </span>
            ) : null}
            {e.recurrence?.until && anchor && e.recurrence.until >= anchor ? (
              <span className="text-accent">
                {" "}· repeats {e.recurrence.freq} until {e.recurrence.until}
              </span>
            ) : null}
            {e.recurrence?.until && anchor && e.recurrence.until < anchor && (
              <span className="text-warn">
                {" "}· repeat rule expired — syncs as a single event
              </span>
            )}
          </p>

          {(e.location || e.organizer || e.subject) && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-xs text-surface-400">
              {e.subject && (
                <span>
                  {e.subject}
                  {e.subjectCode ? ` (${e.subjectCode})` : ""}
                </span>
              )}
              {e.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3" aria-hidden />
                  {e.location}
                </span>
              )}
              {e.organizer && (
                <span className="inline-flex items-center gap-1">
                  <User className="w-3 h-3" aria-hidden />
                  {e.organizer}
                </span>
              )}
            </div>
          )}

          {missing.length > 0 && (
            <p className="text-xs text-warn mt-2 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden />
              Missing {missing.join(" and ")} — tap edit to fill in.
            </p>
          )}
          {uncertain.length > 0 && (
            <p className="text-xs text-warn mt-1.5 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden />
              AI is unsure about: {uncertain.join(", ")} — please verify.
            </p>
          )}
          {duplicate && (
            <p className="text-xs text-warn mt-1.5 flex items-center gap-1.5">
              <Copy className="w-3.5 h-3.5" aria-hidden />
              Possible duplicate of another detected event.
            </p>
          )}
          {conflict && (
            <p className="text-xs text-danger mt-1.5 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" aria-hidden />
              Overlaps with another selected event.
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1">
          <button
            onClick={onEdit}
            className="p-2 rounded-lg hover:bg-surface-100 text-surface-400"
            aria-label={`Edit ${e.title}`}
          >
            <Pencil className="w-4 h-4" />
          </button>
          {onAddSimilar && (
            <button
              onClick={onAddSimilar}
              className="p-2 rounded-lg hover:bg-surface-100 text-surface-400"
              aria-label={`Add another event like ${e.title}`}
              title="Add similar event"
            >
              <CopyPlusIcon />
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

function CopyPlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      <path d="M15.5 12.5v7M12 16h7" />
    </svg>
  );
}
