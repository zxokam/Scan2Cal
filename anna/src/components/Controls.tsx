import { Segmented } from "@/components/ui/Segmented";
import { Button } from "@/components/ui/Button";
import { useSettings, useGoogleSession } from "@anna/hooks/providers";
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

export function GoogleAuthAction({ compact = false }: { compact?: boolean }) {
  const { loading, refresh } = useGoogleSession();
  return (
    <Button
      type="button"
      variant={compact ? "secondary" : "primary"}
      disabled={loading}
      onClick={() => void refresh()}
    >
      {loading ? "Checking…" : "Refresh status"}
    </Button>
  );
}
