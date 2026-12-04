"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  CheckSquare,
  Eye,
  FileText,
  FolderOpen,
  Globe,
  History,
  LoaderCircle,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  Square,
  StickyNote,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api } from "@/lib/client";
import { MOTION_EASE, useReducedMotion } from "@/lib/motion";
import {
  AnimatedDropdown,
  AnimatedDropdownContent,
  AnimatedDropdownItem,
  AnimatedDropdownSeparator,
  AnimatedDropdownTrigger,
  AnimatedSelect,
} from "@/components/motion/AnimatedMenu";
import type { NotebookSourceRecord } from "@/lib/types";

type SessionCandidate = {
  kind: "absorb" | "brainstorm" | "forge" | "story" | "simulation" | "vault";
  id: string;
  title: string;
  subtitle: string;
  snippet: string;
  updatedAt: string;
};

type SourcePanelProps = {
  notebookId: string;
  sources: NotebookSourceRecord[];
  activeSourceId: string | null;
  onSelectInspect: (sourceId: string) => void;
  onSourcesChange: (sources: NotebookSourceRecord[]) => void;
  openAddModal?: boolean;
  onCloseAddModal?: () => void;
};

export default function SourcePanel({
  notebookId,
  sources,
  activeSourceId,
  onSelectInspect,
  onSourcesChange,
  openAddModal = false,
  onCloseAddModal,
}: SourcePanelProps) {
  const reduced = useReducedMotion();
  const [modalOpen, setModalOpen] = useState(openAddModal);
  const [addTab, setAddTab] = useState<"upload" | "paste" | "url" | "sessions">("upload");
  const [search, setSearch] = useState("");
  const [folderFilter, setFolderFilter] = useState<string>("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Paste/note state
  const [pasteKind, setPasteKind] = useState<"text" | "note">("note");
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteFolder, setPasteFolder] = useState("");
  const [pasteContent, setPasteContent] = useState("");

  // URL state
  const [urlInput, setUrlInput] = useState("");
  const [urlTitle, setUrlTitle] = useState("");
  const [urlFolder, setUrlFolder] = useState("");

  // Previous sessions importer state
  const [sessionQuery, setSessionQuery] = useState("");
  const [candidates, setCandidates] = useState<SessionCandidate[]>([]);
  const [pickedRefs, setPickedRefs] = useState<Record<string, SessionCandidate>>({});

  useEffect(() => {
    if (openAddModal) setModalOpen(true);
  }, [openAddModal]);

  const closeModal = () => {
    setModalOpen(false);
    setError("");
    onCloseAddModal?.();
  };

  const folders = useMemo(() => {
    const set = new Set<string>();
    for (const s of sources) {
      if (s.folder.trim()) set.add(s.folder.trim());
    }
    return Array.from(set);
  }, [sources]);

  const filteredSources = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return sources.filter((s) => {
      if (folderFilter !== "all" && s.folder.trim() !== folderFilter) return false;
      if (!needle) return true;
      return `${s.displayName} ${s.folder} ${s.labels.join(" ")} ${s.kind}`.toLowerCase().includes(needle);
    });
  }, [sources, search, folderFilter]);

  const loadCandidates = useCallback(async (q = "") => {
    try {
      const res = await api<{ items: SessionCandidate[] }>("sources", {
        action: "list-sessions",
        query: q ? { q } : undefined,
      });
      setCandidates(res.items ?? []);
    } catch {
      setCandidates([]);
    }
  }, []);

  useEffect(() => {
    if (modalOpen && addTab === "sessions") {
      void loadCandidates(sessionQuery);
    }
  }, [modalOpen, addTab, sessionQuery, loadCandidates]);

  const handleFileUpload = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    setBusy(true);
    setError("");
    try {
      const uploaded: NotebookSourceRecord[] = [];
      for (const file of Array.from(fileList)) {
        const form = new FormData();
        form.append("file", file);
        form.append("notebookId", notebookId);
        const res = await fetch("/api/upload", { method: "POST", body: form });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || `Failed uploading ${file.name}`);
        if (json.source) uploaded.push(json.source);
      }
      if (uploaded.length) {
        onSourcesChange([...uploaded, ...sources]);
        onSelectInspect(uploaded[0].id);
        closeModal();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "File upload failed.");
    } finally {
      setBusy(false);
    }
  };

  const addPastedText = async () => {
    if (!pasteContent.trim()) {
      setError("Paste some text or note content first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await api<{ source: NotebookSourceRecord }>("sources", {
        method: "POST",
        action: pasteKind === "note" ? "add-note" : "add-text",
        body: {
          notebookId,
          title: pasteTitle.trim() || (pasteKind === "note" ? "Research Note" : "Pasted Source"),
          folder: pasteFolder.trim(),
          content: pasteContent,
        },
      });
      if (res.source) {
        onSourcesChange([res.source, ...sources]);
        onSelectInspect(res.source.id);
        setPasteTitle("");
        setPasteFolder("");
        setPasteContent("");
        closeModal();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save text.");
    } finally {
      setBusy(false);
    }
  };

  const addUrlSource = async () => {
    if (!urlInput.trim()) {
      setError("Enter a public URL starting with https:// or http://.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await api<{ source: NotebookSourceRecord }>("sources", {
        method: "POST",
        action: "add-url",
        body: {
          notebookId,
          url: urlInput.trim(),
          title: urlTitle.trim(),
          folder: urlFolder.trim(),
        },
      });
      if (res.source) {
        onSourcesChange([res.source, ...sources]);
        onSelectInspect(res.source.id);
        setUrlInput("");
        setUrlTitle("");
        setUrlFolder("");
        closeModal();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "URL ingestion failed.");
    } finally {
      setBusy(false);
    }
  };

  const importSelectedSessions = async () => {
    const refs = Object.values(pickedRefs).map((c) => ({ kind: c.kind, id: c.id }));
    if (!refs.length) {
      setError("Select at least one previous session summary to import.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await api<{ sources: NotebookSourceRecord[] }>("sources", {
        method: "POST",
        action: "import-sessions",
        body: { notebookId, refs },
      });
      if (res.sources?.length) {
        onSourcesChange([...res.sources, ...sources]);
        onSelectInspect(res.sources[0].id);
        setPickedRefs({});
        closeModal();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed importing session summaries.");
    } finally {
      setBusy(false);
    }
  };

  const toggleSource = async (src: NotebookSourceRecord) => {
    setError("");
    try {
      const res = await api<{ source: NotebookSourceRecord }>("sources", {
        method: "POST",
        action: "toggle-select",
        id: src.id,
        body: { selected: !src.selected },
      });
      if (res.source) {
        onSourcesChange(sources.map((s) => (s.id === src.id ? res.source : s)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cannot toggle source.");
    }
  };

  const refreshSnapshot = async (src: NotebookSourceRecord) => {
    try {
      const res = await api<{ source: NotebookSourceRecord }>("sources", {
        method: "POST",
        action: "refresh-snapshot",
        id: src.id,
      });
      if (res.source) {
        onSourcesChange(sources.map((s) => (s.id === src.id ? res.source : s)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refresh failed.");
    }
  };

  const retrySource = async (src: NotebookSourceRecord) => {
    try {
      const res = await api<{ source: NotebookSourceRecord }>("sources", {
        method: "POST",
        action: "retry",
        id: src.id,
      });
      if (res.source) {
        onSourcesChange(sources.map((s) => (s.id === src.id ? res.source : s)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Retry failed.");
    }
  };

  const deleteSource = async (src: NotebookSourceRecord) => {
    try {
      await api("sources", { method: "DELETE", action: "delete", id: src.id });
      onSourcesChange(sources.filter((s) => s.id !== src.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const selectedReadyCount = sources.filter((s) => s.selected && s.extractionStatus === "ready").length;

  return (
    <div className="gx-source-panel stack" style={{ gap: 10 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <strong style={{ fontSize: "0.9rem" }}>Sources</strong>
          <div className="muted" style={{ fontSize: "0.72rem" }}>
            {selectedReadyCount}/{sources.length} active for AI
          </div>
        </div>
        <button type="button" className="gx-btn gx-btn-primary" style={{ padding: "6px 10px", fontSize: "0.78rem" }} onClick={() => setModalOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
      </div>

      <div className="row" style={{ position: "relative" }}>
        <Search className="h-3.5 w-3.5 text-[var(--muted)]" style={{ position: "absolute", left: 10 }} />
        <input
          className="gx-input"
          style={{ paddingLeft: 30, fontSize: "0.8rem" }}
          placeholder="Filter sources…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {folders.length > 0 && (
        <div className="row wrap" style={{ gap: 4 }}>
          <button type="button" className={`gx-cite-chip ${folderFilter === "all" ? "is-active" : ""}`} onClick={() => setFolderFilter("all")}>
            All
          </button>
          {folders.map((f) => (
            <button key={f} type="button" className={`gx-cite-chip ${folderFilter === f ? "is-active" : ""}`} onClick={() => setFolderFilter(f)}>
              <FolderOpen className="h-3 w-3" /> {f}
            </button>
          ))}
        </div>
      )}

      {error && <p className="gx-status-err" style={{ fontSize: "0.76rem" }}>{error}</p>}

      {filteredSources.length === 0 ? (
        <div className="gx-card" style={{ padding: 14, textAlign: "center" }}>
          <p className="muted" style={{ fontSize: "0.8rem", marginBottom: 10 }}>
            No sources in this notebook yet. Add files, URLs, notes, or previous session summaries.
          </p>
          <button type="button" className="gx-btn gx-btn-secondary" style={{ fontSize: "0.78rem" }} onClick={() => setModalOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Add Sources
          </button>
        </div>
      ) : (
        <div className="stack" style={{ gap: 7, overflowY: "auto", maxHeight: "calc(100vh - 280px)" }}>
          {filteredSources.map((src) => {
            const isSelected = src.selected && src.extractionStatus === "ready";
            const isInspected = activeSourceId === src.id;
            return (
              <div
                key={src.id}
                className={`gx-source-card ${isInspected ? "is-active" : ""}`}
                onClick={() => onSelectInspect(src.id)}
              >
                <div className="row" style={{ gap: 8, alignItems: "flex-start" }}>
                  <button
                    type="button"
                    className="gx-icon-btn"
                    title={isSelected ? "Deselect from AI context" : "Select for AI grounding"}
                    onClick={(e) => {
                      e.stopPropagation();
                      void toggleSource(src);
                    }}
                    aria-label={`Toggle ${src.displayName}`}
                  >
                    {isSelected ? <CheckSquare className="h-4 w-4 text-[var(--accent)]" /> : <Square className="h-4 w-4 text-[var(--muted)]" />}
                  </button>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: "0.82rem", fontWeight: 600, wordBreak: "break-word" }}>{src.displayName}</div>
                    <div className="row wrap" style={{ gap: 5, marginTop: 3 }}>
                      <span className="gx-pill" style={{ fontSize: "0.66rem" }}>
                        {src.kind}
                      </span>
                      {src.extractionStatus !== "ready" && (
                        <span className="gx-pill" style={{ fontSize: "0.66rem", color: "var(--warn)", borderColor: "var(--warn)" }}>
                          {src.extractionStatus}
                        </span>
                      )}
                      {src.folder && <span className="muted" style={{ fontSize: "0.68rem" }}>{src.folder}</span>}
                    </div>
                    {src.errorMessage && (
                      <p className="muted" style={{ fontSize: "0.72rem", color: "var(--warn)", marginTop: 4 }}>
                        <AlertCircle className="inline h-3 w-3 mr-1" />
                        {src.errorMessage}
                      </p>
                    )}
                  </div>

                  <div
                    className="row"
                    style={{ gap: 2 }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <AnimatedDropdown>
                      <AnimatedDropdownTrigger>
                        <button
                          type="button"
                          className="gx-icon-btn"
                          aria-label={`Actions for ${src.displayName}`}
                          title="Source actions"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>
                      </AnimatedDropdownTrigger>
                      <AnimatedDropdownContent align="end">
                        <AnimatedDropdownItem
                          icon={<Eye size={13} />}
                          onSelect={() => onSelectInspect(src.id)}
                        >
                          Inspect chunks
                        </AnimatedDropdownItem>
                        <AnimatedDropdownItem
                          icon={isSelected ? <Square size={13} /> : <CheckSquare size={13} />}
                          disabled={src.extractionStatus !== "ready"}
                          onSelect={() => void toggleSource(src)}
                        >
                          {isSelected ? "Exclude from AI context" : "Include in AI context"}
                        </AnimatedDropdownItem>
                        {src.kind === "session-summary" && (
                          <AnimatedDropdownItem
                            icon={<RefreshCw size={13} />}
                            onSelect={() => void refreshSnapshot(src)}
                          >
                            Refresh snapshot
                          </AnimatedDropdownItem>
                        )}
                        {src.extractionStatus !== "ready" && (src.kind === "url" || src.kind === "youtube") && (
                          <AnimatedDropdownItem
                            icon={<RefreshCw size={13} />}
                            onSelect={() => void retrySource(src)}
                          >
                            Retry extraction
                          </AnimatedDropdownItem>
                        )}
                        <AnimatedDropdownSeparator />
                        <AnimatedDropdownItem
                          destructive
                          icon={<Trash2 size={13} />}
                          onSelect={() => void deleteSource(src)}
                        >
                          Delete source
                        </AnimatedDropdownItem>
                      </AnimatedDropdownContent>
                    </AnimatedDropdown>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Sources Modal */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {modalOpen && (
              <motion.div
                className="gx-modal-backdrop"
                initial={reduced ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduced ? 0 : 0.16 }}
                onClick={closeModal}
              >
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Add Sources to Workspace"
                  className="gx-modal-card"
                  initial={reduced ? false : { opacity: 0, y: 10, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.97 }}
                  transition={{ duration: reduced ? 0 : 0.18, ease: MOTION_EASE.snappy }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
                    <h2 style={{ fontSize: "1.02rem", fontWeight: 700, margin: 0 }}>Add Sources to Workspace</h2>
                    <button type="button" className="gx-icon-btn" onClick={closeModal} aria-label="Close modal">
                      <X className="h-4 w-4" />
                    </button>
                  </div>

            <div className="row wrap" style={{ gap: 6, marginBottom: 14 }}>
              <button type="button" className={`gx-btn ${addTab === "upload" ? "gx-btn-primary" : "gx-btn-secondary"}`} onClick={() => setAddTab("upload")}>
                <Upload className="h-3.5 w-3.5" /> Upload Files
              </button>
              <button type="button" className={`gx-btn ${addTab === "paste" ? "gx-btn-primary" : "gx-btn-secondary"}`} onClick={() => setAddTab("paste")}>
                <StickyNote className="h-3.5 w-3.5" /> Paste Text / Note
              </button>
              <button type="button" className={`gx-btn ${addTab === "url" ? "gx-btn-primary" : "gx-btn-secondary"}`} onClick={() => setAddTab("url")}>
                <Globe className="h-3.5 w-3.5" /> Web URL / YouTube
              </button>
              <button type="button" className={`gx-btn ${addTab === "sessions" ? "gx-btn-primary" : "gx-btn-secondary"}`} onClick={() => setAddTab("sessions")}>
                <History className="h-3.5 w-3.5" /> Previous Sessions
              </button>
            </div>

            {error && <p className="gx-status-err" style={{ marginBottom: 10 }}>{error}</p>}

            {addTab === "upload" && (
              <div className="stack" style={{ gap: 10 }}>
                <label className="gx-dropzone">
                  <Upload className="h-6 w-6 text-[var(--accent)]" />
                  <strong>Select or drop files to extract</strong>
                  <span className="muted" style={{ fontSize: "0.78rem" }}>
                    Supports PDF (text layer), DOCX, PPTX, TXT, MD, CSV, JSON, code files (up to 10 MB). Scanned/audio/image files record honest status without fake OCR/STT.
                  </span>
                  <input
                    type="file"
                    multiple
                    className="sr-only"
                    onChange={(e) => void handleFileUpload(e.target.files)}
                    disabled={busy}
                  />
                </label>
                {busy && (
                  <div className="row muted">
                    <LoaderCircle className="h-4 w-4 gx-spin" /> Extracting content and chunks…
                  </div>
                )}
              </div>
            )}

            {addTab === "paste" && (
              <div className="stack" style={{ gap: 10 }}>
                <div className="row wrap" style={{ gap: 8 }}>
                  <div style={{ width: 158 }}>
                    <AnimatedSelect
                      value={pasteKind}
                      onValueChange={(val) => setPasteKind(val as "text" | "note")}
                      ariaLabel="Text or note type"
                      options={[
                        { value: "note", label: "Editable Note" },
                        { value: "text", label: "Pasted Text" },
                      ]}
                    />
                  </div>
                  <input className="gx-input" style={{ flex: 1 }} placeholder="Title" value={pasteTitle} onChange={(e) => setPasteTitle(e.target.value)} />
                  <input className="gx-input" style={{ width: 150 }} placeholder="Folder (optional)" value={pasteFolder} onChange={(e) => setPasteFolder(e.target.value)} />
                </div>
                <textarea
                  className="gx-textarea"
                  rows={7}
                  placeholder="Paste research notes, specification requirements, excerpts, or study material…"
                  value={pasteContent}
                  onChange={(e) => setPasteContent(e.target.value)}
                />
                <div className="row" style={{ justifyContent: "flex-end" }}>
                  <button type="button" className="gx-btn gx-btn-primary" disabled={busy || !pasteContent.trim()} onClick={addPastedText}>
                    <FileText className="h-3.5 w-3.5" /> {busy ? "Saving…" : "Save to Notebook"}
                  </button>
                </div>
              </div>
            )}

            {addTab === "url" && (
              <div className="stack" style={{ gap: 10 }}>
                <input
                  className="gx-input"
                  placeholder="https://example.com/article or https://www.youtube.com/watch?v=..."
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                />
                <div className="row wrap" style={{ gap: 8 }}>
                  <input className="gx-input" style={{ flex: 1 }} placeholder="Custom title (optional)" value={urlTitle} onChange={(e) => setUrlTitle(e.target.value)} />
                  <input className="gx-input" style={{ width: 160 }} placeholder="Folder (optional)" value={urlFolder} onChange={(e) => setUrlFolder(e.target.value)} />
                </div>
                <p className="muted" style={{ fontSize: "0.76rem" }}>
                  Private/localhost addresses are blocked. Public YouTube links inspect caption tracks cleanly.
                </p>
                <div className="row" style={{ justifyContent: "flex-end" }}>
                  <button type="button" className="gx-btn gx-btn-primary" disabled={busy || !urlInput.trim()} onClick={addUrlSource}>
                    <Globe className="h-3.5 w-3.5" /> {busy ? "Fetching…" : "Fetch & Extract"}
                  </button>
                </div>
              </div>
            )}

            {addTab === "sessions" && (
              <div className="stack" style={{ gap: 10 }}>
                <input
                  className="gx-input"
                  placeholder="Search past Absorb, Brainstorm, Forge, Story, Simulation, or Vault items…"
                  value={sessionQuery}
                  onChange={(e) => setSessionQuery(e.target.value)}
                />
                <div className="stack" style={{ maxHeight: 260, overflowY: "auto", gap: 6 }}>
                  {candidates.length === 0 ? (
                    <p className="muted" style={{ fontSize: "0.8rem" }}>
                      No matching previous sessions found.
                    </p>
                  ) : (
                    candidates.map((c) => {
                      const key = `${c.kind}:${c.id}`;
                      const checked = Boolean(pickedRefs[key]);
                      return (
                        <button
                          key={key}
                          type="button"
                          className={`gx-source-card ${checked ? "is-active" : ""}`}
                          style={{ textAlign: "left" }}
                          onClick={() =>
                            setPickedRefs((prev) => {
                              const next = { ...prev };
                              if (next[key]) delete next[key];
                              else next[key] = c;
                              return next;
                            })
                          }
                        >
                          <div className="row" style={{ justifyContent: "space-between" }}>
                            <strong style={{ fontSize: "0.84rem" }}>{c.title}</strong>
                            <span className="gx-pill" style={{ fontSize: "0.68rem" }}>{c.subtitle}</span>
                          </div>
                          <p className="muted" style={{ fontSize: "0.75rem", marginTop: 3 }}>{c.snippet}</p>
                        </button>
                      );
                    })
                  )}
                </div>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <span className="muted" style={{ fontSize: "0.78rem" }}>
                    Imports clean structured summary snapshots (never raw chat transcripts).
                  </span>
                  <button
                    type="button"
                    className="gx-btn gx-btn-primary"
                    disabled={busy || Object.keys(pickedRefs).length === 0}
                    onClick={importSelectedSessions}
                  >
                    {busy ? "Importing…" : `Import Selected (${Object.keys(pickedRefs).length})`}
                  </button>
                </div>
              </div>
            )}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
