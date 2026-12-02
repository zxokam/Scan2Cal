"use client";

import { useState } from "react";
import { Sun, Moon, Monitor } from "lucide-react";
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
        className="btn-ghost p-2.5"
        aria-label={`Switch to ${next} mode`}
        title={`Switch to ${next} mode`}
      >
        {settings.theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>
    );
  }

  return (
    <Segmented<ThemeMode>
      ariaLabel="Appearance"
      value={settings.theme}
      onChange={(theme) => update({ theme })}
      options={[
        { value: "light", label: "Light" },
        { value: "dark", label: "Dark" },
        { value: "system", label: "System" },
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
  const [hover, setHover] = useState(false);
  if (account) return null;
  return (
    <a
      href={connectUrl(returnTo)}
      className={compact ? "btn-secondary text-xs px-3 py-2" : "btn-primary"}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/assets/icons/google-g.svg"
        alt=""
        width={16}
        height={16}
        className={hover ? "brightness-0 invert" : ""}
      />
      Connect Google Calendar
    </a>
  );
}
