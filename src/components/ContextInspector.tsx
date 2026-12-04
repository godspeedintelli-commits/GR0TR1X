"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink, FileText, FolderKanban, RefreshCw, Save, Sparkles } from "lucide-react";
import AgentCompanion from "@/components/agents3d/AgentCompanion";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { api } from "@/lib/client";
import type { NotebookSourceRecord } from "@/lib/types";

type ProjectLite = {
  id: string;
  name: string;
  mode: string;
  personality_instructions?: string;
};

type ContextInspectorProps = {
  notebookId: string;
  activeModule: "absorb" | "brainstorm" | "forge";
  source: NotebookSourceRecord | null;
  highlightedChunkId: string | null;
  projects: ProjectLite[];
  activeProjectId: string | null;
  onChangeProject: (projectId: string | null) => void;
  onSourceUpdated: (source: NotebookSourceRecord) => void;
};

export default function ContextInspector({
  activeModule,
  source,
  highlightedChunkId,
  projects,
  activeProjectId,
  onChangeProject,
  onSourceUpdated,
}: ContextInspectorProps) {
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState("");
  const [saving, setSaving] = useState(false);

  const agentId = activeModule === "absorb" ? "tutor" : activeModule === "forge" ? "engineer" : "thinker";
  const agentHint =
    activeModule === "absorb"
      ? "Tutor grounds guidance in selected ready sources."
      : activeModule === "forge"
        ? "Engineer scaffolds against your project rules and selected specs."
        : "Thinker tests assumptions against your active sources.";

  const startEdit = () => {
    if (!source) return;
    setNoteDraft(source.content);
    setEditingNote(true);
  };

  const saveEdit = async () => {
    if (!source) return;
    setSaving(true);
    try {
      const res = await api<{ source: NotebookSourceRecord }>("sources", {
        method: "POST",
        action: "update",
        id: source.id,
        body: { content: noteDraft },
      });
      if (res.source) onSourceUpdated(res.source);
      setEditingNote(false);
    } finally {
      setSaving(false);
    }
  };

  const refreshSnap = async () => {
    if (!source) return;
    setSaving(true);
    try {
      const res = await api<{ source: NotebookSourceRecord }>("sources", {
        method: "POST",
        action: "refresh-snapshot",
        id: source.id,
      });
      if (res.source) onSourceUpdated(res.source);
    } finally {
      setSaving(false);
    }
  };

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  return (
    <div className="gx-inspector-panel stack" style={{ gap: 12 }}>
      <AgentCompanion agentId={agentId} subtitle={agentHint} />

      {/* Project Context Linker */}
      <div className="gx-card" style={{ padding: "10px 12px" }}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
          <div className="row" style={{ gap: 6 }}>
            <FolderKanban className="h-3.5 w-3.5 text-[var(--accent)]" />
            <strong style={{ fontSize: "0.82rem" }}>Project Context</strong>
          </div>
          <Link href="/new-project" className="gx-cite-chip">
            + New
          </Link>
        </div>
        <AnimatedSelect
          value={activeProjectId ?? ""}
          onValueChange={(val) => onChangeProject(val || null)}
          ariaLabel="Active project context"
          options={[
            { value: "", label: "No project instructions attached" },
            ...projects.map((p) => ({ value: p.id, label: `${p.name} (${p.mode})` })),
          ]}
        />
        {activeProject && (
          <div style={{ marginTop: 6, fontSize: "0.74rem" }} className="muted">
            {activeProject.personality_instructions?.slice(0, 140) || "Custom project rules active."}
            <Link href={`/project/${activeProject.id}`} className="inline-flex items-center gap-1 ml-2 text-[var(--accent)]">
              Manage <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
        )}
      </div>

      {/* Source & Citation Preview */}
      {source ? (
        <div className="gx-card stack" style={{ padding: "12px", gap: 8, flex: 1, minHeight: 260, overflowY: "auto" }}>
          <div className="row wrap" style={{ justifyContent: "space-between" }}>
            <div className="row" style={{ gap: 6, minWidth: 0 }}>
              <FileText className="h-4 w-4 text-[var(--accent)] shrink-0" />
              <strong style={{ fontSize: "0.86rem", wordBreak: "break-word" }}>{source.displayName}</strong>
            </div>
            <div className="row" style={{ gap: 5 }}>
              {(source.kind === "note" || source.kind === "text") && !editingNote && (
                <button type="button" className="gx-btn gx-btn-ghost" style={{ padding: "3px 8px", fontSize: "0.72rem" }} onClick={startEdit}>
                  Edit
                </button>
              )}
              {source.kind === "session-summary" && (
                <button type="button" className="gx-btn gx-btn-ghost" style={{ padding: "3px 8px", fontSize: "0.72rem" }} onClick={refreshSnap} disabled={saving}>
                  <RefreshCw className="h-3 w-3" /> Refresh v{source.version}
                </button>
              )}
            </div>
          </div>

          {source.importedRef && (
            <div className="gx-pill" style={{ fontSize: "0.7rem", alignSelf: "flex-start" }}>
              <Sparkles className="h-3 w-3 mr-1" /> Snapshot from {source.importedRef.subtitle} · v{source.version}
            </div>
          )}

          {editingNote ? (
            <div className="stack" style={{ gap: 8 }}>
              <textarea className="gx-textarea" rows={10} value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} />
              <div className="row" style={{ gap: 6 }}>
                <button type="button" className="gx-btn gx-btn-primary" disabled={saving} onClick={saveEdit}>
                  <Save className="h-3.5 w-3.5" /> {saving ? "Saving…" : "Save Note"}
                </button>
                <button type="button" className="gx-btn gx-btn-ghost" onClick={() => setEditingNote(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : source.chunks.length > 0 ? (
            <div className="stack" style={{ gap: 8 }}>
              {source.chunks.map((chunk) => {
                const isHit = highlightedChunkId === chunk.id;
                return (
                  <div
                    key={chunk.id}
                    className={`gx-chunk-box ${isHit ? "is-highlighted" : ""}`}
                  >
                    <div className="row" style={{ justifyContent: "space-between", marginBottom: 4 }}>
                      <span className="gx-pill" style={{ fontSize: "0.66rem" }}>
                        #{chunk.id} · {chunk.location}
                      </span>
                    </div>
                    <p style={{ fontSize: "0.78rem", lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{chunk.excerpt}</p>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="muted" style={{ fontSize: "0.78rem", whiteSpace: "pre-wrap" }}>
              {source.content || source.errorMessage || "No extracted text available."}
            </p>
          )}
        </div>
      ) : (
        <div className="gx-card" style={{ padding: 14 }}>
          <strong style={{ fontSize: "0.84rem" }}>Citation & Source Preview</strong>
          <p className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>
            Click any source in the left panel or any `[S1#c1]` citation pill in a response to inspect the exact chunk, page, or timestamp.
          </p>
        </div>
      )}
    </div>
  );
}
