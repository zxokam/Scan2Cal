import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { Skeleton } from "@/components/ui/Skeleton";
import { ThemeToggle, GoogleAuthAction } from "@anna/components/Controls";
import { useAppRouter, useGoogleSession, useSettings } from "@anna/hooks/providers";
import { listGoogleCalendars } from "@anna/anna/calendar";
import { listVisionModels, type VisionModelOption } from "@anna/anna/vision";
import { REMINDER_CHOICES, type CalendarListEntry } from "@/types";
import { COMMON_TIMEZONES } from "@/config";

export function SettingsPage() {
  const { navigate } = useAppRouter();
  const { settings, update } = useSettings();
  const { account, accounts, selectedAccountId, selectAccount, loading, note } = useGoogleSession();

  const [calendars, setCalendars] = useState<CalendarListEntry[] | null>(null);
  const [visionModels, setVisionModels] = useState<VisionModelOption[]>([]);

  useEffect(() => {
    let active = true;
    void listVisionModels().then((m) => {
      if (active) setVisionModels(m);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!account) {
      setCalendars(null);
      return;
    }
    let active = true;
    setCalendars(null);
    void listGoogleCalendars(selectedAccountId)
      .then((res) => {
        if (active) setCalendars(res.calendars ?? []);
      })
      .catch(() => {
        if (active) setCalendars([]);
      });
    return () => {
      active = false;
    };
  }, [account, selectedAccountId]);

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
              <div className="w-10 h-10 rounded-full bg-accent-soft text-accent flex items-center justify-center text-sm font-bold">
                {account.email[0]?.toUpperCase() || "G"}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">Connected to Google</p>
                <p className="text-xs text-surface-400 truncate">{account.email}</p>
              </div>
              <span className="chip bg-success/10 text-success sm:ml-auto">Connected</span>
            </div>

            {accounts.length > 1 && (
              <div>
                <label className="label" htmlFor="default-google-account">Default Google account</label>
                <select
                  id="default-google-account"
                  className="input sm:max-w-sm"
                  value={selectedAccountId ?? ""}
                  onChange={(e) => selectAccount(e.target.value)}
                >
                  {accounts.map((a) => (
                    <option key={a.account_id} value={a.account_id}>
                      {a.email || a.label || a.account_id}
                      {a.is_default ? " (default)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            )}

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

            <div className="flex flex-wrap items-center gap-2">
              <GoogleAuthAction compact />
              <p className="text-xs text-surface-400">
                Manage Google accounts in Anna Settings → Authorizations.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="font-semibold">Disconnected</p>
                <p className="text-sm text-surface-400">
                  {note || "Connect Google in Anna Settings → Authorizations to sync reviewed events."}
                </p>
              </div>
              <span className="chip bg-surface-100 text-surface-400">Disconnected</span>
            </div>
            <GoogleAuthAction />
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

        {visionModels.length > 0 && (
          <div className="flex flex-col items-start gap-3 border-t border-surface-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <label className="block font-semibold" htmlFor="pref-vision-model">Vision model</label>
              <p className="text-sm text-surface-400">Used to extract schedules from screenshots and PDFs.</p>
            </div>
            <select
              id="pref-vision-model"
              className="input w-full sm:w-auto"
              value={settings.preferredVisionModel ?? ""}
              onChange={(e) => update({ preferredVisionModel: e.target.value || null })}
            >
              <option value="">Auto (Anna default)</option>
              {visionModels.map((m) => (
                <option key={m.modelName} value={m.modelName}>
                  {m.displayName}
                  {m.isUserPreferred ? " (default)" : ""}
                </option>
              ))}
            </select>
          </div>
        )}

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
          <button type="button" onClick={() => navigate("/privacy")} className="btn-quiet">
            Privacy policy
          </button>
        </div>
      </section>
    </div>
  );
}
