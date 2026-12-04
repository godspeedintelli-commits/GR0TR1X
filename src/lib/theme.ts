"use client";

import { useCallback, useEffect, useState } from "react";

export type ThemeMode = "light" | "dark";
export type MotionMode = "full" | "reduced";

export const THEME_KEY = "gr0tr1x_theme";
export const MOTION_KEY = "gr0tr1x_motion";
export const APPEARANCE_EVENT = "gr0tr1x:appearance";

const isTheme = (value: unknown): value is ThemeMode => value === "light" || value === "dark";
const isMotion = (value: unknown): value is MotionMode => value === "full" || value === "reduced";

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function currentTheme(): ThemeMode {
  if (typeof document === "undefined") return "dark";
  const value = document.documentElement.dataset.theme;
  return isTheme(value) ? value : "dark";
}

export function currentMotion(): MotionMode {
  if (typeof document === "undefined") return "full";
  const value = document.documentElement.dataset.motion;
  return isMotion(value) ? value : "full";
}

/**
 * Applies appearance to the document root. Because every environment reads the
 * same <html> attributes and CSS variables, one change is universal: there are
 * no per-page or per-environment theme overrides.
 */
export function applyAppearance(theme: ThemeMode, motion: MotionMode, options?: { store?: boolean; broadcast?: boolean }) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.motion = motion;
  root.style.colorScheme = theme;
  if (options?.store !== false) {
    try {
      window.localStorage.setItem(THEME_KEY, theme);
      window.localStorage.setItem(MOTION_KEY, motion);
    } catch {
      /* storage may be unavailable in private mode — the attribute still applies */
    }
  }
  if (options?.broadcast !== false) {
    window.dispatchEvent(new CustomEvent(APPEARANCE_EVENT, { detail: { theme, motion } }));
  }
}

let appearanceError = "";
const errorListeners = new Set<(value: string) => void>();

function publishError(value: string) {
  appearanceError = value;
  for (const listener of errorListeners) listener(value);
}

async function persist(theme: ThemeMode, motion: MotionMode) {
  try {
    const response = await fetch("/api/gx?resource=preferences&action=update", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ theme, reducedMotion: motion === "reduced" }),
    });
    if (!response.ok) throw new Error("The server could not save your appearance.");
    publishError("");
  } catch {
    // The local value is already applied, so the UI stays consistent; the
    // failure is surfaced so the user knows it may not sync to other devices.
    publishError("Appearance applied on this device but not saved to your account. Check your connection and try again.");
  }
}

/**
 * One hook for the whole app. Every mounted consumer updates when any other
 * surface changes the appearance, so Settings and the top bar can never drift.
 */
export function useAppearance() {
  const [theme, setThemeState] = useState<ThemeMode>("dark");
  const [motion, setMotionState] = useState<MotionMode>("full");
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(appearanceError);

  useEffect(() => {
    const listener = (value: string) => setError(value);
    errorListeners.add(listener);
    return () => { errorListeners.delete(listener); };
  }, []);

  useEffect(() => {
    const sync = () => {
      setThemeState(currentTheme());
      setMotionState(currentMotion());
      setReady(true);
    };
    sync();
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ theme?: unknown; motion?: unknown }>).detail;
      if (isTheme(detail?.theme)) setThemeState(detail.theme);
      if (isMotion(detail?.motion)) setMotionState(detail.motion);
    };
    window.addEventListener(APPEARANCE_EVENT, handler);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(APPEARANCE_EVENT, handler);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    publishError("");
    applyAppearance(next, currentMotion());
    setThemeState(next);
    void persist(next, currentMotion());
  }, []);

  const setMotion = useCallback((next: MotionMode) => {
    applyAppearance(currentTheme(), next);
    setMotionState(next);
    void persist(currentTheme(), next);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(currentTheme() === "dark" ? "light" : "dark");
  }, [setTheme]);

  const clearError = useCallback(() => publishError(""), []);

  const toggleMotion = useCallback(() => {
    setMotion(currentMotion() === "reduced" ? "full" : "reduced");
  }, [setMotion]);

  /**
   * Adopt the account's stored preference after it loads (cross-device sync).
   * A local choice always wins — the server value only fills a gap, so a theme
   * you just picked can never be reverted by a stale account value on navigation
   * or reload. That keeps one appearance, applied everywhere, permanently.
   */
  const adoptFromAccount = useCallback((storedTheme: unknown, storedReduced: unknown) => {
    const localTheme = readStored(THEME_KEY);
    const localMotion = readStored(MOTION_KEY);
    const nextTheme = isTheme(localTheme) ? localTheme : isTheme(storedTheme) ? storedTheme : currentTheme();
    const nextMotion: MotionMode = isMotion(localMotion)
      ? localMotion
      : typeof storedReduced === "boolean"
        ? storedReduced
          ? "reduced"
          : "full"
        : currentMotion();
    applyAppearance(nextTheme, nextMotion);
    setThemeState(nextTheme);
    setMotionState(nextMotion);
  }, []);

  return { theme, motion, ready, error, clearError, setTheme, setMotion, toggleTheme, toggleMotion, adoptFromAccount };
}

export const NO_FLASH_SCRIPT = `(function(){try{var t=localStorage.getItem('gr0tr1x_theme')||'dark';var m=localStorage.getItem('gr0tr1x_motion')||'full';var r=document.documentElement;if(t==='dark'||t==='light'){r.dataset.theme=t;r.style.colorScheme=t;}if(m==='full'||m==='reduced'){r.dataset.motion=m;}}catch(e){}})();`;
