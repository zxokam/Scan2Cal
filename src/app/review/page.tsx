"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/navigation/AppShell";
import { EventCard } from "@/components/calendar/EventCard";
import { EventEditModal } from "@/components/calendar/EventEditModal";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast, useSettings, useGoogleSession } from "@/hooks/providers";
import { useScanWorkflow } from "@/hooks/useScanWorkflow";
import { useSingleFlight } from "@/hooks/useSingleFlight";
import { detectConflicts, detectDuplicates, isSyncable } from "@/utils/conflicts";
import { summarizeSyncResults } from "@/utils/syncSummary";
import { buildIcs } from "@/utils/ics";
import { uid } from "@/utils/misc";
import type { CalendarEvent, CalendarListEntry, SyncResultItem } from "@/types";

const CalendarPreview = dynamic(
  () => import("@/components/calendar/CalendarPreview").then((m) => m.CalendarPreview),
  {
    ssr: false,
    loading: () => <Skeleton className="h-72" />,
  }
);

export default function ReviewPage() {
  const { events, updateEvents, clearAll, hydrated } = useScanWorkflow();
  const { settings } = useSettings();
  const { account, connectUrl } = useGoogleSession();
  const { push } = useToast();

  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [calendars, setCalendars] = useState<CalendarListEntry[] | null>(null);
  const [calendarId, setCalendarId] = useState<string>(settings.defaultCalendarId ?? "");
  // One field drives every sync-related UI affordance (button label, spinner,
  // modal). Loading is async-local: a run still in flight can't be "done".
  const [syncPhase, setSyncPhase] = useState<"idle" | "loading">("idle");
  const [syncResults, setSyncResults] = useState<SyncResultItem[] | null>(null);
  const [syncWarnings, setSyncWarnings] = useState<string[]>([]);
  const syncing = syncPhase === "loading";

  const selected = events.filter((e) => e.selected);
  const syncableCount = selected.filter(isSyncable).length;

  const conflicts = useMemo(() => detectConflicts(events), [events]);
  const conflictIds = useMemo(() => {
    const s = new Set<string>();
    for (const c of conflicts) { s.add(c.aId); s.add(c.bId); }
    return s;
  }, [conflicts]);
  const duplicateIds = useMemo(() => detectDuplicates(events), [events]);

  // Load calendars once connected
  useEffect(() => {
    if (!account || calendars) return;
    void (async () => {
      try {
        const res = await fetch("/api/calendar/list", { cache: "no-store" });
        if (res.status === 401) {
          // Session dead: stop the skeleton, surface the reconnect path
          setCalendars([]);
          push({ title: "Session expired", description: "Please reconnect your Google account in Settings.", variant: "warning" });
          return;
        }
        const data = (await res.json()) as { calendars?: CalendarListEntry[]; error?: string };
        if (data.calendars) {
          setCalendars(data.calendars);
          const preferred = data.calendars.find((c) => c.id === settings.defaultCalendarId);
          const primary = data.calendars.find((c) => c.primary);
          setCalendarId((preferred ?? primary ?? data.calendars[0])?.id ?? "");
        } else if (data.error) {
          setCalendars([]);
          push({ title: "Could not load calendars", description: data.error, variant: "error" });
        }
      } catch {
        setCalendars([]);
        push({ title: "Network error", description: "Could not load your calendars. Check your connection.", variant: "error" });
      }
    })();
  }, [account, calendars, settings.defaultCalendarId, push]);

  const updateEvent = (next: CalendarEvent) => {
    updateEvents((prev) => prev.map((e) => (e.id === next.id ? next : e)));
  };

  const deleteEvent = (id: string) => {
    updateEvents((prev) => prev.filter((e) => e.id !== id));
    push({ title: "Event removed", variant: "info" });
  };

  const addBlankEvent = () => {
    const blank: CalendarEvent = {
      id: uid("manual-"),
      title: "New event",
      date: new Date().toISOString().slice(0, 10),
      startTime: "09:00",
      endTime: "10:00",
      category: "other",
      reminders: settings.defaultReminders.map((m) => ({ minutes: m, method: "notification" })),
      recurrence: null,
      uncertainFields: [],
      selected: true,
    };
    updateEvents((prev) => [...prev, blank]);
    setEditing(blank);
  };

  const doSync = async () => {
    if (!account) {
      window.location.href = connectUrl("/review");
      return;
    }
    if (!calendarId) {
      push({ title: "Pick a calendar", description: "Select which calendar to add events to.", variant: "warning" });
      return;
    }
    const toSync = selected;
    if (toSync.filter(isSyncable).length === 0) {
      push({ title: "Nothing to sync", description: "Selected events need dates before syncing.", variant: "warning" });
      return;
    }
    setSyncPhase("loading");
    try {
      const res = await fetch("/api/calendar/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          events: toSync,
          calendarId,
          timezone: settings.timezone,
          checkDuplicates: true,
          checkConflicts: true,
        }),
      });
      const data = (await res.json()) as {
        results?: SyncResultItem[];
        conflictWarnings?: string[];
        dupWarnings?: string[];
        error?: string;
      };
      if (res.status === 401) {
        push({ title: "Session expired", description: data.error ?? "Please reconnect.", variant: "error" });
        window.location.href = connectUrl("/review");
        return;
      }
      if (!res.ok || !data.results) {
        throw new Error(data.error ?? `Sync failed (${res.status}).`);
      }
      setSyncResults(data.results);
      setSyncWarnings([...(data.conflictWarnings ?? []), ...(data.dupWarnings ?? [])]);
      // Deselect events that are now in Google — a retry syncs only what
      // failed, so successes can never be duplicated.
      const settled = new Set(
        data.results
          .filter((r) => r.status === "success" || r.status === "duplicate")
          .map((r) => r.eventId)
      );
      if (settled.size > 0) {
        updateEvents((prev) => prev.map((e) => (settled.has(e.id) ? { ...e, selected: false } : e)));
      }
      const { ok, failed } = summarizeSyncResults(data.results);
      if (ok > 0 && failed === 0) {
        push({ title: `${ok} event${ok > 1 ? "s" : ""} added`, description: "Open Google Calendar to see them.", variant: "success" });
      } else if (ok > 0) {
        push({ title: `Partial sync: ${ok} added, ${failed} failed`, description: "Failed events stay selected for retry.", variant: "warning" });
      }
    } catch (err) {
      push({ title: "Sync failed", description: (err as Error).message, variant: "error" });
    } finally {
      setSyncPhase("idle");
    }
  };

  // Single-flight: double-taps and re-entrant calls never fire a second POST.
  const { guarded: runSync } = useSingleFlight(doSync);

  const summary = useMemo(() => summarizeSyncResults(syncResults), [syncResults]);
  // Events still selected after a sync = failures + untouched: exactly what
  // "Export remaining" and a retry should act on.
  const remaining = selected;
  const anyFailed = syncResults !== null && summary.failed > 0;

  const exportIcs = (eventsToExport?: CalendarEvent[]) => {
    const list = eventsToExport ?? selected;
    if (list.length === 0) {
      push({ title: "Nothing to export", description: "Select at least one event.", variant: "warning" });
      return;
    }
    const ics = buildIcs(list, settings.timezone);
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "scan2cal-events.ics";
    a.click();
    URL.revokeObjectURL(url);
    push({ title: "ICS file exported", description: "Import it into any calendar app.", variant: "success" });
  };

  const openGoogleCalendar = () => {
    window.open("https://calendar.google.com/calendar/u/0/r", "_blank", "noopener,noreferrer");
  };

  // Calendar label for sync result rows; falls back to the id when the list
  // hasn't loaded (e.g. session dropped mid-sync).
  const calendarLabel = (id: string, list: CalendarListEntry[] | null) =>
    list?.find((c) => c.id === id)?.summary ?? (id || "your calendar");

  const allSelected = selected.length > 0 && selected.length === events.length;
  const needingAttention = events.filter(
    (e) => !isSyncable(e) || duplicateIds.has(e.id) || conflictIds.has(e.id)
  ).length;
  const selectionSummary = [
    `${events.length} event${events.length === 1 ? "" : "s"}`,
    needingAttention > 0 ? `${needingAttention} need${needingAttention === 1 ? "s" : ""} attention` : "all ready",
  ].filter(Boolean).join(" · ");

  return (
    <AppShell>
      <div className="page-wrap space-y-6 sm:space-y-8">
        <header className="space-y-2">
          <h1 className="page-title">{showPreview && events.length > 0 ? "Calendar preview" : "Review events"}</h1>
          <p className="max-w-xl text-base text-surface-400">
            Check the details and choose what goes into your calendar.
          </p>
        </header>

        {!hydrated ? (
          <section className="card space-y-4 p-5 sm:p-6" role="status" aria-label="Loading the current scan">
            <h2 className="text-xl font-semibold tracking-tight">Review events</h2>
            <p className="text-sm text-surface-400">Loading the current scan.</p>
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </section>
        ) : events.length === 0 ? (
          <section className="card space-y-3 p-5 sm:p-6">
            <h2 className="text-xl font-semibold tracking-tight">No events to review</h2>
            <p className="text-sm text-surface-400">Scan a document to start building your calendar.</p>
            <Link href="/scan" className="btn-primary">Scan a document</Link>
          </section>
        ) : (
          <>
          {syncResults !== null && (
            <section className="card space-y-4 p-5 sm:p-6" aria-label="Sync results">
              {anyFailed ? (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="chip bg-warn/10 text-warn">Partial sync</span>
                  </div>
                  <div>
                    <h2 className="text-xl font-semibold tracking-tight">
                      {summary.ok} event{summary.ok === 1 ? "" : "s"} added · {summary.failed} failed
                    </h2>
                    <p className="mt-1 text-sm text-surface-400">
                      You can retry the failed event{summary.failed === 1 ? "" : "s"} or export what remains.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="chip bg-success/10 text-success">Sync complete</span>
                  </div>
                  <div>
                    <h2 className="text-xl font-semibold tracking-tight">
                      {summary.ok + summary.duplicates} event{summary.ok + summary.duplicates === 1 ? "" : "s"} added
                    </h2>
                    <p className="mt-1 text-sm text-surface-400">Your calendar is up to date.</p>
                  </div>
                </>
              )}

              <ul className="divide-y divide-surface-200 border-t border-surface-200">
                {(syncResults ?? []).map((r) => (
                  <li key={r.eventId} className="flex flex-wrap items-center gap-3 py-3 first:pt-4">
                    {r.status === "success" && <span className="chip bg-success/10 text-success">Added</span>}
                    {r.status === "error" && <span className="chip bg-danger/10 text-danger">Sync failed</span>}
                    {r.status === "duplicate" && <span className="chip bg-surface-100 text-surface-400">Duplicate</span>}
                    {r.status === "conflict" && <span className="chip bg-warn/10 text-warn">Overlap</span>}
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-semibold">{r.title}</p>
                      <p className="text-xs text-surface-400">
                        {r.status === "success"
                          ? `Added to ${calendarLabel(calendarId, calendars)}`
                          : r.status === "duplicate"
                            ? "Already in the calendar and skipped."
                            : r.status === "conflict"
                              ? "Review the affected event in your calendar."
                              : r.message}
                      </p>
                      {r.calendarLink && (
                        <a
                          href={r.calendarLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-accent underline"
                        >
                          View in Google Calendar
                        </a>
                      )}
                    </div>
                  </li>
                ))}
              </ul>

              {syncWarnings.length > 0 && (
                <ul className="space-y-1.5">
                  {syncWarnings.map((w, i) => (
                    <li key={i} className="text-xs text-warn flex gap-1.5">
                      {w}
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap gap-2">
                {anyFailed && remaining.length > 0 && (
                  <>
                    <Button onClick={() => void runSync()}>Retry failed</Button>
                    <Button variant="secondary" onClick={() => exportIcs(remaining)}>
                      Export remaining
                    </Button>
                  </>
                )}
                {!anyFailed && (
                  <>
                    <Button onClick={() => setSyncResults(null)}>Done</Button>
                    <Button variant="secondary" onClick={openGoogleCalendar}>
                      Open Google Calendar
                    </Button>
                  </>
                )}
              </div>
            </section>
          )}

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_330px]">
            <section className="card min-w-0 p-4 sm:p-6" aria-labelledby="review-events-heading">
              <h2 id="review-events-heading" className={showPreview ? "sr-only" : "text-lg font-semibold"}>
                {showPreview ? "Calendar view" : "Extracted events"}
              </h2>
              <p className="mt-1 text-sm text-surface-400" aria-live="polite">{selectionSummary}</p>

              <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Review view">
                <Button
                  variant={showPreview ? "secondary" : "ghost"}
                  size="sm"
                  aria-pressed={!showPreview}
                  className={!showPreview ? "bg-accent-soft !text-accent" : undefined}
                  onClick={() => setShowPreview(false)}
                >
                  List
                </Button>
                <Button
                  variant={showPreview ? "ghost" : "secondary"}
                  size="sm"
                  aria-pressed={showPreview}
                  className={showPreview ? "bg-accent-soft !text-accent" : undefined}
                  onClick={() => setShowPreview(true)}
                >
                  Calendar
                </Button>
              </div>

              <div className="my-4 flex flex-wrap items-center gap-2">
                <label className="btn-secondary min-h-11 cursor-pointer gap-2 px-3 text-xs focus-within:ring-2 focus-within:ring-accent">
                  <input
                    type="checkbox"
                    className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                    checked={allSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = selected.length > 0 && !allSelected;
                    }}
                    onChange={() =>
                      updateEvents((prev) => {
                        const allOn = prev.every((e) => e.selected);
                        return prev.map((e) => ({ ...e, selected: !allOn }));
                      })
                    }
                  />
                  {allSelected ? "Deselect all" : "Select all"}
                </label>
                <Button variant="ghost" size="sm" className="bg-accent-soft !text-accent" onClick={addBlankEvent}>
                  Add event
                </Button>
                <Button variant="ghost" size="sm" className="bg-danger/10 !text-danger hover:!bg-danger/15" onClick={clearAll}>
                  Clear scan
                </Button>
              </div>

              {showPreview ? (
                <CalendarPreview events={events} onEventClick={setEditing} />
              ) : (
                <ul className="divide-y divide-surface-200 border-t border-surface-200">
                  {events.map((e) => (
                    <EventCard
                      key={e.id}
                      event={e}
                      duplicate={duplicateIds.has(e.id)}
                      conflict={conflictIds.has(e.id)}
                      onToggle={() => updateEvents((prev) => prev.map((x) => (x.id === e.id ? { ...x, selected: !x.selected } : x)))}
                      onEdit={() => setEditing(e)}
                      onAddSimilar={() => {
                        const copy = { ...e, id: uid("copy-"), selected: true, uncertainFields: [] };
                        updateEvents((prev) => [...prev, copy]);
                      }}
                    />
                  ))}
                </ul>
              )}
            </section>

            <section className="card space-y-4 p-4 shadow-sm sm:p-6" aria-labelledby="calendar-destination-heading">
              <div className="space-y-1">
                <h2 id="calendar-destination-heading" className="text-lg font-semibold">Google Calendar</h2>
                <p className="break-words text-sm text-surface-400">
                  {account ? account.email : "Connect Google to save directly to your calendar."}
                </p>
              </div>

              {account && (
                <div>
                  <label className="label" htmlFor="calendar-select">Destination calendar</label>
                  {calendars === null ? (
                    <Skeleton className="h-10" />
                  ) : calendars.length > 0 ? (
                    <select
                      id="calendar-select"
                      className="input"
                      value={calendarId}
                      onChange={(e) => setCalendarId(e.target.value)}
                    >
                      {calendars.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.summary}
                          {c.primary ? " (primary)" : ""}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="text-sm text-surface-400">No writable calendars available.</p>
                  )}
                </div>
              )}

              {conflicts.length > 0 && (
                <p className="rounded-lg bg-warn/10 p-3 text-xs text-warn">
                  {conflicts.length} overlapping slot{conflicts.length > 1 ? "s" : ""} in your selection.
                  You can still sync the highlighted events.
                </p>
              )}

              <div className="flex flex-col gap-2">
                <Button
                  className="w-full"
                  onClick={() => void runSync()}
                  loading={syncing}
                  disabled={syncing}
                >
                  {syncing
                    ? "Syncing…"
                    : account
                      ? anyFailed
                        ? `Retry ${remaining.length} event${remaining.length === 1 ? "" : "s"}`
                        : `Sync ${syncableCount} event${syncableCount === 1 ? "" : "s"}`
                      : "Connect & sync"}
                </Button>
                <Button className="w-full" variant="secondary" onClick={() => exportIcs()}>
                  Export .ics
                </Button>
              </div>
              <p className="text-xs text-surface-400">Works with calendar apps that support .ics.</p>
            </section>
          </div>
          </>
        )}

        <EventEditModal
          event={editing}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            updateEvent(next);
            setEditing(null);
          }}
          onDelete={deleteEvent}
        />
      </div>
    </AppShell>
  );
}
