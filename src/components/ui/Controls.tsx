"use client";

import { Segmented } from "@/components/ui/Segmented";
import { useSettings, useGoogleSession } from "@/hooks/providers";
import type { ThemeMode } from "@/types";

export function ThemeToggle() {
  const { settings, update } = useSettings();

  return (
    <Segmented<ThemeMode>
      ariaLabel="Appearance"
      variant="filled"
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
      {compact ? "Connect Google" : "Connect Google Calendar"}
    </a>
  );
}
