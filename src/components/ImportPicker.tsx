"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  FlaskConical,
  Hammer,
  Lightbulb,
  Link2,
  LoaderCircle,
  Search,
  ShieldCheck,
} from "lucide-react";
import { api, relative } from "@/lib/client";
import type { ImportedSource, MemoryItem, MemoryKind, MemoryRef } from "@/lib/types";

const KIND_META: Record<MemoryKind, { label: string; icon: typeof BookOpen }> = {
  absorb: { label: "Lessons", icon: BookOpen },
  brainstorm: { label: "Thinking", icon: BrainCircuit },
  forge: { label: "Projects", icon: Hammer },
  simulation: { label: "Simulations", icon: FlaskConical },
  vault: { label: "Notes", icon: Lightbulb },
};

const FILTERS: ("all" | MemoryKind)[] = ["all", "absorb", "brainstorm", "forge", "simulation", "vault"];
const MAX = 5;

const keyOf = (ref: MemoryRef) => `${ref.kind}:${ref.id}`;

/**
 * One picker for every environment. It reads the same shared memory, so a lesson,
 * a thinking session, a project, a simulation or a saved note can be pulled into
 * any other environment as context — only ever the user's own data.
 */
export default function ImportPicker({
  value,
  onChange,
  onEquation,
  excludeId,
  title = "Import from your sessions",
  hint = "Bring in a lesson, a thinking session, a project, a simulation or a note as shared context.",
  defaultOpen = false,
}: {
  value: MemoryRef[];
  onChange: (refs: MemoryRef[]) => void;
  /** When provided, equations found in the selected sessions become clickable. */
  onEquation?: (equation: string) => void;
  excludeId?: string;
  title?: string;
  hint?: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | MemoryKind>("all");
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<ImportedSource[]>([]);
  const [characters, setCharacters] = useState(0);
  const [showReads, setShowReads] = useState(false);
  const meta = useRef(new globalThis.Map<string, MemoryItem>());
  const selected = useMemo(() => new Set(value.map(keyOf)), [value]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      api<{ items: MemoryItem[] }>("brain", { query: { ...(query.trim() ? { q: query.trim() } : {}), ...(filter !== "all" ? { kinds: filter } : {}) } })
        .then((data) => {
          if (cancelled) return;
          const list = data.items.filter((item) => item.id !== excludeId);
          for (const item of list) meta.current.set(keyOf(item), item);
          setItems(list);
          setError("");
        })
        .catch((err: Error) => !cancelled && setError(err.message))
        .finally(() => !cancelled && setLoading(false));
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, filter, excludeId]);

  useEffect(() => {
    if (!value.length) {
      setPreview([]);
      setCharacters(0);
      return;
    }
    let cancelled = false;
    api<{ sources: ImportedSource[]; characters: number }>("brain", { method: "POST", action: "preview", body: { refs: value } })
      .then((data) => {
        if (cancelled) return;
        setPreview(data.sources);
        setCharacters(data.characters);
      })
      .catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [value]);

  function toggle(item: MemoryItem) {
    const key = keyOf(item);
    meta.current.set(key, item);
    if (selected.has(key)) {
      onChange(value.filter((ref) => keyOf(ref) !== key));
      setError("");
      return;
    }
    if (value.length >= MAX) {
      setError(`You can share up to ${MAX} items at once so the agents can read them properly.`);
      return;
    }
    setError("");
    onChange([...value, { kind: item.kind, id: item.id }]);
  }

  const equations = preview.flatMap((source) => source.equations.map((equation) => ({ ...equation, from: source.title })));

  return (
    <section className="gx-import" aria-label="Import from your sessions">
      <button type="button" className="gx-import-head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="gx-import-title">
          <Link2 size={14} /> {title} <em>optional</em>
        </span>
        <span className="gx-import-right">
          {value.length > 0 && <b className="gx-import-count">{value.length} selected</b>}
          {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </span>
      </button>

      {value.length > 0 && !open && (
        <div className="gx-import-chips">
          {value.map((ref) => {
            const info = meta.current.get(keyOf(ref)) ?? preview.find((p) => p.kind === ref.kind && p.id === ref.id);
            const Icon = KIND_META[ref.kind].icon;
            return (
              <span key={keyOf(ref)} className="gx-import-chip">
                <Icon size={11} /> {info?.title ?? KIND_META[ref.kind].label}
              </span>
            );
          })}
        </div>
      )}

      {open && (
        <div className="gx-import-body">
          <p className="gx-import-hint">{hint}</p>

          <div className="gx-import-search">
            <Search size={14} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search your lessons, sessions, projects…" aria-label="Search your sessions" />
          </div>

          <div className="gx-import-filters" role="group" aria-label="Filter by type">
            {FILTERS.map((entry) => (
              <button key={entry} type="button" aria-pressed={filter === entry} className={filter === entry ? "active" : ""} onClick={() => setFilter(entry)}>
                {entry === "all" ? "All" : KIND_META[entry].label}
              </button>
            ))}
          </div>

          <ul className="gx-import-list">
            {loading && !items.length ? (
              <li className="gx-import-empty"><LoaderCircle size={14} className="gx-spin" /> Reading your workspace…</li>
            ) : items.length ? (
              items.map((item) => {
                const key = keyOf(item);
                const Icon = KIND_META[item.kind].icon;
                const checked = selected.has(key);
                return (
                  <li key={key}>
                    <button type="button" className={`gx-import-row ${checked ? "checked" : ""}`} role="checkbox" aria-checked={checked} onClick={() => toggle(item)}>
                      <span className="gx-import-box">{checked && <Check size={11} />}</span>
                      <span className="gx-import-icon"><Icon size={14} /></span>
                      <span className="gx-import-text">
                        <b>{item.title}</b>
                        <small>{item.subtitle} · {relative(item.updatedAt)}</small>
                        {item.snippet && <em>{item.snippet}</em>}
                      </span>
                    </button>
                  </li>
                );
              })
            ) : (
              <li className="gx-import-empty">{query || filter !== "all" ? "Nothing matches that search." : "You have no sessions to import yet — start a lesson, a thinking session or a project first."}</li>
            )}
          </ul>

          {error && <div className="gx-error" role="alert">{error}</div>}

          {preview.length > 0 && (
            <div className="gx-import-preview">
              <div className="gx-import-preview-head">
                <span><Eye size={13} /> {preview.length} item{preview.length === 1 ? "" : "s"} shared · {characters.toLocaleString()} characters</span>
                <button type="button" onClick={() => setShowReads((v) => !v)}>{showReads ? "Hide" : "What will the agents read?"}</button>
              </div>
              {showReads && (
                <div className="gx-import-reads">
                  {preview.map((source) => (
                    <details key={`${source.kind}:${source.id}`}>
                      <summary>{source.subtitle} — {source.title}</summary>
                      <pre>{source.digest}</pre>
                    </details>
                  ))}
                </div>
              )}
              {onEquation && equations.length > 0 && (
                <div className="gx-import-equations">
                  <span>Equations found in these sessions — click to add one to your request:</span>
                  <div>
                    {equations.map((equation, index) => (
                      <button
                        key={`${equation.text}-${index}`}
                        type="button"
                        className={equation.ready ? "ready" : ""}
                        title={equation.ready ? `Runs as written · from “${equation.from}”` : `Reference only — needs an independent variable, e.g. y(x) = … · from “${equation.from}”`}
                        onClick={() => onEquation(equation.text)}
                      >
                        <i aria-hidden="true" /> {equation.text}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <p className="gx-import-privacy">
            <ShieldCheck size={12} /> Only your own workspace can be imported. Selected items are read by the agents and — if an AI provider is connected — sent to it when you start. Nothing is shared with other users.
          </p>
        </div>
      )}
    </section>
  );
}
