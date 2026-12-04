"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import { Atom, BookOpen, Compass, GraduationCap, Hammer, Map, Sparkles, Swords, Telescope } from "lucide-react";
import { DEFAULT_MODE, MODULE_LABEL, MODES, type ModuleId, type ModeDefinition } from "@/lib/modes";
import { MOTION_SPRING, useReducedMotion } from "@/lib/motion";

const ICONS: Record<ModeDefinition["icon"], typeof BookOpen> = {
  book: BookOpen,
  compass: Compass,
  sparkles: Sparkles,
  swords: Swords,
  map: Map,
  telescope: Telescope,
  hammer: Hammer,
  graduation: GraduationCap,
  atom: Atom,
};

export function modeStorageKey(module: ModuleId) {
  return `gr0tr1x_mode_${module}`;
}

const MODES_EVENT = "gr0tr1x:modes";
let serverModes: Record<string, string> | null = null;
let loading: Promise<Record<string, string>> | null = null;

function readCache(module: ModuleId): string | null {
  try {
    const stored = window.localStorage.getItem(modeStorageKey(module));
    if (stored && MODES[module].some((entry) => entry.id === stored)) return stored;
  } catch {
    /* storage unavailable */
  }
  return null;
}

function writeCache(module: ModuleId, id: string) {
  try {
    window.localStorage.setItem(modeStorageKey(module), id);
  } catch {
    /* ignore */
  }
}

async function loadServerModes(): Promise<Record<string, string>> {
  if (serverModes) return serverModes;
  if (!loading) {
    loading = fetch("/api/gx?resource=preferences")
      .then((response) => (response.ok ? response.json() : {}))
      .then((data: { modes?: Record<string, string> }) => {
        serverModes = data?.modes ?? {};
        return serverModes;
      })
      .catch(() => ({}))
      .finally(() => {
        loading = null;
      });
  }
  return loading;
}

async function persistServerMode(module: ModuleId, id: string) {
  serverModes = { ...(serverModes ?? {}), [module]: id };
  try {
    await fetch("/api/gx?resource=preferences&action=update", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modes: { [module]: id } }),
    });
  } catch {
    /* the local cache keeps the choice until the next successful sync */
  }
}

/**
 * The selected mode is a per-user preference stored on the account (with a
 * localStorage cache so the first paint never flickers). Each module has its own
 * entry, so changing Absorb cannot disturb Brainstorm or Forge.
 */
export function useModuleMode(module: ModuleId): [string, (id: string) => void] {
  const modes = MODES[module];
  const [mode, setModeState] = useState<string>(DEFAULT_MODE[module]);

  useEffect(() => {
    const cached = readCache(module);
    if (cached) setModeState(cached);
    let active = true;
    void loadServerModes().then((stored) => {
      if (!active) return;
      const value = stored[module];
      if (value && modes.some((entry) => entry.id === value)) {
        setModeState(value);
        writeCache(module, value);
      }
    });
    const sync = (event: Event) => {
      const detail = (event as CustomEvent<{ module?: string; mode?: string }>).detail;
      if (detail?.module === module && detail.mode && modes.some((entry) => entry.id === detail.mode)) {
        setModeState(detail.mode);
      }
    };
    window.addEventListener(MODES_EVENT, sync);
    return () => {
      active = false;
      window.removeEventListener(MODES_EVENT, sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [module]);

  const setMode = useCallback(
    (id: string) => {
      if (!modes.some((entry) => entry.id === id)) return;
      setModeState(id);
      writeCache(module, id);
      window.dispatchEvent(new CustomEvent(MODES_EVENT, { detail: { module, mode: id } }));
      void persistServerMode(module, id);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [module],
  );

  return [mode, setMode];
}

export default function ModeSelector({
  module,
  value,
  onChange,
  label,
  compact = false,
}: {
  module: ModuleId;
  value: string;
  onChange: (id: string) => void;
  label?: string;
  compact?: boolean;
}) {
  const modes = MODES[module];
  const reduced = useReducedMotion();
  return (
    <section className="gx-modes" aria-label={label ?? `${MODULE_LABEL[module]} modes`}>
      <div className="gx-modes-head">
        <span className="gx-modes-kicker">{MODULE_LABEL[module]} · modes</span>
        <span className="gx-modes-hint">Your work is kept when you switch</span>
      </div>
      <div className="gx-modes-track" role="group" aria-label={`${MODULE_LABEL[module]} mode selector`}>
        {modes.map((mode) => {
          const Icon = ICONS[mode.icon];
          const active = mode.id === value;
          return (
            <button
              key={mode.id}
              type="button"
              className={`gx-mode-btn ${active ? "active" : ""} ${compact ? "compact" : ""}`}
              aria-pressed={active}
              onClick={() => onChange(mode.id)}
              style={{ ["--mode" as string]: mode.accent }}
            >
              {active && (
                <motion.span
                  layoutId={`gx-mode-pill-${module}-${compact ? "compact" : "full"}`}
                  transition={reduced ? { duration: 0 } : MOTION_SPRING.snappy}
                  className="pointer-events-none absolute inset-0 rounded-[9px] border border-[var(--mode)] opacity-25"
                  aria-hidden="true"
                />
              )}
              <span className="gx-mode-icon" aria-hidden="true">
                <Icon size={16} />
              </span>
              <span className="gx-mode-copy">
                <span className="gx-mode-title">
                  {mode.label}
                  {mode.badge && <em>{mode.badge}</em>}
                </span>
                {!compact && <span className="gx-mode-desc">{mode.description}</span>}
              </span>
              <span className="gx-mode-check" aria-hidden="true">
                {active ? "●" : ""}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
