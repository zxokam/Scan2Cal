"use client";

import { Segmented } from "@/components/ui/Segmented";
import { useSettings, useGoogleSession } from "@/hooks/providers";
import type { ThemeMode } from "@/types";

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { settings, update } = useSettings();

  if (compact) {
    const next: ThemeMode = settings.theme === "dark" ? "light" : "dark";
    return (
      <button
        onClick={() => update({ theme: next })}
        className="btn-ghost"
        aria-label={`Switch to ${next} mode`}
        title={`Switch to ${next} mode`}
      >
        {next === "light" ? "Light mode" : "Dark mode"}
      </button>
    );
  }

  return (
    <Segmented<ThemeMode>
      ariaLabel="Appearance"
      value={settings.theme}
      onChange={(theme) => update({ theme })}
      options={[
        { value: "system", label: "System" },
        { value: "light", label: "Light" },
        { value: "dark", label: "Dark" },
      ]}
    />
  );
}

export function GoogleConnectButton({
  returnTo = "/",
  compact = false,
}: {
  returnTo?: string;
  compact?: boolean;
}) {
  const { account, connectUrl } = useGoogleSession();
  if (account) return null;
  return (
    <a href={connectUrl(returnTo)} className={compact ? "btn-secondary" : "btn-primary"}>
      Connect Google Calendar
    </a>
  );
}
