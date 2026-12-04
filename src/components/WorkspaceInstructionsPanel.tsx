"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BookmarkPlus, History, RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { api, relative } from "@/lib/client";
import { MOTION_EASE, useReducedMotion } from "@/lib/motion";
import {
  emptyWorkspaceInstructions,
  hasCustomWorkspaceInstructions,
  normalizeWorkspaceInstructions,
  RESPONSE_STYLE_OPTIONS,
  SOURCE_USAGE_OPTIONS,
} from "@/lib/workspace-instructions";
import type { NotebookRecord, WorkspaceInstructions, WorkspaceResponseStyle, WorkspaceSourcePolicy } from "@/lib/types";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { StatusMark } from "@/components/reactbits";

export type WorkspaceInstructionsHandle = {
  flush: () => Promise<void>;
};

type SaveState = "saved" | "saving" | "dirty" | "error";

const WorkspaceInstructionsPanel = forwardRef<
  WorkspaceInstructionsHandle,
  {
    open: boolean;
    onClose: () => void;
    notebook: NotebookRecord;
    onUpdated: (notebook: NotebookRecord) => void;
  }
>(function WorkspaceInstructionsPanel({ open, onClose, notebook, onUpdated }, ref) {
  const reduced = useReducedMotion();
  const [draft, setDraft] = useState<WorkspaceInstructions>(() => normalizeWorkspaceInstructions(notebook.instructions));
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [error, setError] = useState("");
  const [snapshotSummary, setSnapshotSummary] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [busySnapshot, setBusySnapshot] = useState(false);

  const dirtyRef = useRef(false);
  const draftRef = useRef(draft);
  const notebookIdRef = useRef(notebook.id);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    notebookIdRef.current = notebook.id;
    const normalized = normalizeWorkspaceInstructions(notebook.instructions);
    setDraft(normalized);
    draftRef.current = normalized;
    dirtyRef.current = false;
    setSaveState("saved");
    setError("");
    setSnapshotSummary("");
  }, [notebook.id]);

  // Keep local draft synchronized with server restore/reset when not actively editing dirty state
  useEffect(() => {
    if (!dirtyRef.current) {
      const normalized = normalizeWorkspaceInstructions(notebook.instructions);
      setDraft(normalized);
      draftRef.current = normalized;
    }
  }, [notebook.instructions]);

  const persist = useCallback(
    async (
      nextInstructions: WorkspaceInstructions,
      extra?: { createSnapshot?: boolean; snapshotSummary?: string; restoreVersionId?: string },
      targetNotebookId = notebookIdRef.current,
    ) => {
      if (!targetNotebookId) return;
      setSaveState("saving");
      setError("");
      try {
        const res = await api<{ notebook: NotebookRecord }>("notebooks", {
          method: "PATCH",
          action: "update",
          id: targetNotebookId,
          body: extra?.restoreVersionId
            ? { restoreVersionId: extra.restoreVersionId }
            : {
                instructions: nextInstructions,
                createSnapshot: Boolean(extra?.createSnapshot),
                snapshotSummary: extra?.snapshotSummary || undefined,
              },
        });
        if (res.notebook) {
          onUpdated(res.notebook);
          if (extra?.restoreVersionId) {
            const restored = normalizeWorkspaceInstructions(res.notebook.instructions);
            setDraft(restored);
            draftRef.current = restored;
          }
        }
        dirtyRef.current = false;
        setSaveState("saved");
      } catch (err) {
        setSaveState("error");
        setError(err instanceof Error ? err.message : "Could not save workspace instructions.");
      }
    },
    [onUpdated],
  );

  const flush = useCallback(async () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (dirtyRef.current) {
      await persist(draftRef.current, undefined, notebookIdRef.current);
    }
  }, [persist]);

  useImperativeHandle(ref, () => ({ flush }), [flush]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        void flush().finally(onClose);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, flush, onClose]);

  const updateField = <K extends keyof WorkspaceInstructions>(key: K, value: WorkspaceInstructions[K]) => {
    const next: WorkspaceInstructions = {
      ...draftRef.current,
      [key]: value,
      updatedAt: new Date().toISOString(),
    };
    draftRef.current = next;
    dirtyRef.current = true;
    setDraft(next);
    setSaveState("dirty");

    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    const nbId = notebook.id;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void persist(draftRef.current, undefined, nbId);
    }, 650);
  };

  const handleSaveSnapshot = async () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setBusySnapshot(true);
    await persist(
      draftRef.current,
      { createSnapshot: true, snapshotSummary: snapshotSummary.trim() || undefined },
      notebook.id,
    );
    setSnapshotSummary("");
    setShowHistory(true);
    setBusySnapshot(false);
  };

  const handleReset = async () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const fresh = emptyWorkspaceInstructions();
    draftRef.current = fresh;
    dirtyRef.current = false;
    setDraft(fresh);
    await persist(fresh, { createSnapshot: true, snapshotSummary: "Reset to defaults" }, notebook.id);
  };

  const handleRestore = async (versionId: string) => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setBusySnapshot(true);
    await persist(draftRef.current, { restoreVersionId: versionId }, notebook.id);
    setBusySnapshot(false);
  };

  const styleOptions = useMemo(
    () => RESPONSE_STYLE_OPTIONS.map((o) => ({ value: o.id, label: o.label, description: o.description })),
    [],
  );
  const sourceOptions = useMemo(
    () => SOURCE_USAGE_OPTIONS.map((o) => ({ value: o.id, label: o.label, description: o.description })),
    [],
  );

  const customized = hasCustomWorkspaceInstructions(draft);
  const history = notebook.instructionsHistory ?? [];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="gx-drawer-backdrop"
          initial={reduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0 }}
          transition={{ duration: reduced ? 0 : 0.18 }}
          onClick={() => {
            void flush().finally(onClose);
          }}
        >
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={`Workspace instructions for ${notebook.title}`}
            className="gx-drawer-panel"
            initial={reduced ? false : { x: 40, opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { x: 40, opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.22, ease: MOTION_EASE.snappy }}
            onClick={(e) => e.stopPropagation()}
          >
            <header className="gx-drawer-head">
              <div className="min-w-0">
                <div className="row" style={{ gap: 8 }}>
                  <SlidersHorizontal size={15} className="text-[var(--accent-2)] shrink-0" />
                  <h2 style={{ fontSize: "1.02rem", fontWeight: 700 }} className="truncate">
                    Workspace Instructions
                  </h2>
                  {customized && <span className="gx-pill gx-pill-accent">Active</span>}
                </div>
                <p className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>
                  Scoped exclusively to <strong style={{ color: "var(--text)" }}>{notebook.title}</strong>. Guides Absorb, Brainstorm, Forge, Story Mode, Canvas, Debates, and Simulations.
                </p>
              </div>
              <button
                type="button"
                className="gx-icon-btn shrink-0"
                onClick={() => void flush().finally(onClose)}
                aria-label="Close workspace instructions"
              >
                <X size={16} />
              </button>
            </header>

            <div className="gx-drawer-body" data-no-cursor-fx="true">
              <div className="gx-personality-field">
                <label>
                  <span>Workspace Purpose</span>
                  <input
                    value={draft.purpose}
                    onChange={(e) => updateField("purpose", e.target.value)}
                    placeholder="What is this workspace about? (e.g., Designing a fault-tolerant Raft consensus engine)"
                  />
                </label>
              </div>

              <div className="gx-personality-field">
                <label>
                  <span>Background Context</span>
                  <textarea
                    rows={3}
                    className="gx-personality-textarea"
                    value={draft.context}
                    onChange={(e) => updateField("context", e.target.value)}
                    placeholder="Domain assumptions, audience level, prior constraints, or ongoing thesis…"
                  />
                </label>
              </div>

              <div className="gx-personality-field">
                <label>
                  <span>Goals & Desired Outcomes</span>
                  <textarea
                    rows={2}
                    className="gx-personality-textarea"
                    value={draft.goals}
                    onChange={(e) => updateField("goals", e.target.value)}
                    placeholder="What should you walk away with? (e.g., Verified protocol spec + edge-case tests)"
                  />
                </label>
              </div>

              <div className="gx-personality-field">
                <label>
                  <span>Preferred Response Style</span>
                  <AnimatedSelect
                    value={draft.responseStyle}
                    onValueChange={(val) => updateField("responseStyle", val as WorkspaceResponseStyle)}
                    options={styleOptions}
                    ariaLabel="Preferred response style"
                  />
                </label>
              </div>

              {draft.responseStyle === "custom" && (
                <div className="gx-personality-field">
                  <label>
                    <span>Custom Style Description</span>
                    <input
                      value={draft.customStyle}
                      onChange={(e) => updateField("customStyle", e.target.value)}
                      placeholder="Describe cadence, rigor, formatting, or tone…"
                    />
                  </label>
                </div>
              )}

              <div className="gx-personality-field">
                <label>
                  <span>Source Usage Policy</span>
                  <AnimatedSelect
                    value={draft.sourceUsage}
                    onValueChange={(val) => updateField("sourceUsage", val as WorkspaceSourcePolicy)}
                    options={sourceOptions}
                    ariaLabel="Source usage policy"
                  />
                </label>
              </div>

              <div className="gx-personality-field">
                <label>
                  <span>AI Persona & Behavior in This Workspace</span>
                  <textarea
                    rows={2}
                    className="gx-personality-textarea"
                    value={draft.aiBehavior}
                    onChange={(e) => updateField("aiBehavior", e.target.value)}
                    placeholder="e.g., Challenge unstated assumptions first; ask for concrete invariants before suggesting fixes"
                  />
                </label>
              </div>

              <div className="gx-personality-field">
                <label>
                  <span>Rules & Restrictions</span>
                  <textarea
                    rows={2}
                    className="gx-personality-textarea"
                    value={draft.rules}
                    onChange={(e) => updateField("rules", e.target.value)}
                    placeholder="Non-negotiables, things to avoid, required proof standard, or terminology rules…"
                  />
                </label>
              </div>

              <div className="gx-personality-field">
                <label>
                  <span>Special Guidance / Focus Areas</span>
                  <textarea
                    rows={2}
                    className="gx-personality-textarea"
                    value={draft.specialInstructions}
                    onChange={(e) => updateField("specialInstructions", e.target.value)}
                    placeholder="Specific sections, edge cases, or comparisons to prioritize…"
                  />
                </label>
              </div>

              <div className="gx-personality-field">
                <label>
                  <span>Master Prompt / Freeform Workspace Rules</span>
                  <textarea
                    rows={4}
                    className="gx-personality-textarea"
                    value={draft.masterText}
                    onChange={(e) => updateField("masterText", e.target.value)}
                    placeholder="Full freeform operating instructions injected across every AI turn inside this workspace…"
                  />
                </label>
              </div>

              {/* Snapshot & Version History */}
              <div className="gx-card stack" style={{ padding: 12, gap: 10 }}>
                <div className="row wrap" style={{ justifyContent: "space-between", gap: 8 }}>
                  <span className="gx-label">Snapshots & History ({history.length})</span>
                  <button
                    type="button"
                    className="gx-btn gx-btn-ghost gx-btn-sm"
                    onClick={() => setShowHistory((v) => !v)}
                  >
                    <History size={13} />
                    {showHistory ? "Hide History" : "View History"}
                  </button>
                </div>

                <div className="row" style={{ gap: 8 }}>
                  <input
                    className="gx-input"
                    value={snapshotSummary}
                    onChange={(e) => setSnapshotSummary(e.target.value)}
                    placeholder="Optional version label (e.g., Strict proof rules)"
                  />
                  <button
                    type="button"
                    disabled={busySnapshot}
                    className="gx-btn gx-btn-secondary gx-btn-sm shrink-0"
                    onClick={() => void handleSaveSnapshot()}
                  >
                    <BookmarkPlus size={13} />
                    Save Version
                  </button>
                </div>

                {showHistory && (
                  <div className="stack" style={{ gap: 6, maxHeight: 190, overflowY: "auto" }}>
                    {history.length === 0 ? (
                      <p className="muted" style={{ fontSize: "0.78rem" }}>
                        No saved snapshots yet. Click Save Version above to checkpoint these instructions.
                      </p>
                    ) : (
                      history.map((snap) => (
                        <div
                          key={snap.id}
                          className="row"
                          style={{
                            justifyContent: "space-between",
                            padding: "7px 9px",
                            borderRadius: 8,
                            border: "1px solid var(--line-soft)",
                            background: "var(--surface)",
                          }}
                        >
                          <div className="min-w-0">
                            <div style={{ fontSize: "0.8rem", fontWeight: 600 }} className="truncate">
                              v{snap.version} · {snap.summary}
                            </div>
                            <div className="muted" style={{ fontSize: "0.72rem" }}>
                              {relative(snap.savedAt)}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busySnapshot}
                            className="gx-btn gx-btn-ghost gx-btn-sm shrink-0"
                            onClick={() => void handleRestore(snap.id)}
                          >
                            Restore
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {error && <p className="gx-status-err">{error}</p>}
            </div>

            <footer className="gx-drawer-foot">
              <div className="row" style={{ gap: 8, fontSize: "0.78rem" }}>
                {saveState === "saving" && <span className="muted">Saving…</span>}
                {saveState === "dirty" && <span className="muted">Unsaved edits…</span>}
                {saveState === "saved" && (
                  <span className="gx-status-ok inline-flex items-center gap-1.5">
                    <StatusMark active /> Saved
                  </span>
                )}
                {saveState === "error" && <span className="gx-status-err">Save failed</span>}
              </div>

              <div className="row" style={{ gap: 8 }}>
                <button type="button" className="gx-btn gx-btn-ghost gx-btn-sm" onClick={() => void handleReset()}>
                  <RotateCcw size={13} /> Reset Defaults
                </button>
                <button
                  type="button"
                  className="gx-btn gx-btn-primary gx-btn-sm"
                  onClick={() => void flush().finally(onClose)}
                >
                  Done
                </button>
              </div>
            </footer>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
});

export default WorkspaceInstructionsPanel;
