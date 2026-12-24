"use client";
/** Light, dark, or whatever the device uses. */
import { useId, useSyncExternalStore } from "react";
import { Icon, type IconName } from "@/components/icons";
import { chooseTheme, currentTheme, THEMES, watchTheme, type Theme } from "@/lib/theme";

const CHOICE: Record<Theme, { label: string; icon: IconName }> = {
  light: { label: "Light", icon: "sun" },
  dark: { label: "Dark", icon: "moon" },
  auto: { label: "Automatic", icon: "device" },
};

export function ThemeChoice() {
  const theme = useSyncExternalStore(watchTheme, currentTheme, () => "auto" as const);
  const name = useId();
  return (
    <fieldset>
      <legend className="px-3 pt-1 pb-1.5 text-sm text-muted">Appearance</legend>
      <div className="mx-3 mb-1 grid grid-cols-3 rounded-lg bg-subtle p-1">
        {THEMES.map((t) => (
          <label
            key={t}
            className="flex cursor-pointer flex-col items-center gap-0.5 rounded-md px-1 py-1.5 text-sm text-muted transition-colors duration-150 hover:text-foreground has-checked:bg-card has-checked:font-medium has-checked:text-foreground has-checked:ring-1 has-checked:ring-control has-focus-visible:outline-2 has-focus-visible:outline-primary-strong"
          >
            <input
              type="radio"
              name={name}
              value={t}
              checked={theme === t}
              onChange={() => chooseTheme(t)}
              className="sr-only"
            />
            <Icon name={CHOICE[t].icon} />
            {CHOICE[t].label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
