"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  CalendarCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Download,
  ExternalLink,
  Plus,
} from "lucide-react";
import { AppShell } from "@/components/navigation/AppShell";
import { EventCard } from "@/components/calendar/EventCard";
import { EventEditModal } from "@/components/calendar/EventEditModal";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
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
    loading: () => <div className="card p-4"><Skeleton className="h-72" /></div>,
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

  if (!hydrated) {
    return (
      <AppShell>
        <div className="max-w-2xl mx-auto px-4 pt-8 space-y-3">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      </AppShell>
    );
  }

  if (events.length === 0) {
    return (
      <AppShell>
        <div className="max-w-md mx-auto px-4 pt-16 pb-8 text-center space-y-4">
          <CalendarCheck className="w-12 h-12 mx-auto text-surface-300" aria-hidden />
          <h1 className="text-xl font-bold">No events to review</h1>
          <p className="text-sm text-surface-400">
            Scan a document first — detected events will show up here for review.
          </p>
          <Link href="/scan" className="btn-primary inline-flex">
            <Plus className="w-4 h-4" aria-hidden />
            Start a scan
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-8 pb-4 space-y-5">
      <header className="flex items-center gap-3 justify-between">
        <div>
          <h1 className="text-xl font-bold">Review events</h1>
          <p className="text-sm text-surface-400">
            {selected.length} of {events.length} selected · {conflicts.length > 0 && `${conflicts.length} conflict${conflicts.length > 1 ? "s" : ""} · `}
            {duplicateIds.size > 0 && `${duplicateIds.size} possible duplicate${duplicateIds.size > 1 ? "s" : ""} · `}
            {syncableCount} ready to sync
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={addBlankEvent} aria-label="Add event manually">
            <Plus className="w-4 h-4" aria-hidden />
            Add
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShowPreview((v) => !v)}>
            {showPreview ? "List" : "Calendar"}
          </Button>
        </div>
      </header>

      <div className="flex items-center justify-between card px-4 py-2.5">
        <label className="flex items-center gap-2 text-sm cursor-pointer">
          <input
            type="checkbox"
            className="w-4 h-4 accent-[var(--accent)]"
            checked={selected.length === events.length}
            ref={(el) => {
              if (el) el.indeterminate = selected.length > 0 && selected.length < events.length;
            }}
            onChange={() =>
              updateEvents((prev) => {
                const allOn = prev.every((e) => e.selected);
                return prev.map((e) => ({ ...e, selected: !allOn }));
              })
            }
            aria-label="Select all events"
          />
          Select all
        </label>
        <Button variant="ghost" size="sm" onClick={clearAll}>
          Clear scan
        </Button>
      </div>

      {showPreview ? (
        <CalendarPreview events={events} onEventClick={(e) => setEditing(e)} />
      ) : (
        <ul className="space-y-3">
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

      {/* Sync section */}
      <section className="card p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium">Sync to Google Calendar</p>
          {account ? (
            <span className="text-xs text-surface-400">{account.email}</span>
          ) : (
            <a href={connectUrl("/review")} className="text-xs text-accent underline">
              Connect Google first
            </a>
          )}
        </div>

        {account && (
          <div>
            <label className="label" htmlFor="calendar-select">Destination calendar</label>
            {calendars === null ? (
              <Skeleton className="h-10" />
            ) : (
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
            )}
          </div>
        )}

        {conflicts.length > 0 && (
          <div className="flex gap-2 text-xs text-warn bg-warn/10 rounded-xl p-3">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden />
            <span>
              {conflicts.length} overlapping slot{conflicts.length > 1 ? "s" : ""} in your selection.
              Check the highlighted events — you can still sync them.
            </span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2">
          <Button
            className="flex-1"
            size="lg"
            onClick={() => void runSync()}
            loading={syncing}
            disabled={syncing}
            aria-label={account ? `Sync ${syncableCount} events to Google Calendar` : "Connect Google and sync"}
          >
            <CalendarCheck className="w-5 h-5" aria-hidden />
            {account
              ? anyFailed
                ? `Retry ${remaining.length} event${remaining.length === 1 ? "" : "s"}`
                : `Sync ${syncableCount} event${syncableCount === 1 ? "" : "s"}`
              : "Connect & Sync"}
          </Button>
          <Button variant="secondary" size="lg" onClick={() => exportIcs()}>
            <Download className="w-5 h-5" aria-hidden />
            Export ICS
          </Button>
        </div>
        <p className="text-xs text-surface-400">
          Nothing is added to your calendar until you press sync. ICS files work with Google,
          Apple and Outlook calendars too.
        </p>
      </section>

      <EventEditModal
        event={editing}
        onClose={() => setEditing(null)}
        onSave={(next) => {
          updateEvent(next);
          setEditing(null);
        }}
        onDelete={deleteEvent}
      />

      {/* Sync results — stays open until the user dismisses it; a new sync
          run replaces the results in place instead of closing/reopening. */}
      <Modal
        open={syncResults !== null}
        onClose={() => setSyncResults(null)}
        title="Sync results"
        footer={
          <>
            {anyFailed && remaining.length > 0 && (
              <Button variant="secondary" onClick={() => void runSync()}>
                <CalendarCheck className="w-4 h-4" aria-hidden />
                Retry failed
              </Button>
            )}
            {remaining.length > 0 && (
              <Button variant="secondary" onClick={() => exportIcs(remaining)}>
                <Download className="w-4 h-4" aria-hidden />
                Export remaining
              </Button>
            )}
            <Button onClick={openGoogleCalendar}>
              <ExternalLink className="w-4 h-4" aria-hidden />
              Open Google Calendar
            </Button>
          </>
        }
      >
        {syncResults !== null && (
          <p className="text-sm mb-3">
            {summary.ok} added{summary.duplicates > 0 ? `, ${summary.duplicates} already in calendar` : ""}
            {summary.failed > 0 ? `, ${summary.failed} failed` : ""}.
            {summary.failed > 0 && " Failed events stay selected — retry or export them below."}
          </p>
        )}
        {syncWarnings.length > 0 && (
          <ul className="space-y-1.5 mb-4">
            {syncWarnings.map((w, i) => (
              <li key={i} className="text-xs text-warn flex gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
                {w}
              </li>
            ))}
          </ul>
        )}
        <ul className="space-y-2">
          {(syncResults ?? []).map((r) => (
            <li key={r.eventId} className="flex items-start gap-2.5 text-sm card p-3">
              {r.status === "success" && <CheckCircle2 className="w-5 h-5 text-success shrink-0" aria-hidden />}
              {r.status === "error" && <XCircle className="w-5 h-5 text-danger shrink-0" aria-hidden />}
              {(r.status === "duplicate" || r.status === "conflict") && (
                <AlertTriangle className="w-5 h-5 text-warn shrink-0" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-medium truncate">{r.title}</p>
                {r.message && <p className="text-xs text-surface-400 mt-0.5">{r.message}</p>}
                {r.calendarLink && (
                  <a
                    href={r.calendarLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-accent underline mt-0.5 inline-block"
                  >
                    View in Google Calendar
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}
