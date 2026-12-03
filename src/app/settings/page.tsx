"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/navigation/AppShell";
import { ThemeToggle } from "@/components/ui/Controls";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { useSettings, useGoogleSession, useToast } from "@/hooks/providers";
import { REMINDER_CHOICES, type CalendarListEntry } from "@/types";
import { COMMON_TIMEZONES } from "@/config";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/utils/misc";

function SettingsContent() {
  const { settings, update } = useSettings();
  const { account, loading, refresh, disconnect, connectUrl } = useGoogleSession();
  const { push } = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [calendars, setCalendars] = useState<CalendarListEntry[] | null>(null);
  const [authErrorHandled, setAuthErrorHandled] = useState(false);

  const authError = searchParams.get("authError");

  useEffect(() => {
    if (authError && !authErrorHandled) {
      setAuthErrorHandled(true);
      push({ title: "Google sign-in failed", description: authError, variant: "error" });
      router.replace("/settings");
    }
  }, [authError, authErrorHandled, push, router]);

  useEffect(() => {
    const connected = searchParams.get("connected");
    if (connected) {
      void refresh();
      router.replace("/settings");
    }
  }, [searchParams, refresh, router]);

  useEffect(() => {
    if (!account || calendars !== null) return;
    void (async () => {
      try {
        const res = await fetch("/api/calendar/list", { cache: "no-store" });
        const data = (await res.json()) as { calendars?: CalendarListEntry[] };
        setCalendars(data.calendars ?? []);
      } catch {
        setCalendars([]);
      }
    })();
  }, [account, calendars]);

  const toggleDefaultReminder = (minutes: number) => {
    const has = settings.defaultReminders.includes(minutes);
    const next = has
      ? settings.defaultReminders.filter((m) => m !== minutes)
      : [...settings.defaultReminders, minutes].slice(0, 5).sort((a, b) => a - b);
    update({ defaultReminders: next });
  };

  return (
    <div className="page-wrap space-y-6 sm:space-y-8">
      <header className="space-y-2">
        <h1 className="page-title">Settings</h1>
        <p className="text-surface-400">Manage your calendar connection and scan preferences.</p>
      </header>

      <section className="card space-y-4 p-4 sm:p-6" aria-labelledby="google-account-title">
        <h2 id="google-account-title" className="text-lg font-semibold">Google Calendar</h2>
        {loading ? (
          <div role="status">
            <span className="sr-only">Checking calendar connection…</span>
            <Skeleton className="h-10" />
          </div>
        ) : account ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              {account.picture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={account.picture} alt="" width={40} height={40} className="w-10 h-10 rounded-full" referrerPolicy="no-referrer" />
              ) : (
                <div className="w-10 h-10 rounded-full bg-accent-soft text-accent flex items-center justify-center text-sm font-bold">
                  {account.email[0]?.toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">Connected to Google</p>
                <p className="text-xs text-surface-400 truncate">{account.email}</p>
              </div>
              <span className="chip bg-success/10 text-success sm:ml-auto">Connected</span>
            </div>
            <div>
              <label className="label" htmlFor="default-calendar">Default calendar</label>
              {calendars === null ? (
                <div role="status">
                  <span className="sr-only">Loading calendars…</span>
                  <Skeleton className="h-10" />
                </div>
              ) : calendars.length === 0 ? (
                <p className="text-xs text-surface-400">No writable calendars found.</p>
              ) : (
                <select
                  id="default-calendar"
                  className="input sm:max-w-sm"
                  value={settings.defaultCalendarId ?? ""}
                  onChange={(e) => update({ defaultCalendarId: e.target.value || null })}
                >
                  <option value="">Ask every time</option>
                  {calendars.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.summary}
                      {c.primary ? " (primary)" : ""}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={connectUrl("/settings")} className="btn-secondary">
                Switch account
              </a>
              <Button variant="ghost" className="!text-danger hover:!bg-danger/10" onClick={() => void disconnect()}>
                Disconnect
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="font-semibold">Disconnected</p>
                <p className="text-sm text-surface-400">Connect to sync reviewed events.</p>
              </div>
              <span className="chip bg-surface-100 text-surface-400">Disconnected</span>
            </div>
            <a href={connectUrl("/settings")} className="btn-primary">
              Connect Google
            </a>
          </div>
        )}
      </section>

      <section className="card space-y-4 p-4 sm:p-6" aria-labelledby="scan-defaults-title">
        <h2 id="scan-defaults-title" className="text-xl font-semibold sm:text-2xl">Scan and event defaults</h2>
        <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <label className="block font-semibold" htmlFor="tz">Time zone</label>
            <p id="timezone-description" className="text-sm text-surface-400">Used for extracted event times.</p>
          </div>
          <select
            id="tz"
            className="input w-full sm:w-auto"
            aria-describedby="timezone-description"
            value={settings.timezone}
            onChange={(e) => update({ timezone: e.target.value })}
          >
            {COMMON_TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>{tz}</option>
            ))}
          </select>
        </div>
        <div className="space-y-3 border-t border-surface-200 pt-4">
          <div className="space-y-1">
            <h3 className="font-semibold">Document language</h3>
            <p className="text-sm text-surface-400">Used when extracting dates and event details.</p>
          </div>
          <Segmented<"en" | "ms">
            ariaLabel="Document language"
            variant="filled"
            value={settings.language}
            onChange={(language) => update({ language })}
            options={[
              { value: "en", label: "English" },
              { value: "ms", label: "Bahasa Melayu" },
            ]}
          />
        </div>
        <div className="space-y-3 border-t border-surface-200 pt-4">
          <div className="space-y-1">
            <h3 id="default-reminders-title" className="font-semibold">Default reminders</h3>
            <p className="text-sm text-surface-400">Applied to scanned and manually added events.</p>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-labelledby="default-reminders-title">
            {REMINDER_CHOICES.map((r) => {
              const active = settings.defaultReminders.includes(r.minutes);
              return (
                <Button
                  key={r.minutes}
                  type="button"
                  variant={active ? "primary" : "secondary"}
                  onClick={() => toggleDefaultReminder(r.minutes)}
                  aria-pressed={active}
                >
                  {r.label}
                </Button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="card space-y-4 p-4 sm:p-6" aria-labelledby="appearance-title">
        <h2 id="appearance-title" className="text-xl font-semibold sm:text-2xl">Appearance</h2>
        <ThemeToggle />
        <div className="border-t border-surface-200 pt-3">
          <Link href="/privacy" className="btn-ghost">Privacy policy</Link>
        </div>
      </section>
    </div>
  );
}

export default function SettingsPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <SettingsContent />
      </Suspense>
    </AppShell>
  );
}
