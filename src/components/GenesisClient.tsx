"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  Archive,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Eye,
  FileText,
  FlaskConical,
  Folder,
  FolderOpen,
  GitBranch,
  Globe,
  Layers,
  Lightbulb,
  LoaderCircle,
  Network,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Swords,
  Target,
  Upload,
} from "lucide-react";
import Shell from "@/components/Shell";
import GenesisGraphs from "@/components/GenesisGraphs";
import SharedBrainDiagram, { type BranchFilter } from "@/components/SharedBrainDiagram";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { LatticeLoader } from "@/components/reactbits";
import { api, relative } from "@/lib/client";
import { MOTION_EASE, useReducedMotion } from "@/lib/motion";
import type {
  ImportedSource,
  MemoryItem,
  MemoryRef,
  NotebookRecord,
  SharedBrainSourceNode,
  SharedBrainTree,
  SharedBrainWorkspaceBranch,
} from "@/lib/types";

type DashboardData = {
  goals: { id: string; title: string; status: string }[];
  dueReviews: number;
  recent: { id: string; type: string; label: string; createdAt: string }[];
  recommendations: { title: string; reason: string; href: string; kind: string }[];
  stats: { concepts: number; strong: number; known: number; weak: number };
};

const BRANCH_TABS: { id: BranchFilter; label: string }[] = [
  { id: "all", label: "All Branches" },
  { id: "workspaces", label: "Workspaces & Sessions" },
  { id: "simulation", label: "Simulations" },
  { id: "vault", label: "Knowledge Vault" },
  { id: "inquiry", label: "Canvases & Debates" },
  { id: "knowledge", label: "Knowledge Graph & Goals" },
];

type GenesisMemoryKind = "simulation" | "vault";

const MEMORY_BRANCH_META: Record<
  GenesisMemoryKind,
  { label: string; emptyCopy: string; hrefFor: (id: string) => string; icon: typeof FlaskConical }
> = {
  simulation: {
    label: "Simulation Studio Models",
    emptyCopy: "No generated simulations saved yet.",
    hrefFor: (id) => `/sim?id=${encodeURIComponent(id)}`,
    icon: FlaskConical,
  },
  vault: {
    label: "Knowledge Vault",
    emptyCopy: "No discoveries or notes saved in Knowledge Vault yet.",
    hrefFor: () => "/vault",
    icon: Lightbulb,
  },
};

const MEMORY_ORDER: GenesisMemoryKind[] = ["simulation", "vault"];

function sourceIcon(kind: SharedBrainSourceNode["kind"]) {
  if (kind === "url" || kind === "youtube") return <Globe size={14} />;
  if (kind === "note") return <StickyNote size={14} />;
  if (kind === "session-summary") return <GitBranch size={14} />;
  return <FileText size={14} />;
}

function refKey(ref: MemoryRef) {
  return `${ref.kind}:${ref.id}`;
}

export default function GenesisClient() {
  const router = useRouter();
  const reduced = useReducedMotion();

  const [tree, setTree] = useState<SharedBrainTree | null>(null);
  const [dash, setDash] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Explorer filters
  const [activeBranch, setActiveBranch] = useState<BranchFilter>("all");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"recent" | "sources" | "alpha">("recent");
  const [showArchived, setShowArchived] = useState(false);
  const [expandedWorkspaces, setExpandedWorkspaces] = useState<Record<string, boolean>>({});

  // Shared Brain composer selection
  const [selectedRefs, setSelectedRefs] = useState<MemoryRef[]>([]);
  const [previewSources, setPreviewSources] = useState<ImportedSource[]>([]);
  const [previewChars, setPreviewChars] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [showDigests, setShowDigests] = useState(true);
  const [launchTitle, setLaunchTitle] = useState("");
  const [launching, setLaunching] = useState<"blank" | "sources" | "context" | null>(null);
  const [trayError, setTrayError] = useState("");
  const branchesRef = useRef<HTMLElement | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [branchData, dashData] = await Promise.all([
        api<SharedBrainTree>("brain", { action: "branches" }),
        api<DashboardData>("dashboard"),
      ]);
      setTree(branchData);
      setDash(dashData);
      setExpandedWorkspaces((prev) => {
        if (Object.keys(prev).length > 0) return prev;
        const next: Record<string, boolean> = {};
        for (const ws of branchData.workspaces.filter((w) => !w.archived).slice(0, 3)) {
          next[ws.id] = true;
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading Genesis analytics & Shared Brain.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedRefs.length) {
      setPreviewSources([]);
      setPreviewChars(0);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    setTrayError("");
    api<{ sources: ImportedSource[]; characters: number }>("brain", {
      method: "POST",
      action: "preview",
      body: { refs: selectedRefs },
    })
      .then((res) => {
        if (cancelled) return;
        setPreviewSources(res.sources ?? []);
        setPreviewChars(res.characters ?? 0);
      })
      .catch((err) => {
        if (!cancelled) setTrayError(err instanceof Error ? err.message : "Could not preview selection.");
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedRefs]);

  const selectedSet = useMemo(() => new Set(selectedRefs.map(refKey)), [selectedRefs]);

  // Reverse index: which workspaces imported a given Shared Brain item
  const importedByMap = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!tree) return map;
    for (const ws of tree.workspaces) {
      for (const src of ws.sources) {
        if (src.importedRef?.kind && src.importedRef?.id) {
          const key = `${src.importedRef.kind}:${src.importedRef.id}`;
          const list = map.get(key) ?? [];
          if (!list.includes(ws.title)) list.push(ws.title);
          map.set(key, list);
        }
      }
    }
    return map;
  }, [tree]);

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

  const filteredMemoryByKind = useMemo(() => {
    const out: Record<GenesisMemoryKind, MemoryItem[]> = {
      simulation: [],
      vault: [],
    };
    if (!tree) return out;
    for (const item of tree.memory) {
      if (item.kind !== "simulation" && item.kind !== "vault") continue;
      if (needle && !`${item.title} ${item.subtitle} ${item.snippet}`.toLowerCase().includes(needle)) continue;
      out[item.kind].push(item);
    }
    if (sortBy === "alpha") {
      for (const kind of MEMORY_ORDER) {
        out[kind].sort((a, b) => a.title.localeCompare(b.title));
      }
    }
    return out;
  }, [tree, needle, sortBy]);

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

  const filteredOrphanCanvases = useMemo(() => {
    if (!tree) return [];
    return tree.orphanCanvases.filter((c) => !needle || c.title.toLowerCase().includes(needle));
  }, [tree, needle]);

  const filteredOrphanStories = useMemo(() => {
    if (!tree) return [];
    return tree.orphanStories.filter((s) => !needle || `${s.title} ${s.genre}`.toLowerCase().includes(needle));
  }, [tree, needle]);

  const filteredDebates = useMemo(() => {
    if (!tree) return [];
    return tree.debates.filter((d) => !needle || `${d.topic}`.toLowerCase().includes(needle));
  }, [tree, needle]);

  const filteredNodes = useMemo(() => {
    if (!tree) return [];
    return tree.knowledge.nodes.filter(
      (n) => !needle || `${n.name} ${n.domain} ${n.status}`.toLowerCase().includes(needle),
    );
  }, [tree, needle]);

  const filteredGoals = useMemo(() => {
    if (!tree) return [];
    return tree.knowledge.goals.filter(
      (g) => !needle || `${g.title} ${g.ambition}`.toLowerCase().includes(needle),
    );
  }, [tree, needle]);

  // Keep Genesis recommendations strictly free of /absorb, /brainstorm, /forge links
  const nonModuleRecommendations = useMemo(() => {
    if (!dash) return [];
    return dash.recommendations.filter(
      (r) =>
        !r.href.startsWith("/absorb") &&
        !r.href.startsWith("/brainstorm") &&
        !r.href.startsWith("/forge"),
    );
  }, [dash]);

  const toggleRef = (item: MemoryItem) => {
    const key = refKey(item);
    setTrayError("");
    if (selectedSet.has(key)) {
      setSelectedRefs((prev) => prev.filter((r) => refKey(r) !== key));
      return;
    }
    const max = tree?.maxImports ?? 5;
    if (selectedRefs.length >= max) {
      setTrayError(`Select up to ${max} Shared Brain items per workspace launch so context stays focused.`);
      return;
    }
    setSelectedRefs((prev) => [...prev, { kind: item.kind, id: item.id }]);
  };

  const launchWorkspace = async (mode: "blank" | "sources" | "context") => {
    setLaunching(mode);
    setTrayError("");
    try {
      const firstSelected = previewSources[0];
      const title =
        mode === "context"
          ? launchTitle.trim() || (firstSelected ? `${firstSelected.title} · Shared Brain` : "Shared Brain Workspace")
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
      const msg = err instanceof Error ? err.message : "Could not launch workspace.";
      if (mode === "context") setTrayError(msg);
      else setError(msg);
      setLaunching(null);
    }
  };

  const toggleWorkspace = (id: string) => {
    setExpandedWorkspaces((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const extractedEquations = useMemo(
    () =>
      previewSources.flatMap((src) =>
        src.equations.map((eq) => ({ ...eq, fromTitle: src.title })),
      ),
    [previewSources],
  );

  const showSection = (branch: Exclude<BranchFilter, "all">) =>
    activeBranch === "all" || activeBranch === branch;

  return (
    <Shell env="genesis" title="Genesis" subtitle="Analytics, Knowledge Graph & Shared Brain">
      <div className="gx-page gx-genesis-page">
        {/* ── Hero & Top Statistics Strip ────────────────────────────────── */}
        <section className="gx-genesis-hero">
          <div className="gx-genesis-hero-top">
            <div className="min-w-0">
              <span className="gx-eyebrow">CONTROL ROOM · GRAPHS & SHARED BRAIN</span>
              <h1 className="gx-genesis-title">Genesis</h1>
              <p className="gx-genesis-sub">
                Live mastery telemetry, Knowledge Graph topology, activity & retention statistics, and
                your Shared Brain source branches. Use the sidebar anytime to enter Absorb, Brainstorm, or Forge.
              </p>
            </div>
            <div className="gx-genesis-actions">
              <Link href="/workspaces" className="gx-btn gx-btn-primary whitespace-nowrap shrink-0">
                <FolderOpen size={14} /> Workspace Manager
              </Link>
              <Link href="/" className="gx-btn gx-btn-ghost whitespace-nowrap shrink-0">
                Launchpad <ArrowRight size={14} />
              </Link>
            </div>
          </div>

          {tree && (
            <div className="gx-genesis-metrics">
              <div className="gx-genesis-metric">
                <span>Workspaces & Sources</span>
                <b>{tree.summary.workspaceSources}</b>
                <small>
                  {tree.summary.workspaces} active · {tree.summary.selectedSources} grounded · {tree.summary.archivedWorkspaces} archived
                </small>
              </div>
              <div className="gx-genesis-metric">
                <span>Knowledge Mastery</span>
                <b>{Math.round(tree.analytics.avgStrength * 100)}%</b>
                <small>
                  {tree.summary.concepts} concepts · {tree.analytics.masteryDistribution.strong} strong · {tree.summary.edges} links
                </small>
              </div>
              <div className="gx-genesis-metric">
                <span>Verified Evidence Accuracy</span>
                <b>{Math.round(tree.analytics.evidenceSummary.accuracyRate * 100)}%</b>
                <small>
                  {tree.analytics.evidenceSummary.correct} / {tree.analytics.evidenceSummary.verified} verified · {tree.analytics.evidenceSummary.total} logged
                </small>
              </div>
              <div className="gx-genesis-metric">
                <span>Retention & Agent Telemetry</span>
                <b>{tree.summary.dueReviews}</b>
                <small>
                  due reviews · {tree.analytics.reviewReadiness.avgEase ? `ease ${tree.analytics.reviewReadiness.avgEase} · ` : ""}
                  {tree.analytics.totalAgentRuns} agent runs
                </small>
              </div>
            </div>
          )}
        </section>

        {error && <div className="gx-error mb-4" role="alert">{error}</div>}

        {loading && !tree ? (
          <div className="gx-boot py-16">
            <LatticeLoader label="Loading Genesis graphs, statistics & Shared Brain…" />
          </div>
        ) : tree ? (
          <>
            {/* ── Analytics & Knowledge Graphs Suite ─────────────────────── */}
            <GenesisGraphs tree={tree} />

            {/* ── Interactive Shared Brain Source Branch Topology ────────── */}
            <section className="mb-6">
              <SharedBrainDiagram
                summary={tree.summary}
                activeBranch={activeBranch}
                onSelectBranch={setActiveBranch}
              />
            </section>

            {/* ── Explorer Filter & Search Controls ──────────────────────── */}
            <section className="gx-genesis-toolbar">
              <div className="gx-genesis-tabs" role="tablist" aria-label="Filter source branches">
                {BRANCH_TABS.map((tab) => {
                  const active = activeBranch === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`gx-genesis-tab whitespace-nowrap shrink-0 ${active ? "is-active" : ""}`}
                      onClick={() => setActiveBranch(tab.id)}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="gx-genesis-controls">
                <label className="gx-genesis-search">
                  <Search size={14} className="text-[var(--muted)] shrink-0" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filter workspaces, sources, folders, simulations, vault, concepts…"
                    aria-label="Search Shared Brain branches"
                  />
                </label>

                <div className="w-[172px] shrink-0">
                  <AnimatedSelect
                    value={sortBy}
                    onValueChange={(v) => setSortBy(v as "recent" | "sources" | "alpha")}
                    ariaLabel="Sort branches"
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
            </section>

            {/* ── Two-Column Split: Source Branches Left + Context Tray Right ── */}
            <div className="gx-genesis-layout">
              <div className="gx-genesis-branches">
                <AnimatePresence mode="popLayout">
                  {/* BRANCH 1: Workspace Branches & Sessions */}
                  {showSection("workspaces") && (
                    <motion.section
                      ref={branchesRef}
                      id="gx-workspace-branches"
                      key="branch-workspaces"
                      layout={!reduced}
                      initial={reduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduced ? undefined : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.2, ease: MOTION_EASE.editorial }}
                      className="gx-genesis-section"
                      data-branch="workspaces"
                    >
                      <div className="gx-genesis-section-head">
                        <div>
                          <h2>Workspace Branches &amp; Sessions</h2>
                          <p>
                            {filteredWorkspaces.length} workspace{filteredWorkspaces.length === 1 ? "" : "s"} ·{" "}
                            {filteredSessions.length} recorded session{filteredSessions.length === 1 ? "" : "s"} ·{" "}
                            sources, folders, canvases, stories, and snapshots
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Link
                            href="/workspaces"
                            className="gx-btn gx-btn-ghost gx-btn-sm whitespace-nowrap shrink-0"
                          >
                            Manage Workspaces
                          </Link>
                          <button
                            type="button"
                            className="gx-btn gx-btn-ghost gx-btn-sm whitespace-nowrap shrink-0"
                            onClick={() => void launchWorkspace("sources")}
                          >
                            <Plus size={13} /> New Workspace
                          </button>
                        </div>
                      </div>

                      {filteredWorkspaces.length === 0 ? (
                        <div className="gx-genesis-empty">
                          {needle
                            ? "No workspaces or sources match your search."
                            : "No workspaces created yet. Create a blank workspace or add sources to inspect your source tree here."}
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
                                      <span className="block text-xs text-[var(--muted)] truncate">
                                        {ws.sourceCount} source{ws.sourceCount === 1 ? "" : "s"} ·{" "}
                                        {ws.selectedSourceCount} grounded · updated {relative(ws.updatedAt)}
                                        {ws.hasCustomInstructions ? " · custom instructions" : ""}
                                        {ws.archived ? " · archived" : ""}
                                      </span>
                                    </span>
                                  </button>

                                  <Link
                                    href={`/workspaces/${encodeURIComponent(ws.id)}`}
                                    className="gx-btn gx-btn-ghost gx-btn-sm whitespace-nowrap shrink-0"
                                  >
                                    Open <ArrowRight size={13} />
                                  </Link>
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
                                                  <span className="text-[var(--muted)] shrink-0">
                                                    {sourceIcon(src.kind)}
                                                  </span>
                                                  <div className="min-w-0 flex-1">
                                                    <b className="block text-xs font-medium text-[var(--text)] truncate">
                                                      {src.displayName}
                                                    </b>
                                                    <span className="block text-[11px] text-[var(--muted)] truncate tabular-nums">
                                                      {src.kind} · {src.extractionStatus} · {src.chunkCount} chunk{src.chunkCount === 1 ? "" : "s"} ·{" "}
                                                      {src.charCount.toLocaleString()} chars · {src.selected ? "selected" : "unselected"}
                                                      {src.importedRef ? ` · snapshot v${src.version}` : ""}
                                                      {src.labels.length ? ` · ${src.labels.join(", ")}` : ""}
                                                    </span>
                                                  </div>
                                                  <Link
                                                    href={`/workspaces/${encodeURIComponent(ws.id)}`}
                                                    className="text-[11px] text-[var(--muted)] hover:text-[var(--accent)] whitespace-nowrap shrink-0"
                                                  >
                                                    Inspect
                                                  </Link>
                                                </li>
                                              ))}
                                            </ul>
                                          </div>
                                        ))}

                                        {(ws.canvases.length > 0 || ws.stories.length > 0) && (
                                          <div className="gx-genesis-folder">
                                            <div className="gx-genesis-folder-label">
                                              <Layers size={13} />
                                              <span>Linked Canvases & Stories</span>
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
                        <div className="mt-4 pt-4 border-t border-[var(--line-soft)]">
                          <div className="flex items-center justify-between gap-2 mb-2.5">
                            <span className="text-xs font-semibold text-[var(--text-soft)]">
                              Recorded Sessions ({filteredSessions.length})
                            </span>
                            <span className="text-[11px] text-[var(--muted)]">
                              Check any session to compose Shared Brain context
                            </span>
                          </div>
                          <div className="gx-genesis-mem-grid">
                            {filteredSessions.map((item) => {
                              const key = refKey(item);
                              const checked = selectedSet.has(key);
                              const importedInto = importedByMap.get(key) ?? [];

                              return (
                                <div
                                  key={key}
                                  className={`gx-genesis-mem-card ${checked ? "is-selected" : ""}`}
                                >
                                  <div className="flex items-start gap-2.5 min-w-0">
                                    <button
                                      type="button"
                                      role="checkbox"
                                      aria-checked={checked}
                                      aria-label={`Select session ${item.title} for Shared Brain context`}
                                      onClick={() => toggleRef(item)}
                                      className={`gx-genesis-check ${checked ? "is-checked" : ""}`}
                                    >
                                      {checked && <Check size={12} />}
                                    </button>
                                    <div className="min-w-0 flex-1">
                                      <b className="block text-xs font-semibold text-[var(--text)] truncate">
                                        {item.title}
                                      </b>
                                      <span className="block text-[11px] text-[var(--muted)] truncate mt-0.5">
                                        {item.subtitle} · {relative(item.updatedAt)}
                                        {importedInto.length > 0
                                          ? ` · in ${importedInto.slice(0, 2).join(", ")}${importedInto.length > 2 ? ` +${importedInto.length - 2}` : ""}`
                                          : ""}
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
                    </motion.section>
                  )}

                  {/* BRANCHES: Simulation Studio & Knowledge Vault */}
                  {MEMORY_ORDER.filter((kind) => activeBranch === "all" || activeBranch === kind).map((kind) => {
                    const meta = MEMORY_BRANCH_META[kind];
                    const Icon = meta.icon;
                    const items = filteredMemoryByKind[kind];

                    return (
                      <motion.section
                        key={`branch-${kind}`}
                        layout={!reduced}
                        initial={reduced ? false : { opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={reduced ? undefined : { opacity: 0, y: -4 }}
                        transition={{ duration: 0.2, ease: MOTION_EASE.editorial }}
                        className="gx-genesis-section"
                        data-branch={kind}
                      >
                        <div className="gx-genesis-section-head">
                          <div>
                            <h2 className="flex items-center gap-2">
                              <Icon size={16} className="text-[var(--accent)]" />
                              {meta.label}
                            </h2>
                            <p>
                              {items.length} branch item{items.length === 1 ? "" : "s"} · selectable for Shared Brain digest composition
                            </p>
                          </div>
                          <Link
                            href={kind === "vault" ? "/vault" : "/sim"}
                            className="gx-btn gx-btn-ghost gx-btn-sm whitespace-nowrap shrink-0"
                          >
                            Open {kind === "vault" ? "Vault" : "Simulation Studio"}
                          </Link>
                        </div>

                        {items.length === 0 ? (
                          <div className="gx-genesis-empty">
                            {needle ? `No ${meta.label.toLowerCase()} match your search.` : meta.emptyCopy}
                          </div>
                        ) : (
                          <div className="gx-genesis-mem-grid">
                            {items.map((item) => {
                              const key = refKey(item);
                              const checked = selectedSet.has(key);
                              const importedInto = importedByMap.get(key) ?? [];

                              return (
                                <div
                                  key={key}
                                  className={`gx-genesis-mem-card ${checked ? "is-selected" : ""}`}
                                >
                                  <div className="flex items-start gap-2.5 min-w-0">
                                    <button
                                      type="button"
                                      role="checkbox"
                                      aria-checked={checked}
                                      aria-label={`Select ${item.title} for Shared Brain context`}
                                      onClick={() => toggleRef(item)}
                                      className={`gx-genesis-check ${checked ? "is-checked" : ""}`}
                                    >
                                      {checked && <Check size={12} />}
                                    </button>

                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center justify-between gap-2">
                                        <b className="text-xs font-semibold text-[var(--text)] truncate">
                                          {item.title}
                                        </b>
                                        <Link
                                          href={meta.hrefFor(item.id)}
                                          className="text-[11px] text-[var(--muted)] hover:text-[var(--accent)] whitespace-nowrap shrink-0"
                                        >
                                          Open →
                                        </Link>
                                      </div>
                                      <span className="block text-[11px] text-[var(--muted)] truncate mt-0.5">
                                        {item.subtitle} · {relative(item.updatedAt)}
                                        {importedInto.length > 0
                                          ? ` · imported in ${importedInto.slice(0, 2).join(", ")}${importedInto.length > 2 ? ` +${importedInto.length - 2}` : ""}`
                                          : ""}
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
                        )}
                      </motion.section>
                    );
                  })}

                  {/* BRANCH: Debates, Standalone Canvases & Stories */}
                  {showSection("inquiry") && (
                    <motion.section
                      key="branch-inquiry"
                      layout={!reduced}
                      initial={reduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduced ? undefined : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.2, ease: MOTION_EASE.editorial }}
                      className="gx-genesis-section"
                      data-branch="inquiry"
                    >
                      <div className="gx-genesis-section-head">
                        <div>
                          <h2 className="flex items-center gap-2">
                            <Swords size={16} className="text-[var(--accent)]" />
                            Agent Debates, Canvases & Stories
                          </h2>
                          <p>
                            Recorded multi-agent debates, standalone thinking canvases, and investigation stories
                          </p>
                        </div>
                      </div>

                      {filteredDebates.length === 0 && filteredOrphanCanvases.length === 0 && filteredOrphanStories.length === 0 ? (
                        <div className="gx-genesis-empty">
                          No agent debates or standalone canvases/stories recorded yet.
                        </div>
                      ) : (
                        <div className="gx-genesis-mem-grid">
                          {filteredDebates.map((d) => (
                            <div key={d.id} className="gx-genesis-mem-card">
                              <b className="block text-xs font-semibold text-[var(--text)] truncate">{d.topic}</b>
                              <span className="block text-[11px] text-[var(--muted)] mt-0.5 tabular-nums">
                                Debate · {d.status} · {d.roundsCount} rounds · {d.participantsCount} agents · {relative(d.updatedAt)}
                              </span>
                            </div>
                          ))}

                          {filteredOrphanCanvases.map((c) => (
                            <div key={c.id} className="gx-genesis-mem-card">
                              <b className="block text-xs font-semibold text-[var(--text)] truncate">{c.title}</b>
                              <span className="block text-[11px] text-[var(--muted)] mt-0.5 tabular-nums">
                                Thinking Canvas · {c.nodeCount} nodes · {c.edgeCount} edges · {relative(c.updatedAt)}
                              </span>
                            </div>
                          ))}

                          {filteredOrphanStories.map((st) => (
                            <div key={st.id} className="gx-genesis-mem-card">
                              <b className="block text-xs font-semibold text-[var(--text)] truncate">{st.title}</b>
                              <span className="block text-[11px] text-[var(--muted)] mt-0.5 tabular-nums">
                                Story · {st.genre} · {st.status} · {st.chaptersCount} chapters · {relative(st.updatedAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </motion.section>
                  )}

                  {/* BRANCH: Knowledge Graph Concepts & Goals */}
                  {showSection("knowledge") && (
                    <motion.section
                      key="branch-knowledge"
                      layout={!reduced}
                      initial={reduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduced ? undefined : { opacity: 0, y: -4 }}
                      transition={{ duration: 0.2, ease: MOTION_EASE.editorial }}
                      className="gx-genesis-section"
                      data-branch="knowledge"
                    >
                      <div className="gx-genesis-section-head">
                        <div>
                          <h2 className="flex items-center gap-2">
                            <Target size={16} className="text-[var(--accent)]" />
                            Knowledge Graph & Goals
                          </h2>
                          <p className="tabular-nums">
                            {filteredNodes.length} concepts · {tree.knowledge.edgesCount} graph links ·{" "}
                            {tree.knowledge.openMisconceptions} open misconception{tree.knowledge.openMisconceptions === 1 ? "" : "s"} ·{" "}
                            {filteredGoals.length} goal{filteredGoals.length === 1 ? "" : "s"}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Link href="/goals" className="gx-btn gx-btn-ghost gx-btn-sm whitespace-nowrap shrink-0">
                            Goals
                          </Link>
                          <Link href="/portfolio" className="gx-btn gx-btn-ghost gx-btn-sm whitespace-nowrap shrink-0">
                            Portfolio
                          </Link>
                        </div>
                      </div>

                      {filteredNodes.length === 0 && filteredGoals.length === 0 ? (
                        <div className="gx-genesis-empty">
                          No concepts or goals recorded yet. Compile a goal or log evidence to grow your Knowledge Graph.
                        </div>
                      ) : (
                        <div className="stack">
                          {filteredGoals.length > 0 && (
                            <div className="gx-genesis-mem-grid">
                              {filteredGoals.map((g) => (
                                <div key={g.id} className="gx-genesis-mem-card">
                                  <div className="flex items-center justify-between gap-2">
                                    <b className="text-xs font-semibold text-[var(--text)] truncate">{g.title}</b>
                                    <Link href="/goals" className="text-[11px] text-[var(--muted)] hover:text-[var(--accent)] whitespace-nowrap shrink-0">
                                      Roadmap →
                                    </Link>
                                  </div>
                                  <span className="block text-[11px] text-[var(--muted)] mt-0.5">
                                    Goal · {g.status} · {relative(g.updatedAt)}
                                  </span>
                                  {g.ambition && (
                                    <p className="text-xs text-[var(--text-soft)] mt-1 line-clamp-2">{g.ambition}</p>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {filteredNodes.length > 0 && (
                            <div className="gx-genesis-concept-grid">
                              {filteredNodes.slice(0, 24).map((node) => (
                                <Link
                                  key={node.id}
                                  href="/portfolio"
                                  className="gx-genesis-concept-row"
                                >
                                  <div className="min-w-0 flex-1">
                                    <b className="block text-xs font-medium text-[var(--text)] truncate">{node.name}</b>
                                    <span className="block text-[11px] text-[var(--muted)] truncate">
                                      {node.domain} · {node.status}
                                      {node.needsReview ? " · needs review" : ""}
                                    </span>
                                  </div>
                                  <span className="text-xs font-mono text-[var(--accent)] tabular-nums shrink-0">
                                    {Math.round(node.strength * 100)}%
                                  </span>
                                </Link>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </motion.section>
                  )}
                </AnimatePresence>
              </div>

              {/* ── Sticky Shared Brain Context Composer ─────────────────── */}
              <aside className="gx-genesis-tray" aria-label="Shared Brain Context Composer">
                <div className="gx-genesis-tray-head">
                  <div>
                    <span className="gx-label">Shared Brain Composer</span>
                    <h3 className="text-sm font-semibold text-[var(--text)] mt-1">
                      Compose Workspace Context
                    </h3>
                  </div>
                  <span className="text-xs font-mono text-[var(--accent)] tabular-nums">
                    {selectedRefs.length} / {tree.maxImports}
                  </span>
                </div>

                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  Check up to {tree.maxImports} Sessions, Simulations, or Knowledge Vault items to inspect their
                  frozen digests, extracted equations, and launch a pre-grounded workspace.
                </p>

                {selectedRefs.length > 0 && (
                  <div className="stack">
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-soft)] tabular-nums">
                      <span className="flex items-center gap-1.5">
                        {previewLoading ? (
                          <LoaderCircle size={13} className="gx-spin text-[var(--accent)]" />
                        ) : (
                          <Eye size={13} className="text-[var(--accent)]" />
                        )}
                        {previewChars.toLocaleString()} digest chars
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="text-[11px] text-[var(--muted)] hover:text-[var(--text)]"
                          onClick={() => setShowDigests((v) => !v)}
                        >
                          {showDigests ? "Collapse" : "Inspect"}
                        </button>
                        <button
                          type="button"
                          className="text-[11px] text-[var(--muted)] hover:text-[var(--bad)]"
                          onClick={() => setSelectedRefs([])}
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    {showDigests && previewSources.length > 0 && (
                      <div className="gx-genesis-digest-list">
                        {previewSources.map((src) => (
                          <details key={`${src.kind}:${src.id}`} className="gx-genesis-digest-item">
                            <summary>
                              <span className="truncate">{src.title}</span>
                              <small>{src.kind}</small>
                            </summary>
                            <pre>{src.digest}</pre>
                          </details>
                        ))}
                      </div>
                    )}

                    {extractedEquations.length > 0 && (
                      <div className="gx-genesis-eq-box">
                        <span className="text-[11px] font-semibold text-[var(--text-soft)] block mb-1.5">
                          Equations detected in selected branches
                        </span>
                        <div className="stack">
                          {extractedEquations.slice(0, 6).map((eq, idx) => (
                            <Link
                              key={`${eq.text}-${idx}`}
                              href="/sim"
                              className="gx-genesis-eq-row"
                              title={`From ${eq.fromTitle} · ${eq.ready ? "Compiles in Simulation Studio" : "Reference expression"}`}
                            >
                              <span className="font-mono text-[11px] truncate text-[var(--text)]">
                                {eq.text}
                              </span>
                              <span className="text-[10px] text-[var(--muted)] shrink-0">
                                {eq.ready ? "runnable" : "ref"}
                              </span>
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}

                    <label className="stack gap-1">
                      <span className="text-[11px] font-semibold text-[var(--text-soft)]">
                        New workspace title
                      </span>
                      <input
                        className="gx-input-sm"
                        value={launchTitle}
                        onChange={(e) => setLaunchTitle(e.target.value)}
                        placeholder={previewSources[0] ? `${previewSources[0].title} · Workspace` : "Shared Brain Workspace"}
                      />
                    </label>

                    <button
                      type="button"
                      className="gx-btn gx-btn-primary w-full justify-center"
                      disabled={launching !== null}
                      onClick={() => void launchWorkspace("context")}
                    >
                      {launching === "context" ? (
                        <LoaderCircle size={14} className="gx-spin" />
                      ) : (
                        <Sparkles size={14} />
                      )}
                      Launch Workspace with {selectedRefs.length} Source{selectedRefs.length === 1 ? "" : "s"}
                    </button>
                  </div>
                )}

                {trayError && (
                  <div className="gx-error" role="alert">
                    {trayError}
                  </div>
                )}

                <div className="gx-genesis-tray-foot">
                  <ShieldCheck size={13} className="text-[var(--accent)] shrink-0 mt-0.5" />
                  <p className="text-[11px] text-[var(--muted)] leading-relaxed">
                    Only your own user-scoped branches are shown here.{" "}
                    <Link href="/privacy" className="text-[var(--text-soft)] underline hover:text-[var(--accent)]">
                      Inspect & export in Memory & Privacy
                    </Link>
                  </p>
                </div>
              </aside>
            </div>

            {/* ── Retention Insights & Recent Activity (Zero Module Links) ─ */}
            {dash && (
              <section className="gx-genesis-continuity">
                <div className="gx-genesis-cont-grid gx-genesis-cont-grid-2">
                  <div className="gx-genesis-panel">
                    <span className="gx-label">Retention, Goals & Diagnostics</span>
                    <div className="stack mt-3">
                      {nonModuleRecommendations.slice(0, 4).map((rec, i) => (
                        <Link key={`${rec.title}-${i}`} href={rec.href} className="gx-genesis-cont-row">
                          <Sparkles size={14} className="text-[var(--accent)] shrink-0" />
                          <div className="min-w-0 flex-1">
                            <b className="block text-xs font-semibold text-[var(--text)] truncate">{rec.title}</b>
                            <span className="block text-[11px] text-[var(--muted)] truncate">{rec.reason}</span>
                          </div>
                          <ArrowRight size={13} className="text-[var(--muted)] shrink-0" />
                        </Link>
                      ))}
                      {nonModuleRecommendations.length === 0 && (
                        <>
                          <Link href="/review" className="gx-genesis-cont-row">
                            <Sparkles size={14} className="text-[var(--accent)] shrink-0" />
                            <div className="min-w-0 flex-1">
                              <b className="block text-xs font-semibold text-[var(--text)]">Review Queue</b>
                              <span className="block text-[11px] text-[var(--muted)] tabular-nums">
                                {tree.summary.dueReviews} due concept{tree.summary.dueReviews === 1 ? "" : "s"}
                              </span>
                            </div>
                            <ArrowRight size={13} className="text-[var(--muted)] shrink-0" />
                          </Link>
                          <Link href="/assess" className="gx-genesis-cont-row">
                            <Sparkles size={14} className="text-[var(--accent)] shrink-0" />
                            <div className="min-w-0 flex-1">
                              <b className="block text-xs font-semibold text-[var(--text)]">Assessment Lab</b>
                              <span className="block text-[11px] text-[var(--muted)]">
                                Benchmark understanding with verified evidence
                              </span>
                            </div>
                            <ArrowRight size={13} className="text-[var(--muted)] shrink-0" />
                          </Link>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="gx-genesis-panel">
                    <span className="gx-label">Recent Activity Log</span>
                    <div className="stack mt-3">
                      {dash.recent.length === 0 ? (
                        <p className="text-xs text-[var(--muted)]">No recent events recorded yet.</p>
                      ) : (
                        dash.recent.slice(0, 6).map((ev) => (
                          <div key={ev.id} className="flex items-center justify-between gap-2 py-1 border-b border-[var(--line-soft)] last:border-b-0">
                            <div className="min-w-0">
                              <span className="block text-xs text-[var(--text)] truncate">{ev.label || ev.type}</span>
                              <span className="block text-[10.5px] text-[var(--muted)]">{ev.type}</span>
                            </div>
                            <span className="text-[11px] text-[var(--muted)] whitespace-nowrap shrink-0">
                              {relative(ev.createdAt)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </section>
            )}
          </>
        ) : null}
      </div>
    </Shell>
  );
}
