/**
 * Anna-native React providers replacing Scan2Cal's Next.js/cookie/localStorage providers.
 * - Settings: persisted in Anna Persistent Storage (APS via `anna.storage`), synced with Anna theme & locale.
 * - Google accounts: loaded from Anna Platform Authorization via the bundled `scan2cal-calendar` Executa.
 * - Router: lightweight client state navigation (no `next/navigation`).
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { GoogleAccount, ThemeMode, UserSettings } from "@/types";
import { DEFAULT_TIMEZONE } from "@/config";
import {
  apsGet,
  apsSet,
  connectAnnaRuntime,
  type AnnaRuntimeHandle,
} from "@anna/anna/runtime";
import {
  listGoogleAccounts,
  type AnnaGoogleAccount,
} from "@anna/anna/calendar";

// ─── Navigation (lightweight SPA router inside Anna iframe) ─────────────────

export type AppRoute = "/home" | "/scan" | "/review" | "/settings" | "/privacy";

interface RouterContextValue {
  route: AppRoute;
  autoCamera: boolean;
  navigate: (to: AppRoute, opts?: { camera?: boolean }) => void;
  consumeAutoCamera: () => void;
}

const RouterContext = createContext<RouterContextValue | null>(null);

export function useAppRouter(): RouterContextValue {
  const ctx = useContext(RouterContext);
  if (!ctx) throw new Error("useAppRouter must be used within RouterProvider");
  return ctx;
}

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<AppRoute>("/home");
  const [autoCamera, setAutoCamera] = useState(false);

  const navigate = useCallback((to: AppRoute, opts?: { camera?: boolean }) => {
    setAutoCamera(Boolean(opts?.camera));
    setRoute(to);
  }, []);

  const consumeAutoCamera = useCallback(() => setAutoCamera(false), []);

  const value = useMemo(
    () => ({ route, autoCamera, navigate, consumeAutoCamera }),
    [route, autoCamera, navigate, consumeAutoCamera]
  );
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

// ─── Settings (APS-backed + synced with Anna host theme/locale) ─────────────

export interface AnnaUserSettings extends UserSettings {
  defaultAccountId: string | null;
  preferredVisionModel: string | null;
}

const SETTINGS_KEY = "settings";

const DEFAULT_SETTINGS: AnnaUserSettings = {
  timezone: DEFAULT_TIMEZONE,
  language: "en",
  theme: "system",
  defaultCalendarId: null,
  defaultAccountId: null,
  preferredVisionModel: null,
  defaultReminders: [30],
};

interface SettingsContextValue {
  settings: AnnaUserSettings;
  annaReady: boolean;
  inAnnaHost: boolean;
  update: (patch: Partial<AnnaUserSettings>) => void;
  reset: () => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used within SettingsProvider");
  return ctx;
}

function applyTheme(theme: ThemeMode, hostTheme?: "light" | "dark") {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const resolved: "light" | "dark" =
    theme === "dark"
      ? "dark"
      : theme === "light"
        ? "light"
        : hostTheme ??
          (typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light");
  root.dataset.theme = resolved;
  root.classList.toggle("dark", resolved === "dark");
  root.classList.toggle("light", resolved === "light");
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AnnaUserSettings>(DEFAULT_SETTINGS);
  const [hostTheme, setHostTheme] = useState<"light" | "dark" | undefined>(undefined);
  const [hydrated, setHydrated] = useState(false);
  const [annaReady, setAnnaReady] = useState(false);
  const [inAnnaHost, setInAnnaHost] = useState(false);

  useEffect(() => {
    let unsubTheme: (() => void) | undefined;
    let unsubLocale: (() => void) | undefined;
    let active = true;

    void (async () => {
      const anna: AnnaRuntimeHandle | null = await connectAnnaRuntime();
      if (!active) return;

      if (anna) {
        setInAnnaHost(true);
        void anna.window.set_title({ title: "Scan2Cal" }).catch(() => {});
        if (anna.theme === "light" || anna.theme === "dark") {
          setHostTheme(anna.theme);
        }
        unsubTheme = anna.onThemeChange?.(({ theme }) => setHostTheme(theme));
        unsubLocale = anna.onLocaleChange?.(({ lang }) => {
          if (lang?.toLowerCase().startsWith("ms")) {
            setSettings((prev) => ({ ...prev, language: "ms" }));
          }
        });
      }

      const saved = await apsGet<Partial<AnnaUserSettings>>(SETTINGS_KEY);
      if (active && saved && typeof saved === "object") {
        setSettings({ ...DEFAULT_SETTINGS, ...saved });
      }
      if (active) {
        setHydrated(true);
        setAnnaReady(true);
      }
    })();

    return () => {
      active = false;
      unsubTheme?.();
      unsubLocale?.();
    };
  }, []);

  useEffect(() => {
    applyTheme(settings.theme, hostTheme);
    if (!hydrated) return;
    void apsSet(SETTINGS_KEY, settings).catch(() => {});
  }, [settings, hostTheme, hydrated]);

  useEffect(() => {
    if (settings.theme !== "system" || hostTheme) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [settings.theme, hostTheme]);

  const update = useCallback((patch: Partial<AnnaUserSettings>) => {
    setSettings((s) => ({ ...s, ...patch }));
  }, []);

  const reset = useCallback(() => setSettings(DEFAULT_SETTINGS), []);

  const value = useMemo(
    () => ({ settings, annaReady, inAnnaHost, update, reset }),
    [settings, annaReady, inAnnaHost, update, reset]
  );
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

// ─── Google session (centralized Anna Platform Authorization) ────────────────

interface GoogleSessionValue {
  accounts: AnnaGoogleAccount[];
  selectedAccountId: string | null;
  selectAccount: (accountId: string) => void;
  account: GoogleAccount | null;
  loading: boolean;
  note: string | null;
  refresh: () => Promise<void>;
}

const GoogleSessionContext = createContext<GoogleSessionValue | null>(null);

export function useGoogleSession(): GoogleSessionValue {
  const ctx = useContext(GoogleSessionContext);
  if (!ctx) throw new Error("useGoogleSession must be used within GoogleSessionProvider");
  return ctx;
}

export function GoogleSessionProvider({ children }: { children: React.ReactNode }) {
  const { settings, update, annaReady } = useSettings();
  const [accounts, setAccounts] = useState<AnnaGoogleAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listGoogleAccounts();
      const list = Array.isArray(res.accounts) ? res.accounts : [];
      setAccounts(list);
      setNote(res.note ?? null);
      if (list.length > 0) {
        const preferred = list.find((a) => a.account_id === settings.defaultAccountId);
        const def = list.find((a) => a.is_default);
        const picked = preferred ?? def ?? list[0];
        setSelectedAccountId(picked.account_id);
      } else {
        setSelectedAccountId(null);
      }
    } catch (err) {
      setAccounts([]);
      setSelectedAccountId(null);
      setNote(err instanceof Error ? err.message : "Could not check Anna Google authorizations.");
    } finally {
      setLoading(false);
    }
  }, [settings.defaultAccountId]);

  useEffect(() => {
    if (!annaReady) return;
    void refresh();
  }, [annaReady, refresh]);

  const selectAccount = useCallback(
    (accountId: string) => {
      setSelectedAccountId(accountId);
      update({ defaultAccountId: accountId, defaultCalendarId: null });
    },
    [update]
  );

  const activeRaw = accounts.find((a) => a.account_id === selectedAccountId) ?? accounts[0] ?? null;
  const account: GoogleAccount | null = activeRaw
    ? { email: activeRaw.email || activeRaw.label || activeRaw.account_id, name: activeRaw.label }
    : null;

  const value = useMemo(
    () => ({ accounts, selectedAccountId, selectAccount, account, loading, note, refresh }),
    [accounts, selectedAccountId, selectAccount, account, loading, note, refresh]
  );
  return <GoogleSessionContext.Provider value={value}>{children}</GoogleSessionContext.Provider>;
}
