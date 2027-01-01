"use client";

import { Button, Tooltip, TooltipContent, TooltipTrigger } from "@szum-tech/design-system";

import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import * as React from "react";

type Theme = "system" | "light" | "dark";

const THEME_CYCLE: Array<Theme> = ["system", "light", "dark"];

const THEME_LABELS: Record<Theme, string> = {
  dark: "Dark theme",
  light: "Light theme",
  system: "System theme"
};

function isTheme(value: string | undefined): value is Theme {
  return THEME_CYCLE.some((theme) => theme === value);
}

function subscribeToNothing() {
  return () => {};
}

/**
 * Theme toggle button component that cycles through system, light, and dark themes.
 *
 * Features:
 * - Three states: System -> Light -> Dark -> System
 * - Accessible with proper aria-labels
 * - Keyboard navigable
 * - Shows appropriate icon for current theme
 * - Tooltip showing current theme name
 *
 * @example
 * ```tsx
 * <ThemeToggle />
 * ```
 */
export function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  // Prevent hydration mismatch: false on the server and during hydration, true on the client
  const mounted = React.useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false
  );

  const currentTheme: Theme = isTheme(theme) ? theme : "system";

  function cycleTheme() {
    const currentIndex = THEME_CYCLE.indexOf(currentTheme);
    const nextIndex = (currentIndex + 1) % THEME_CYCLE.length;
    const nextTheme = THEME_CYCLE[nextIndex];
    if (nextTheme) {
      setTheme(nextTheme);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      cycleTheme();
    }
  }

  // Render placeholder during SSR to prevent hydration mismatch
  if (!mounted) {
    return (
      <Button aria-label="Toggle theme" disabled size="icon" variant="ghost">
        <span className="size-4" />
      </Button>
    );
  }

  function renderIcon() {
    // When theme is "system", show icon based on resolved theme
    if (currentTheme === "system") {
      return <MonitorIcon aria-hidden="true" className="size-4" />;
    }
    // For explicit light/dark, show the corresponding icon
    if (currentTheme === "light") {
      return <SunIcon aria-hidden="true" className="size-4" />;
    }
    return <MoonIcon aria-hidden="true" className="size-4" />;
  }

  function getNextThemeLabel(): string {
    const currentIndex = THEME_CYCLE.indexOf(currentTheme);
    const nextIndex = (currentIndex + 1) % THEME_CYCLE.length;
    const nextTheme = THEME_CYCLE[nextIndex];
    return nextTheme ? THEME_LABELS[nextTheme] : THEME_LABELS.system;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          aria-label={`Current: ${THEME_LABELS[currentTheme]}. Click to switch to ${getNextThemeLabel()}`}
          onClick={cycleTheme}
          onKeyDown={handleKeyDown}
          size="icon"
          variant="ghost"
        >
          {renderIcon()}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <p>{THEME_LABELS[currentTheme]}</p>
      </TooltipContent>
    </Tooltip>
  );
}
