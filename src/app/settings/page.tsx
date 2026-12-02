"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Settings as SettingsIcon, Globe, Bell, Moon, Link2, Languages, Shield, LogOut, CheckCircle2 } from "lucide-react";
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
    <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-8 pb-4 space-y-5">
      <header className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-accent-soft text-accent flex items-center justify-center">
          <SettingsIcon className="w-5 h-5" aria-hidden />
        </div>
        <div>
          <h1 className="text-xl font-bold">Settings</h1>
          <p className="text-sm text-surface-400">Stored on this device only.</p>
        </div>
      </header>

      {/* Google account */}
      <section className="card p-4 sm:p-5 space-y-4">
        <p className="text-sm font-medium flex items-center gap-2">
          <Link2 className="w-4 h-4 text-accent" aria-hidden />
          Google Calendar
        </p>
        {loading ? (
          <Skeleton className="h-10" />
        ) : account ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              {account.picture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={account.picture} alt="" width={40} height={40} className="w-10 h-10 rounded-full" referrerPolicy="no-referrer" />
              ) : (
                <div className="w-10 h-10 rounded-full bg-accent-soft text-accent flex items-center justify-center text-sm font-bold">
                  {account.email[0]?.toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{account.name ?? account.email}</p>
                <p className="text-xs text-surface-400 truncate">{account.email}</p>
              </div>
              <CheckCircle2 className="w-5 h-5 text-success ml-auto shrink-0" aria-label="Connected" />
            </div>
            <div>
              <label className="label" htmlFor="default-calendar">Default calendar</label>
              {calendars === null ? (
                <Skeleton className="h-10" />
              ) : calendars.length === 0 ? (
                <p className="text-xs text-surface-400">No writable calendars found.</p>
              ) : (
                <select
                  id="default-calendar"
                  className="input"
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
            <div className="flex gap-2">
              <a href={connectUrl("/settings")} className="btn-secondary flex-1">
                Switch account
              </a>
              <Button variant="ghost" onClick={() => void disconnect()}>
                <LogOut className="w-4 h-4" aria-hidden />
                Disconnect
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-surface-400">
              Connect your Google account to sync scanned events directly to your calendar.
            </p>
            <a href={connectUrl("/settings")} className="btn-primary w-full">
              Connect Google Calendar
            </a>
          </div>
        )}
      </section>

      {/* Reminders */}
      <section className="card p-4 sm:p-5 space-y-3">
        <p className="text-sm font-medium flex items-center gap-2">
          <Bell className="w-4 h-4 text-accent" aria-hidden />
          Default reminders
        </p>
        <p className="text-xs text-surface-400">
          Applied to new scans. Each event can override these.
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {REMINDER_CHOICES.map((r) => {
            const active = settings.defaultReminders.includes(r.minutes);
            return (
              <button
                key={r.minutes}
                onClick={() => toggleDefaultReminder(r.minutes)}
                aria-pressed={active}
                className={cn(
                  "px-3 py-2.5 rounded-xl text-xs font-medium border text-left transition-colors",
                  active ? "bg-accent-soft text-accent border-accent" : "border-surface-300 hover:bg-surface-100"
                )}
              >
                {r.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Timezone & language */}
      <section className="card p-4 sm:p-5 space-y-4">
        <p className="text-sm font-medium flex items-center gap-2">
          <Globe className="w-4 h-4 text-accent" aria-hidden />
          Region
        </p>
        <div>
          <label className="label" htmlFor="tz">Timezone</label>
          <select
            id="tz"
            className="input"
            value={settings.timezone}
            onChange={(e) => update({ timezone: e.target.value })}
          >
            {COMMON_TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>{tz}</option>
            ))}
          </select>
          <p className="text-xs text-surface-400 mt-1">
            Times detected in your documents are interpreted in this timezone.
          </p>
        </div>
        <div>
          <span className="label">
            <Languages className="w-3.5 h-3.5 inline mr-1" aria-hidden />
            Document language
          </span>
          <Segmented<"en" | "ms">
            ariaLabel="Document language"
            value={settings.language}
            onChange={(language) => update({ language })}
            options={[
              { value: "en", label: "English" },
              { value: "ms", label: "Bahasa Melayu" },
            ]}
          />
        </div>
      </section>

      {/* Appearance */}
      <section className="card p-4 sm:p-5 space-y-3">
        <p className="text-sm font-medium flex items-center gap-2">
          <Moon className="w-4 h-4 text-accent" aria-hidden />
          Appearance
        </p>
        <ThemeToggle />
      </section>

      {/* Privacy */}
      <section className="card p-4 sm:p-5">
        <a href="/privacy" className="flex items-center gap-2 text-sm font-medium hover:text-accent transition-colors">
          <Shield className="w-4 h-4 text-accent" aria-hidden />
          Privacy policy
          <span className="ml-auto text-surface-400 text-xs">How your documents are processed →</span>
        </a>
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
