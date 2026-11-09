"use client";

import { useCallback, useEffect, useState } from "react";

export const SIDEBAR_KEY = "gr0tr1x_sidebar_collapsed";
export const SIDEBAR_EVENT = "gr0tr1x:sidebar";

/**
 * The left navigation pane can collapse to an icon rail on wide screens.
 * The choice is a device preference (like reduced motion), applied to <html>
 * so the server-rendered first paint already has the right width and the
 * layout never jumps while hydrating or when moving between modules.
 */
export function sidebarCollapsed(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.dataset.sidebar === "collapsed";
}

export function applySidebar(collapsed: boolean, options?: { store?: boolean; broadcast?: boolean }) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.sidebar = collapsed ? "collapsed" : "expanded";
  if (options?.store !== false) {
    try {
      window.localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0");
    } catch {
      /* private mode: the attribute still applies for this visit */
    }
  }
  if (options?.broadcast !== false) {
    window.dispatchEvent(new CustomEvent(SIDEBAR_EVENT, { detail: { collapsed } }));
  }
}

export function useSidebar() {
  // Always starts expanded to match the server render, then adopts the stored
  // preference in an effect. Visual differences are CSS-driven, so switching
  // never causes a hydration mismatch or a flash of the wrong width.
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(SIDEBAR_KEY);
    } catch {
      /* ignore */
    }
    if (stored !== null) {
      const next = stored === "1";
      if (next !== sidebarCollapsed()) applySidebar(next, { store: false });
      setCollapsed(next);
    } else if (document.documentElement.dataset.sidebar !== "collapsed" && document.documentElement.dataset.sidebar !== "expanded") {
      applySidebar(false, { store: false, broadcast: false });
    }

    const sync = (event: Event) => {
      const detail = (event as CustomEvent<{ collapsed?: unknown }>).detail;
      if (typeof detail?.collapsed === "boolean") setCollapsed(detail.collapsed);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "[" || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(input|textarea|select)$/i.test(target.tagName))) return;
      event.preventDefault();
      applySidebar(!sidebarCollapsed());
    };
    window.addEventListener(SIDEBAR_EVENT, sync);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(SIDEBAR_EVENT, sync);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const toggle = useCallback(() => {
    const next = !sidebarCollapsed();
    applySidebar(next);
    setCollapsed(next);
  }, []);

  return { collapsed, toggle };
}
