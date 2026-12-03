"use client";

import { Button } from "@/components/ui/Button";
import type { CalendarEvent } from "@/types";
import { EVENT_COLORS, CATEGORY_LABELS } from "@/types";
import { formatDateTimeHuman, isValidDateStr, MS_WEEKDAYS } from "@/utils/datetime";
import { effectiveDate } from "@/utils/conflicts";

const dateMonth = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });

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

  // Weekly sessions can infer these fields from their weekday and term length.
  const uncertain = e.uncertainFields.filter(
    (f) => !["ai", "date", "recurrenceUntil", "recurrenceStart"].includes(f)
  );
  const date = anchor ?? e.deadline?.split("T")[0];
  const hasDate = date !== undefined && isValidDateStr(date);
  const expiredRepeat = e.recurrence?.until && anchor && e.recurrence.until < anchor;

  return (
    <li className="grid grid-cols-[1.5rem_2.75rem_minmax(0,1fr)] items-start gap-x-2.5 gap-y-2 py-4 first:pt-5 sm:grid-cols-[1.5rem_3.25rem_minmax(0,1fr)_auto] sm:gap-x-3">
      <label className="flex min-h-11 cursor-pointer items-center justify-center">
        <input
          type="checkbox"
          checked={e.selected}
          onChange={onToggle}
          aria-label={`Include ${e.title} in sync`}
          className="h-5 w-5 rounded accent-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />
      </label>

      <div className="rounded-lg bg-accent-soft px-1 py-2 text-center" aria-hidden>
        <p className="text-base font-semibold leading-none text-accent">{hasDate ? date.slice(8) : "–"}</p>
        <p className="mt-1 text-[11px] uppercase text-surface-400">
          {hasDate ? dateMonth.format(new Date(`${date}T00:00:00Z`)) : "No date"}
        </p>
      </div>

      <div className="min-w-0 space-y-1.5">
        <h3 className="break-words text-sm font-semibold leading-snug sm:text-base">{e.title}</h3>
        <p className="break-words text-sm leading-snug text-surface-400">
          {e.deadline && !anchor
            ? `Due ${e.deadline.replace("T", " at ")}`
            : anchor
              ? formatDateTimeHuman(anchor, e.startTime, e.endTime)
              : "No date detected"}
          {e.location && ` · ${e.location}`}
        </p>
        {(e.subject || e.subjectCode || e.organizer) && (
          <p className="break-words text-xs text-surface-400">
            {[e.subject, e.subjectCode, e.organizer].filter(Boolean).join(" · ")}
          </p>
        )}
        {e.recurrence?.byDay?.length ? (
          <p className="text-xs text-accent">Every {e.recurrence.byDay.map((d) => MS_WEEKDAYS[d]).join(", ")}</p>
        ) : null}
        {e.recurrence?.until && anchor && (
          <p className={expiredRepeat ? "text-xs text-warn" : "text-xs text-accent"}>
            {expiredRepeat
              ? "Repeat rule expired. Syncs as a single event."
              : `Repeats ${e.recurrence.freq} until ${e.recurrence.until}`}
          </p>
        )}

        <div className="flex flex-wrap gap-1.5">
          {missing.length > 0 && <span className="chip bg-warn/10 text-warn">Missing {missing.join(" and ")}</span>}
          {duplicate && <span className="chip bg-surface-100 text-surface-400">Possible duplicate</span>}
          {conflict && <span className="chip bg-warn/10 text-warn">Overlap</span>}
          {uncertain.length === 0 && !missing.length && !duplicate && !conflict && !expiredRepeat && (
            <span className="chip bg-success/10 text-success">Ready</span>
          )}
          <span className="chip border border-surface-200 text-surface-400">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: EVENT_COLORS[e.colorId ?? "blueberry"]?.hex ?? "var(--accent)" }}
              aria-hidden
            />
            {CATEGORY_LABELS[e.category]}
          </span>
        </div>
        {uncertain.length > 0 && (
          <p className="break-words text-xs text-warn">Review AI suggestions for {uncertain.join(", ")}.</p>
        )}
      </div>

      <div className="col-start-3 flex flex-wrap gap-1 sm:col-start-4 sm:row-start-1 sm:flex-col sm:items-end">
        <Button
          variant="ghost"
          size="sm"
          onClick={onEdit}
          className="bg-accent-soft !text-accent"
          aria-label={`Edit ${e.title}`}
        >
          Edit
        </Button>
        {onAddSimilar && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onAddSimilar}
            className="bg-accent-soft !text-accent"
            aria-label={`Add another event like ${e.title}`}
          >
            Add similar
          </Button>
        )}
      </div>
    </li>
  );
}
