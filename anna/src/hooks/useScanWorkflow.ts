/**
 * Scan workflow state persisted in Anna Persistent Storage (APS) instead of sessionStorage,
 * so scanned events and recent sync history survive window reloads and sync across devices.
 */
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { CalendarEvent, ScanDocument, ScanResult } from "@/types";
import { apsDelete, apsGet, apsSet } from "@anna/anna/runtime";

const EVENTS_KEY = "draft_events";
const HISTORY_KEY = "scan_history";

export interface ScanHistoryEntry {
  syncedAt: string;
  calendarId: string;
  accountId?: string | null;
  added: number;
  duplicates: number;
  failed: number;
  titles: string[];
}

interface ScanWorkflowValue {
  events: CalendarEvent[];
  docs: ScanDocument[];
  history: ScanHistoryEntry[];
  setDocs: (docs: ScanDocument[]) => void;
  setScanResult: (result: ScanResult) => void;
  updateEvents: (updater: (prev: CalendarEvent[]) => CalendarEvent[]) => void;
  refreshHistory: () => Promise<void>;
  clearAll: () => void;
  hydrated: boolean;
}

const ScanWorkflowContext = createContext<ScanWorkflowValue | null>(null);

export function ScanWorkflowProvider({ children }: { children: React.ReactNode }) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [docs, setDocs] = useState<ScanDocument[]>([]);
  const [history, setHistory] = useState<ScanHistoryEntry[]>([]);
  const [hydrated, setHydrated] = useState(false);

  const refreshHistory = useCallback(async () => {
    const saved = await apsGet<ScanHistoryEntry[]>(HISTORY_KEY);
    if (Array.isArray(saved)) setHistory(saved);
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [savedEvents, savedHistory] = await Promise.all([
        apsGet<CalendarEvent[]>(EVENTS_KEY),
        apsGet<ScanHistoryEntry[]>(HISTORY_KEY),
      ]);
      if (!active) return;
      if (Array.isArray(savedEvents)) setEvents(savedEvents);
      if (Array.isArray(savedHistory)) setHistory(savedHistory);
      setHydrated(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const persist = useCallback((next: CalendarEvent[]) => {
    void apsSet(EVENTS_KEY, next).catch(() => {});
  }, []);

  const setScanResult = useCallback(
    (result: ScanResult) => {
      const withDefaults = result.events.map((e) => ({ ...e, selected: true }));
      setEvents(withDefaults);
      persist(withDefaults);
      setDocs([]);
    },
    [persist]
  );

  const updateEvents = useCallback(
    (updater: (prev: CalendarEvent[]) => CalendarEvent[]) => {
      setEvents((prev) => {
        const next = updater(prev);
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const clearAll = useCallback(() => {
    setEvents([]);
    setDocs([]);
    void apsDelete(EVENTS_KEY).catch(() => {});
  }, []);

  const value = useMemo(
    () => ({ events, docs, history, setDocs, setScanResult, updateEvents, refreshHistory, clearAll, hydrated }),
    [events, docs, history, setScanResult, updateEvents, refreshHistory, clearAll, hydrated]
  );

  return createElement(ScanWorkflowContext.Provider, { value }, children);
}

export function useScanWorkflow(): ScanWorkflowValue {
  const ctx = useContext(ScanWorkflowContext);
  if (!ctx) throw new Error("useScanWorkflow must be used within ScanWorkflowProvider");
  return ctx;
}
