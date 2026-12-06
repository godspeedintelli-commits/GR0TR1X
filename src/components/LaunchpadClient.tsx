"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  Archive,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  Globe,
  LoaderCircle,
  Network,
  Plus,
  Search,
  Sparkles,
  StickyNote,
  Upload,
} from "lucide-react";
import CommandPalette from "@/components/CommandPalette";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import {
  BlurText,
  ElasticMeshBackdrop,
  GlareHover,
  LatticeLoader,
  SpotlightTiltCard,
  SwarmCursor,
} from "@/components/reactbits";
import { api, relative } from "@/lib/client";
import { MOTION_EASE, useReducedMotion } from "@/lib/motion";
import type {
  MemoryItem,
  MemoryRef,
  NotebookRecord,
  SharedBrainSourceNode,
  SharedBrainTree,
  SharedBrainWorkspaceBranch,
} from "@/lib/types";

function sourceIcon(kind: SharedBrainSourceNode["kind"]) {
  if (kind === "url" || kind === "youtube") return <Globe size={14} />;
  if (kind === "note") return <StickyNote size={14} />;
  if (kind === "session-summary") return <GitBranch size={14} />;
  return <FileText size={14} />;
}

function refKey(ref: MemoryRef) {
  return `${ref.kind}:${ref.id}`;
}

export default function LaunchpadClient() {
  const router = useRouter();
  const reduced = useReducedMotion();

  const [tree, setTree] = useState<SharedBrainTree | null>(null);
  const [notebooks, setNotebooks] = useState<NotebookRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [transitionLabel, setTransitionLabel] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"recent" | "sources" | "alpha">("recent");
  const [showArchived, setShowArchived] = useState(false);
  const [expandedWorkspaces, setExpandedWorkspaces] = useState<Record<string, boolean>>({});
  const [selectedRefs, setSelectedRefs] = useState<MemoryRef[]>([]);
  const branchSectionRef = useRef<HTMLElement | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [branchData, nbData] = await Promise.all([
        api<SharedBrainTree>("brain", { action: "branches" }),
        api<{ notebooks: NotebookRecord[] }>("notebooks", {
          action: "list",
          query: { includeArchived: "1" },
        }),
      ]);
      setTree(branchData);
      setNotebooks(nbData.notebooks ?? []);
      setExpandedWorkspaces((prev) => {
        if (Object.keys(prev).length > 0) return prev;
        const next: Record<string, boolean> = {};
        for (const ws of branchData.workspaces.filter((w) => !w.archived).slice(0, 3)) {
          next[ws.id] = true;
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading workspace branches.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const selectedSet = useMemo(() => new Set(selectedRefs.map(refKey)), [selectedRefs]);
  const needle = query.trim().toLowerCase();

  const filteredWorkspaces = useMemo<SharedBrainWorkspaceBranch[]>(() => {
    if (!tree) return [];
    let list = tree.workspaces.filter((w) => (showArchived ? true : !w.archived));
    if (needle) {
      list = list.filter((w) => {
        if (w.title.toLowerCase().includes(needle) || w.description.toLowerCase().includes(needle)) return true;
        if (w.sources.some((s) => `${s.displayName} ${s.folder} ${s.labels.join(" ")}`.toLowerCase().includes(needle))) return true;
        if (w.canvases.some((c) => c.title.toLowerCase().includes(needle))) return true;
        if (w.stories.some((st) => st.title.toLowerCase().includes(needle))) return true;
        return false;
      });
    }
    if (sortBy === "sources") {
      list = [...list].sort((a, b) => b.sourceCount - a.sourceCount || b.updatedAt.localeCompare(a.updatedAt));
    } else if (sortBy === "alpha") {
      list = [...list].sort((a, b) => a.title.localeCompare(b.title));
    } else {
      list = [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    return list;
  }, [tree, showArchived, needle, sortBy]);

  const filteredSessions = useMemo<MemoryItem[]>(() => {
    if (!tree) return [];
    let list = tree.memory.filter(
      (item) =>
        (item.kind === "absorb" || item.kind === "brainstorm" || item.kind === "forge") &&
        (!needle || `${item.title} ${item.subtitle} ${item.snippet}`.toLowerCase().includes(needle)),
    );
    if (sortBy === "alpha") {
      list = [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    return list;
  }, [tree, needle, sortBy]);

  const totalSessionCount = useMemo(() => {
    if (!tree) return 0;
    const memorySessions = tree.memory.filter(
      (m) => m.kind === "absorb" || m.kind === "brainstorm" || m.kind === "forge",
    ).length;
    return memorySessions + tree.summary.canvases + tree.summary.stories + tree.summary.debates;
  }, [tree]);

  const toggleRef = (item: MemoryItem) => {
    const key = refKey(item);
    setError("");
    if (selectedSet.has(key)) {
      setSelectedRefs((prev) => prev.filter((r) => refKey(r) !== key));
      return;
    }
    const max = tree?.maxImports ?? 5;
    if (selectedRefs.length >= max) {
      setError(`Select up to ${max} sessions when seeding a new workspace.`);
      return;
    }
    setSelectedRefs((prev) => [...prev, { kind: item.kind, id: item.id }]);
  };

  const navigateWithLoading = (href: string, label: string) => {
    setTransitionLabel(label);
    router.push(href);
  };

  const launchWorkspace = async (mode: "blank" | "sources" | "context") => {
    setError("");
    setTransitionLabel(
      mode === "sources"
        ? "Preparing your workspace & source library…"
        : mode === "context"
          ? "Seeding workspace with selected sessions…"
          : "Opening your blank workspace…",
    );
    try {
      const title =
        mode === "context"
          ? "Session Workspace"
          : mode === "sources"
            ? "Research Workspace"
            : "Untitled Workspace";
      const created = await api<{ notebook: NotebookRecord }>("notebooks", {
        method: "POST",
        action: "create",
        body: { title },
      });
      const nbId = created.notebook.id;
      if (mode === "context" && selectedRefs.length > 0) {
        await api("sources", {
          method: "POST",
          action: "import-sessions",
          body: {
            notebookId: nbId,
            refs: selectedRefs,
            folder: "Shared Brain",
          },
        });
      }
      router.push(
        mode === "sources"
          ? `/workspaces/${encodeURIComponent(nbId)}?addSources=1`
          : `/workspaces/${encodeURIComponent(nbId)}`,
      );
    } catch (err) {
      setTransitionLabel(null);
      setError(err instanceof Error ? err.message : "Could not open workspace.");
    }
  };

  const openExistingWorkspace = (wsId: string, wsTitle: string) => {
    navigateWithLoading(`/workspaces/${encodeURIComponent(wsId)}`, `Opening ${wsTitle}…`);
  };

  const focusWorkspaceBranches = () => {
    if (tree) {
      setExpandedWorkspaces((prev) => {
        const next = { ...prev };
        for (const ws of tree.workspaces) {
          if (!ws.archived) next[ws.id] = true;
        }
        return next;
      });
    }
    requestAnimationFrame(() => {
      branchSectionRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    });
  };

  const toggleWorkspace = (id: string) => {
    setExpandedWorkspaces((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  if (transitionLabel) {
    return (
      <div className="gx-start-loading-screen" role="status" aria-live="polite" data-testid="start-loading-screen">
        <SwarmCursor />
        <ElasticMeshBackdrop />
        <motion.div
          initial={reduced ? false : { opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.2, ease: MOTION_EASE.editorial }}
          className="gx-start-loading-card"
        >
          <div className="gx-start-wordmark" aria-label="gr0tr1x">
            <span className="gx-start-wordmark-badge" aria-hidden="true">
              ✳
            </span>
            <span>
              gr0tr1x<em>.</em>
            </span>
          </div>
          <LatticeLoader label={transitionLabel} />
          <p className="text-xs text-[var(--muted)]">Loading workspace environment…</p>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="gx-start-shell">
      <SwarmCursor />
      <ElasticMeshBackdrop />

      {/* Minimal Top Header — Zero Sidebar & Zero Other Modules */}
      <header className="gx-start-top">
        <div className="gx-start-wordmark" aria-label="gr0tr1x">
          <span className="gx-start-wordmark-badge" aria-hidden="true">
            ✳
          </span>
          <span>
            gr0tr1x<em>.</em>
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            className="gx-start-cmdk"
            onClick={() => navigateWithLoading("/workspaces", "Opening Workspace Manager…")}
          >
            <FolderOpen size={13} />
            <span>Workspaces</span>
          </button>
          <button
            type="button"
            className="gx-start-cmdk"
            onClick={() => setPaletteOpen(true)}
            title="Switch or search workspaces"
          >
            <span>Switch</span>
            <kbd>Ctrl K</kbd>
          </button>
        </div>
      </header>

      <main className="gx-start-container">
        <section className="gx-start-hero-head">
          <motion.h1
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.36, ease: MOTION_EASE.editorial }}
            className="gx-start-title"
          >
            <BlurText text="What are we working on today?" />
          </motion.h1>

          <motion.p
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.4, delay: reduced ? 0 : 0.06, ease: MOTION_EASE.editorial }}
            className="gx-start-subtitle"
          >
            Start a blank workspace, add sources, or continue from your workspace branch and sessions.
          </motion.p>
        </section>

        {/* The 3 Primary Choices */}
        <section className="gx-genesis-triad" role="region" aria-label="Start choices">
          <SpotlightTiltCard className="rounded-xl h-full" accentColor="rgba(255, 255, 255, 0.09)" maxTilt={2.4}>
            <GlareHover glareOpacity={0.05} className="h-full rounded-xl">
              <button
                type="button"
                className="gx-genesis-launch-card"
                onClick={() => void launchWorkspace("blank")}
                data-testid="start-blank"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="gx-genesis-launch-icon" aria-hidden="true">
                    <Plus size={18} />
                  </span>
                </div>
                <div>
                  <h2>Start Blank</h2>
                  <p>Start with an empty workspace and explore your ideas.</p>
                </div>
                <div className="gx-genesis-launch-foot">
                  <span>Enter workspace</span>
                  <ArrowRight size={14} className="gx-genesis-launch-arrow" />
                </div>
              </button>
            </GlareHover>
          </SpotlightTiltCard>

          <SpotlightTiltCard className="rounded-xl h-full" accentColor="rgba(45, 212, 191, 0.14)" maxTilt={2.4}>
            <GlareHover glareOpacity={0.06} className="h-full rounded-xl">
              <button
                type="button"
                className="gx-genesis-launch-card"
                onClick={() => void launchWorkspace("sources")}
                data-testid="start-add-sources"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="gx-genesis-launch-icon" aria-hidden="true">
                    <Upload size={18} />
                  </span>
                </div>
                <div>
                  <h2>Add Sources</h2>
                  <p>Bring documents, notes, research and previous session summaries into a new workspace.</p>
                </div>
                <div className="gx-genesis-launch-foot">
                  <span>Open source library</span>
                  <ArrowRight size={14} className="gx-genesis-launch-arrow" />
                </div>
              </button>
            </GlareHover>
          </SpotlightTiltCard>

          <SpotlightTiltCard className="rounded-xl h-full" accentColor="rgba(96, 165, 250, 0.14)" maxTilt={2.4}>
            <GlareHover glareOpacity={0.06} className="h-full rounded-xl">
              <button
                type="button"
                className="gx-genesis-launch-card is-active"
                onClick={focusWorkspaceBranches}
                data-testid="start-workspace-branch"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="gx-genesis-launch-icon" aria-hidden="true">
                    <GitBranch size={18} />
                  </span>
                </div>
                <div>
                  <h2>Workspace Branch &amp; Sessions</h2>
                  <p>Browse workspace source trees, linked canvases, stories, and recorded sessions.</p>
                </div>
                <div className="gx-genesis-launch-foot">
                  <span>
                    {tree
                      ? `${tree.summary.workspaces} workspace${tree.summary.workspaces === 1 ? "" : "s"} · ${totalSessionCount} session${totalSessionCount === 1 ? "" : "s"}`
                      : "Show branches & sessions"}
                  </span>
                  <ArrowRight size={14} className="gx-genesis-launch-arrow" />
                </div>
              </button>
            </GlareHover>
          </SpotlightTiltCard>
        </section>

        {error && <div className="gx-error" role="alert">{error}</div>}

        {/* Workspace Branch & Sessions Shown Directly on Start */}
        <section
          ref={branchSectionRef}
          id="gx-start-workspace-branches"
          className="gx-genesis-section"
          aria-label="Workspace Branch and Sessions"
        >
          <div className="gx-genesis-section-head">
            <div>
              <h2>Workspace Branch &amp; Sessions</h2>
              <p className="tabular-nums">
                {tree
                  ? `${filteredWorkspaces.length} workspace${filteredWorkspaces.length === 1 ? "" : "s"} · ${filteredSessions.length} recorded session${filteredSessions.length === 1 ? "" : "s"} · ${tree.summary.workspaceSources} source${tree.summary.workspaceSources === 1 ? "" : "s"}`
                  : "Loading your workspace branches and sessions…"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectedRefs.length > 0 && (
                <button
                  type="button"
                  className="gx-btn gx-btn-primary gx-btn-sm whitespace-nowrap shrink-0"
                  onClick={() => void launchWorkspace("context")}
                >
                  <Sparkles size={13} />
                  Launch Workspace with {selectedRefs.length} Session{selectedRefs.length === 1 ? "" : "s"}
                </button>
              )}
              <button
                type="button"
                onClick={() => navigateWithLoading("/workspaces", "Opening Workspace Manager…")}
                className="gx-btn gx-btn-ghost gx-btn-sm whitespace-nowrap shrink-0"
              >
                <FolderOpen size={13} /> Manage All Workspaces
              </button>
            </div>
          </div>

          <div className="gx-genesis-controls mb-4">
            <label className="gx-genesis-search">
              <Search size={14} className="text-[var(--muted)] shrink-0" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter workspaces, folders, sources, canvases, or sessions…"
                aria-label="Filter workspace branches and sessions"
              />
            </label>

            <div className="w-[172px] shrink-0">
              <AnimatedSelect
                value={sortBy}
                onValueChange={(v) => setSortBy(v as "recent" | "sources" | "alpha")}
                ariaLabel="Sort workspaces"
                size="sm"
                options={[
                  { value: "recent", label: "Recently updated" },
                  { value: "sources", label: "Most sources" },
                  { value: "alpha", label: "Alphabetical" },
                ]}
              />
            </div>

            <button
              type="button"
              aria-pressed={showArchived}
              onClick={() => setShowArchived((v) => !v)}
              className={`gx-btn gx-btn-ghost gx-btn-sm whitespace-nowrap shrink-0 ${showArchived ? "border-[var(--accent)] text-[var(--accent)]" : ""}`}
            >
              <Archive size={13} />
              {showArchived ? "Showing archived" : "Show archived"}
            </button>
          </div>

          {loading && !tree ? (
            <div className="gx-boot py-10">
              <LatticeLoader label="Loading workspace branches & sessions…" />
            </div>
          ) : (
            <div className="stack gap-4">
              {filteredWorkspaces.length === 0 ? (
                <div className="gx-genesis-empty">
                  {needle
                    ? "No workspaces or sources match your search."
                    : "No active workspaces yet. Choose Start Blank or Add Sources above to create one."}
                </div>
              ) : (
                <div className="stack">
                  {filteredWorkspaces.map((ws) => {
                    const expanded = Boolean(expandedWorkspaces[ws.id] || needle);
                    const folderMap = new Map<string, SharedBrainSourceNode[]>();
                    for (const src of ws.sources) {
                      const folderName = src.folder?.trim() || "Root";
                      const list = folderMap.get(folderName) ?? [];
                      list.push(src);
                      folderMap.set(folderName, list);
                    }
                    const folders = [...folderMap.entries()];

                    return (
                      <article key={ws.id} className="gx-genesis-ws-card">
                        <div className="gx-genesis-ws-head">
                          <button
                            type="button"
                            className="gx-genesis-ws-toggle"
                            aria-expanded={expanded}
                            onClick={() => toggleWorkspace(ws.id)}
                          >
                            {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                            <FolderOpen size={15} className="text-[var(--accent)] shrink-0" />
                            <span className="min-w-0 text-left">
                              <b className="block truncate text-sm text-[var(--text)]">{ws.title}</b>
                              <span className="block text-xs text-[var(--muted)] truncate tabular-nums">
                                {ws.sourceCount} source{ws.sourceCount === 1 ? "" : "s"} ·{" "}
                                {ws.selectedSourceCount} grounded · {ws.canvases.length + ws.stories.length} linked session
                                {ws.canvases.length + ws.stories.length === 1 ? "" : "s"} · updated {relative(ws.updatedAt)}
                                {ws.archived ? " · archived" : ""}
                              </span>
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openExistingWorkspace(ws.id, ws.title)}
                            className="gx-btn gx-btn-ghost gx-btn-sm whitespace-nowrap shrink-0"
                            data-testid={`open-workspace-${ws.id}`}
                          >
                            Open Workspace <ArrowRight size={13} />
                          </button>
                        </div>

                        {expanded && (
                          <div className="gx-genesis-ws-body">
                            {ws.description && (
                              <p className="text-xs text-[var(--muted)] mb-2">{ws.description}</p>
                            )}

                            {folders.length === 0 && ws.canvases.length === 0 && ws.stories.length === 0 ? (
                              <p className="text-xs text-[var(--muted)] py-1">
                                Blank workspace — no attached sources, canvases, or stories yet.
                              </p>
                            ) : (
                              <div className="stack">
                                {folders.map(([folderName, srcs]) => (
                                  <div key={folderName} className="gx-genesis-folder">
                                    <div className="gx-genesis-folder-label">
                                      <Folder size={13} />
                                      <span>{folderName}</span>
                                      <small>{srcs.length}</small>
                                    </div>
                                    <ul className="gx-genesis-source-list">
                                      {srcs.map((src) => (
                                        <li key={src.id} className="gx-genesis-source-row">
                                          <span className="text-[var(--muted)] shrink-0">{sourceIcon(src.kind)}</span>
                                          <div className="min-w-0 flex-1">
                                            <b className="block text-xs font-medium text-[var(--text)] truncate">
                                              {src.displayName}
                                            </b>
                                            <span className="block text-[11px] text-[var(--muted)] truncate tabular-nums">
                                              {src.kind} · {src.extractionStatus} · {src.chunkCount} chunk{src.chunkCount === 1 ? "" : "s"} ·{" "}
                                              {src.charCount.toLocaleString()} chars · {src.selected ? "selected" : "unselected"}
                                            </span>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => openExistingWorkspace(ws.id, ws.title)}
                                            className="text-[11px] text-[var(--muted)] hover:text-[var(--accent)] whitespace-nowrap shrink-0"
                                          >
                                            Open →
                                          </button>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                ))}

                                {(ws.canvases.length > 0 || ws.stories.length > 0) && (
                                  <div className="gx-genesis-folder">
                                    <div className="gx-genesis-folder-label">
                                      <GitBranch size={13} />
                                      <span>Workspace Sessions (Canvases &amp; Stories)</span>
                                      <small>{ws.canvases.length + ws.stories.length}</small>
                                    </div>
                                    <ul className="gx-genesis-source-list">
                                      {ws.canvases.map((c) => (
                                        <li key={c.id} className="gx-genesis-source-row">
                                          <Network size={14} className="text-[var(--muted)] shrink-0" />
                                          <div className="min-w-0 flex-1">
                                            <b className="block text-xs font-medium text-[var(--text)] truncate">{c.title}</b>
                                            <span className="block text-[11px] text-[var(--muted)] tabular-nums">
                                              Thinking Canvas · {c.nodeCount} nodes · {c.edgeCount} edges · {relative(c.updatedAt)}
                                            </span>
                                          </div>
                                        </li>
                                      ))}
                                      {ws.stories.map((st) => (
                                        <li key={st.id} className="gx-genesis-source-row">
                                          <Compass size={14} className="text-[var(--muted)] shrink-0" />
                                          <div className="min-w-0 flex-1">
                                            <b className="block text-xs font-medium text-[var(--text)] truncate">{st.title}</b>
                                            <span className="block text-[11px] text-[var(--muted)] tabular-nums">
                                              Story · {st.genre} · {st.status} · {st.chaptersCount} chapters · {relative(st.updatedAt)}
                                            </span>
                                          </div>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              {filteredSessions.length > 0 && (
                <div className="pt-4 border-t border-[var(--line-soft)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <span className="text-xs font-semibold text-[var(--text-soft)]">
                      Recorded Sessions ({filteredSessions.length})
                    </span>
                    <span className="text-[11px] text-[var(--muted)]">
                      Select sessions to launch a workspace seeded with their context
                    </span>
                  </div>
                  <div className="gx-genesis-mem-grid">
                    {filteredSessions.map((item) => {
                      const key = refKey(item);
                      const checked = selectedSet.has(key);

                      return (
                        <div key={key} className={`gx-genesis-mem-card ${checked ? "is-selected" : ""}`}>
                          <div className="flex items-start gap-2.5 min-w-0">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={checked}
                              aria-label={`Select session ${item.title} for new workspace`}
                              onClick={() => toggleRef(item)}
                              className={`gx-genesis-check ${checked ? "is-checked" : ""}`}
                            >
                              {checked && <Check size={12} />}
                            </button>
                            <div className="min-w-0 flex-1">
                              <b className="block text-xs font-semibold text-[var(--text)] truncate">{item.title}</b>
                              <span className="block text-[11px] text-[var(--muted)] truncate mt-0.5">
                                {item.subtitle} · {relative(item.updatedAt)}
                              </span>
                              {item.snippet && (
                                <p className="text-xs text-[var(--text-soft)] mt-1.5 line-clamp-2 leading-relaxed">
                                  {item.snippet}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      <footer className="gx-start-foot" aria-hidden="true" />

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        notebooks={notebooks}
        activeNotebookId={null}
        hideModules
        onSwitchNotebook={(id) => {
          const match = notebooks.find((n) => n.id === id);
          openExistingWorkspace(id, match?.title ?? "Workspace");
        }}
        onCreateNotebook={(mode) => void launchWorkspace(mode)}
      />
    </div>
  );
}
