"use client";

import { useMemo } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import type { CalendarEvent } from "@/types";
import { eventOccurrences } from "@/utils/conflicts";
import { EVENT_COLORS } from "@/types";

interface CalendarPreviewProps {
  events: CalendarEvent[];
  onEventClick?: (e: CalendarEvent) => void;
}

/**
 * Month-grid preview of all reviewed events, recurrence expanded.
 * Renders client-side only (FullCalendar needs the DOM).
 */
export function CalendarPreview({ events, onEventClick }: CalendarPreviewProps) {
  const fcEvents = useMemo(() => {
    const out: {
      id: string;
      title: string;
      date: string;
      color?: string;
      extendedProps: { original: CalendarEvent };
    }[] = [];
    for (const e of events) {
      const color = e.colorId ? EVENT_COLORS[e.colorId]?.hex : undefined;
      if (e.deadline && !e.date) {
        const [d, t] = e.deadline.split("T");
        out.push({
          id: `${e.id}-d`,
          title: `Due: ${e.title}`,
          date: d + (t ? `T${t}:00` : ""),
          color: color ?? "#d97706",
          extendedProps: { original: e },
        });
        continue;
      }
      if (!e.date && !e.recurrence?.byDay?.length) continue;
      const anchor = e.date;
      if (e.recurrence) {
        const occs = eventOccurrences(e);
        for (const o of occs) {
          out.push({
            id: `${e.id}-${o.date}`,
            title: e.title,
            date: `${o.date}T${o.startTime}:00`,
            color,
            extendedProps: { original: e },
          });
        }
      } else if (anchor) {
        out.push({
          id: e.id,
          title: e.title,
          date: `${anchor}T${e.startTime ?? "00:00"}:00`,
          color,
          extendedProps: { original: e },
        });
      }
    }
    return out;
  }, [events]);

  return (
    <div className="min-w-0 [&_.fc-toolbar]:flex-wrap [&_.fc-toolbar]:gap-2 [&_.fc-scrollgrid]:overflow-hidden [&_.fc-scrollgrid]:rounded-lg">
      <FullCalendar
        plugins={[dayGridPlugin, interactionPlugin]}
        initialView="dayGridMonth"
        events={fcEvents}
        eventClick={(info) => {
          info.jsEvent.preventDefault();
          onEventClick?.((info.event.extendedProps as { original: CalendarEvent }).original);
        }}
        height="auto"
        fixedWeekCount={false}
        headerToolbar={{ start: "title", end: "prev today next" }}
        buttonIcons={false}
        buttonText={{ prev: "Previous", today: "Today", next: "Next" }}
        firstDay={1}
        eventInteractive={Boolean(onEventClick)}
        dayMaxEventRows={3}
        eventDisplay="block"
        timeZone="local"
      />
    </div>
  );
}
