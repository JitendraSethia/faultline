"use client";

import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

/** Kept in one place because the no-flash script in layout.tsx reads the same key. */
export const THEME_STORAGE_KEY = "faultline-theme";

/**
 * Light and dark, remembered.
 *
 * The theme lives as a `data-theme` attribute on <html>, which the CSS in
 * globals.css keys off. Three details are worth knowing:
 *
 *   - The attribute is set by a small synchronous script in the document head,
 *     before React runs and before the first paint. Doing it in an effect
 *     instead would mean a returning visitor who chose dark sees the page paint
 *     light and then flip - the flash-of-wrong-theme every site that gets this
 *     wrong has.
 *
 *   - The current theme is therefore *external state*: it lives in the DOM and
 *     in localStorage, not in React. `useSyncExternalStore` is the hook built
 *     for exactly that. Mirroring it into `useState` inside an effect would work
 *     but causes a second render pass on mount, and React's lint rules flag it
 *     for good reason.
 *
 *   - Subscribing to the `storage` event means opening the app in two tabs and
 *     switching theme in one updates the other.
 *
 * Light is the default when nothing has been chosen. This is a document about
 * physical supply chains and it should read like one; dark is the option, not
 * the assumption.
 */

const listeners = new Set<() => void>();

function readStoredTheme(): Theme | null {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "dark" || stored === "light" ? stored : null;
  } catch {
    // Private browsing, or storage disabled.
    return null;
  }
}

function applyTheme(theme: Theme) {
  document.documentElement.setAttribute("data-theme", theme);
  for (const listener of listeners) listener();
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);

  // Another tab changed the choice: adopt it here too.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY) return;
    applyTheme(readStoredTheme() ?? "light");
  };

  window.addEventListener("storage", onStorage);

  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): Theme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

/** There is no document on the server, and light is the default. */
function getServerSnapshot(): Theme {
  return "light";
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const next: Theme = theme === "dark" ? "light" : "dark";

  const toggle = () => {
    applyTheme(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // The theme still applies for this page view; it just will not be
      // remembered. Not worth telling anyone about.
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className="rounded-xs border border-rule p-1.5 text-lichen transition-colors hover:border-rule-bright hover:text-bone"
    >
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

/* Both marks are drawn rather than pulled from an icon package: two shapes at
   14 px do not justify a dependency, and these inherit currentColor. */

function MoonIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path
        d="M13.5 9.6A5.8 5.8 0 0 1 6.4 2.5a5.8 5.8 0 1 0 7.1 7.1Z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="3.1" stroke="currentColor" strokeWidth="1.3" />
      <path
        d="M8 1v1.6M8 13.4V15M15 8h-1.6M2.6 8H1M12.9 3.1l-1.1 1.1M4.2 11.8l-1.1 1.1M12.9 12.9l-1.1-1.1M4.2 4.2 3.1 3.1"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}
