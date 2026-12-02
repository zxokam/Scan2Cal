"use client";

import { useCallback, useEffect, useState } from "react";
import type { CalendarEvent, ScanDocument, ScanResult } from "@/types";

/**
 * Scan workflow state, persisted in sessionStorage so reviewed events survive
 * the OAuth redirect (Google → callback → back to /review) without any
 * database. Documents themselves are NOT persisted — only extracted events.
 */
const EVENTS_KEY = "s2c_events";
const DOCS_KEY = "s2c_scan_docs";

function read<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // sessionStorage full (large dataUrl) — fail soft, events matter most
  }
}

export function useScanWorkflow() {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [docs, setDocs] = useState<ScanDocument[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setEvents(read<CalendarEvent[]>(EVENTS_KEY) ?? []);
    setDocs(read<ScanDocument[]>(DOCS_KEY) ?? []);
    setHydrated(true);
  }, []);

  const persist = useCallback((next: CalendarEvent[]) => {
    write(EVENTS_KEY, next);
    // keep in state too
  }, []);

  const setScanResult = useCallback(
    (result: ScanResult) => {
      const withDefaults = result.events.map((e) => ({
        ...e,
        selected: true,
      }));
      setEvents(withDefaults);
      persist(withDefaults);
      // documents are not persisted after scan completes
      setDocs([]);
      try {
        sessionStorage.removeItem(DOCS_KEY);
      } catch { /* ignore */ }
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
    try {
      sessionStorage.removeItem(EVENTS_KEY);
      sessionStorage.removeItem(DOCS_KEY);
    } catch { /* ignore */ }
  }, []);

  return { events, docs, setDocs, setScanResult, updateEvents, clearAll, hydrated };
}
