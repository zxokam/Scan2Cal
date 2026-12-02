"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { UserSettings, ThemeMode, GoogleAccount } from "@/types";
import { DEFAULT_TIMEZONE } from "@/config";

// ─── Settings ────────────────────────────────────────────────────────────────

const SETTINGS_KEY = "s2c_settings";

const DEFAULT_SETTINGS: UserSettings = {
  timezone: DEFAULT_TIMEZONE,
  language: "en",
  theme: "system",
  defaultCalendarId: null,
  defaultReminders: [30],
};

interface SettingsContextValue {
  settings: UserSettings;
  update: (patch: Partial<UserSettings>) => void;
  reset: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used within SettingsProvider");
  return ctx;
}

function applyTheme(theme: ThemeMode) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const dark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  root.classList.toggle("dark", dark);
  root.classList.toggle("light", !dark);
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<UserSettings>;
        setSettings({ ...DEFAULT_SETTINGS, ...parsed });
      }
    } catch { /* corrupted storage — keep defaults */ }
  }, []);

  useEffect(() => {
    applyTheme(settings.theme);
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch { /* storage full/blocked — non-fatal */ }
  }, [settings]);

  useEffect(() => {
    if (settings.theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [settings.theme]);

  const update = useCallback((patch: Partial<UserSettings>) => {
    setSettings((s) => ({ ...s, ...patch }));
  }, []);

  const reset = useCallback(() => setSettings(DEFAULT_SETTINGS), []);

  const value = useMemo(() => ({ settings, update, reset }), [settings, update, reset]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

// ─── Toasts ──────────────────────────────────────────────────────────────────

export interface Toast {
  id: string;
  title: string;
  description?: string;
  variant: "success" | "error" | "info" | "warning";
}

interface ToastContextValue {
  toasts: Toast[];
  push: (t: Omit<Toast, "id">) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((t) => t.filter((x) => x.id !== id));
  }, []);

  const push = useCallback(
    (t: Omit<Toast, "id">) => {
      const id = Math.random().toString(36).slice(2);
      setToasts((prev) => [...prev.slice(-3), { ...t, id }]);
      setTimeout(() => dismiss(id), t.variant === "error" ? 7000 : 4500);
    },
    [dismiss]
  );

  const value = useMemo(() => ({ toasts, push, dismiss }), [toasts, push, dismiss]);
  return <ToastContext.Provider value={value}>{children}</ToastContext.Provider>;
}

// ─── Google session ─────────────────────────────────────────────────────────

interface GoogleSessionValue {
  account: GoogleAccount | null;
  loading: boolean;
  refresh: () => Promise<void>;
  disconnect: () => Promise<void>;
  connectUrl: (returnTo?: string) => string;
}

const GoogleSessionContext = createContext<GoogleSessionValue | null>(null);

export function useGoogleSession(): GoogleSessionValue {
  const ctx = useContext(GoogleSessionContext);
  if (!ctx) throw new Error("useGoogleSession must be used within GoogleSessionProvider");
  return ctx;
}

export function GoogleSessionProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<GoogleAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const { push } = useToast();

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/session", { cache: "no-store" });
      const data = (await res.json()) as { connected: boolean; account?: GoogleAccount };
      setAccount(data.connected ? data.account ?? null : null);
    } catch {
      setAccount(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const disconnect = useCallback(async () => {
    try {
      await fetch("/api/auth/session", { method: "DELETE" });
      setAccount(null);
      push({ title: "Disconnected", description: "Your Google account has been disconnected.", variant: "info" });
    } catch {
      push({ title: "Could not disconnect", description: "Please try again.", variant: "error" });
    }
  }, [push]);

  const connectUrl = useCallback((returnTo = "/") => {
    return `/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`;
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo(
    () => ({ account, loading, refresh, disconnect, connectUrl }),
    [account, loading, refresh, disconnect, connectUrl]
  );
  return (
    <GoogleSessionContext.Provider value={value}>{children}</GoogleSessionContext.Provider>
  );
}
