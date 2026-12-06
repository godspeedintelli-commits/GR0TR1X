"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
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
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  StickyNote,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import Shell from "@/components/Shell";
import WorkspaceInstructionsPanel, {
  type WorkspaceInstructionsHandle,
} from "@/components/WorkspaceInstructionsPanel";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { LatticeLoader } from "@/components/reactbits";
import { api, relative } from "@/lib/client";
import { hasCustomWorkspaceInstructions } from "@/lib/workspace-instructions";
import type {
  NotebookRecord,
  SharedBrainSourceNode,
  SharedBrainTree,
} from "@/lib/types";

function sourceIcon(kind: SharedBrainSourceNode["kind"]) {
  if (kind === "url" || kind === "youtube") return <Globe size={14} />;
  if (kind === "note") return <StickyNote size={14} />;
  if (kind === "session-summary") return <GitBranch size={14} />;
  return <FileText size={14} />;
}

export default function WorkspaceManagerClient({
  autoCreateModule,
  autoCreateProjectId,
}: {
  autoCreateModule?: string | null;
  autoCreateProjectId?: string | null;
}) {
  const router = useRouter();
  const [notebooks, setNotebooks] = useState<NotebookRecord[]>([]);
  const [tree, setTree] = useState<SharedBrainTree | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [creatingMode, setCreatingMode] = useState<"sources" | "blank" | null>(null);

  // Filters & inline workspace controls
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"active" | "archived" | "all">("active");
  const [sortBy, setSortBy] = useState<"recent" | "sources" | "alpha">("recent");
  const [expandedWorkspaces, setExpandedWorkspaces] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [instructionsTarget, setInstructionsTarget] = useState<NotebookRecord | null>(null);
  const instructionsRef = useRef<WorkspaceInstructionsHandle>(null);

  const loadWorkspaces = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [nbRes, branchRes] = await Promise.all([
        api<{ notebooks: NotebookRecord[] }>("notebooks", {
          action: "list",
          query: { includeArchived: "1" },
        }),
        api<SharedBrainTree>("brain", { action: "branches" }),
      ]);
      const list = nbRes.notebooks ?? [];
      setNotebooks(list);
      setTree(branchRes);
      setExpandedWorkspaces((prev) => {
        if (Object.keys(prev).length > 0) return prev;
        const next: Record<string, boolean> = {};
        for (const ws of list.filter((n) => !n.archived).slice(0, 3)) {
          next[ws.id] = true;
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading workspaces and branches.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (autoCreateModule && autoCreateProjectId) {
      let active = true;
      void api<{ notebook: NotebookRecord }>("notebooks", {
        method: "POST",
        action: "create",
        body: {
          title: "Project Workspace",
          activeModule: autoCreateModule,
          activeProjectId: autoCreateProjectId,
        },
      })
        .then((res) => {
          if (active && res.notebook) {
            router.replace(`/workspaces/${encodeURIComponent(res.notebook.id)}`);
          }
        })
        .catch(() => {
          if (active) void loadWorkspaces();
        });
      return () => {
        active = false;
      };
    }
    void loadWorkspaces();
  }, [autoCreateModule, autoCreateProjectId, loadWorkspaces, router]);

  const upsertNotebook = useCallback((updated: NotebookRecord) => {
    setNotebooks((prev) => {
      const exists = prev.some((n) => n.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((n) => (n.id === updated.id ? { ...n, ...updated } : n));
    });
    setInstructionsTarget((prev) => (prev && prev.id === updated.id ? { ...prev, ...updated } : prev));
  }, []);

  const createWorkspace = async (mode: "sources" | "blank") => {
    setCreatingMode(mode);
    setError("");
    try {
      const res = await api<{ notebook: NotebookRecord }>("notebooks", {
        method: "POST",
        action: "create",
        body: {
          title: mode === "sources" ? "Research Workspace" : "Untitled Workspace",
        },
      });
      if (res.notebook) {
        router.push(
          mode === "sources"
            ? `/workspaces/${encodeURIComponent(res.notebook.id)}?addSources=1`
            : `/workspaces/${encodeURIComponent(res.notebook.id)}`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create workspace.");
      setCreatingMode(null);
    }
  };

  const saveRename = async (id: string) => {
    const trimmed = editTitle.trim();
    setEditingId(null);
    if (!trimmed) return;
    try {
      const res = await api<{ notebook: NotebookRecord }>("notebooks", {
        method: "PATCH",
        action: "update",
        id,
        body: { title: trimmed },
      });
      if (res.notebook) upsertNotebook(res.notebook);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not rename workspace.");
    }
  };

  const toggleArchive = async (nb: NotebookRecord) => {
    try {
      const res = await api<{ notebook: NotebookRecord }>("notebooks", {
        method: "PATCH",
        action: nb.archived ? "restore" : "archive",
        id: nb.id,
      });
      if (res.notebook) upsertNotebook(res.notebook);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update workspace archive status.");
    }
  };

  const deleteWorkspace = async (id: string) => {
    setConfirmDeleteId(null);
    try {
      await api("notebooks", { method: "POST", action: "delete", id });
      setNotebooks((prev) => prev.filter((n) => n.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete workspace.");
    }
  };

  const branchById = useMemo(() => {
    const map = new Map<string, SharedBrainTree["workspaces"][number]>();
    for (const ws of tree?.workspaces ?? []) {
      map.set(ws.id, ws);
    }
    return map;
  }, [tree]);

  const needle = query.trim().toLowerCase();

  const filteredWorkspaces = useMemo(() => {
    let list = notebooks.filter((nb) => {
      if (statusFilter === "active" && nb.archived) return false;
      if (statusFilter === "archived" && !nb.archived) return false;
      if (!needle) return true;
      if (`${nb.title} ${nb.description}`.toLowerCase().includes(needle)) return true;
      const branch = branchById.get(nb.id);
      if (!branch) return false;
      if (branch.sources.some((s) => `${s.displayName} ${s.folder} ${s.labels.join(" ")}`.toLowerCase().includes(needle))) return true;
      if (branch.canvases.some((c) => c.title.toLowerCase().includes(needle))) return true;
      if (branch.stories.some((st) => st.title.toLowerCase().includes(needle))) return true;
      return false;
    });
    if (sortBy === "sources") {
      list = [...list].sort((a, b) => {
        const ac = branchById.get(a.id)?.sourceCount ?? a.sourceCount ?? 0;
        const bc = branchById.get(b.id)?.sourceCount ?? b.sourceCount ?? 0;
        return bc - ac || b.updatedAt.localeCompare(a.updatedAt);
      });
    } else if (sortBy === "alpha") {
      list = [...list].sort((a, b) => a.title.localeCompare(b.title));
    } else {
      list = [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    return list;
  }, [notebooks, statusFilter, needle, sortBy, branchById]);

  const activeCount = useMemo(() => notebooks.filter((n) => !n.archived).length, [notebooks]);
  const archivedCount = useMemo(() => notebooks.filter((n) => n.archived).length, [notebooks]);

  const toggleExpanded = (id: string) => {
    setExpandedWorkspaces((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <Shell env="workspaces" title="Workspaces" subtitle="Workspace branches & source trees">
      <div className="gx-page gx-genesis-page">
        {/* Clean Header */}
        <section className="gx-genesis-hero">
          <div className="gx-genesis-hero-top">
            <div className="min-w-0">
              <h1 className="gx-genesis-title">Workspaces</h1>
              <p className="gx-genesis-sub">
                Each workspace branch with its attached folders, sources, canvases, and stories.
              </p>
            </div>
            <div className="gx-genesis-actions">
              <button
                type="button"
                className="gx-btn gx-btn-primary whitespace-nowrap shrink-0"
                disabled={creatingMode !== null}
                onClick={() => void createWorkspace("sources")}
                data-testid="ws-manager-add-sources"
              >
                {creatingMode === "sources" ? <LoaderCircle size={15} className="gx-spin" /> : <Upload size={15} />}
                Add Sources
              </button>
              <button
                type="button"
                className="gx-btn gx-btn-ghost whitespace-nowrap shrink-0"
                disabled={creatingMode !== null}
                onClick={() => void createWorkspace("blank")}
                data-testid="ws-manager-create-blank"
              >
                {creatingMode === "blank" ? <LoaderCircle size={15} className="gx-spin" /> : <Plus size={15} />}
                Start Blank
              </button>
            </div>
          </div>
        </section>

        {error && <div className="gx-error mb-4" role="alert">{error}</div>}

        {/* Filter & Search Toolbar */}
        <section className="gx-genesis-toolbar">
          <div className="gx-genesis-tabs" role="tablist" aria-label="Workspace archive filter">
            {[
              { id: "active" as const, label: `Active (${activeCount})` },
              { id: "archived" as const, label: `Archived (${archivedCount})` },
              { id: "all" as const, label: `All (${notebooks.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.id}
                className={`gx-genesis-tab whitespace-nowrap shrink-0 ${statusFilter === tab.id ? "is-active" : ""}`}
                onClick={() => setStatusFilter(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="gx-genesis-controls">
            <label className="gx-genesis-search">
              <Search size={14} className="text-[var(--muted)] shrink-0" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter workspace branches, sources, or folders…"
                aria-label="Search workspace branches"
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
          </div>
        </section>

        {loading ? (
          <div className="gx-boot py-14">
            <LatticeLoader label="Loading workspace branches & sessions…" />
          </div>
        ) : (
          <div className="stack gap-4">
            {/* Branch 1: Workspaces & Source Trees */}
            <section className="gx-genesis-section" aria-label="Workspace Branches">
              <div className="gx-genesis-section-head">
                <div>
                  <h2>Workspace Branches</h2>
                  <p className="tabular-nums">
                    {filteredWorkspaces.length} workspace{filteredWorkspaces.length === 1 ? "" : "s"} · folders, sources,
                    canvases &amp; stories
                  </p>
                </div>
              </div>

              {filteredWorkspaces.length === 0 ? (
                <div className="gx-genesis-empty py-8">
                  {needle
                    ? "No workspace branches match that search."
                    : statusFilter === "archived"
                      ? "No archived workspaces."
                      : "No active workspaces yet. Create a blank workspace or add sources above."}
                </div>
              ) : (
                <div className="stack">
                  {filteredWorkspaces.map((nb) => {
                    const branch = branchById.get(nb.id);
                    const sources = branch?.sources ?? [];
                    const canvases = branch?.canvases ?? [];
                    const stories = branch?.stories ?? [];
                    const expanded = Boolean(expandedWorkspaces[nb.id] || needle);
                    const isEditing = editingId === nb.id;
                    const isConfirmDelete = confirmDeleteId === nb.id;
                    const hasCustom = hasCustomWorkspaceInstructions(nb.instructions);

                    const folderMap = new Map<string, SharedBrainSourceNode[]>();
                    for (const src of sources) {
                      const folderName = src.folder?.trim() || "Root";
                      const list = folderMap.get(folderName) ?? [];
                      list.push(src);
                      folderMap.set(folderName, list);
                    }
                    const folders = [...folderMap.entries()];

                    return (
                      <article key={nb.id} className="gx-genesis-ws-card">
                        <div className="gx-genesis-ws-head">
                          {isEditing ? (
                            <form
                              className="flex flex-1 items-center gap-1.5"
                              onSubmit={(e) => {
                                e.preventDefault();
                                void saveRename(nb.id);
                              }}
                            >
                              <input
                                autoFocus
                                value={editTitle}
                                onChange={(e) => setEditTitle(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Escape") setEditingId(null);
                                }}
                                className="gx-input-sm flex-1"
                                aria-label="Rename workspace"
                              />
                              <button type="submit" className="gx-ws-icon-action" title="Save title">
                                <Check size={14} />
                              </button>
                              <button
                                type="button"
                                className="gx-ws-icon-action"
                                title="Cancel"
                                onClick={() => setEditingId(null)}
                              >
                                <X size={14} />
                              </button>
                            </form>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="gx-genesis-ws-toggle"
                                aria-expanded={expanded}
                                onClick={() => toggleExpanded(nb.id)}
                              >
                                {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                                <FolderOpen size={15} className="text-[var(--accent)] shrink-0" />
                                <span className="min-w-0 text-left">
                                  <b className="block truncate text-sm text-[var(--text)]">{nb.title}</b>
                                  <span className="block text-xs text-[var(--muted)] truncate tabular-nums">
                                    {branch?.sourceCount ?? nb.sourceCount ?? 0} source
                                    {(branch?.sourceCount ?? nb.sourceCount ?? 0) === 1 ? "" : "s"} ·{" "}
                                    {branch?.selectedSourceCount ?? nb.selectedSourceCount ?? 0} grounded ·{" "}
                                    {canvases.length + stories.length} linked session
                                    {canvases.length + stories.length === 1 ? "" : "s"} · updated{" "}
                                    {relative(nb.updatedAt)}
                                    {hasCustom ? " · custom instructions" : ""}
                                    {nb.archived ? " · archived" : ""}
                                  </span>
                                </span>
                              </button>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  className="gx-ws-icon-action"
                                  title="Rename workspace"
                                  onClick={() => {
                                    setEditingId(nb.id);
                                    setEditTitle(nb.title);
                                    setConfirmDeleteId(null);
                                  }}
                                >
                                  <Pencil size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="gx-ws-icon-action"
                                  title="Edit workspace instructions"
                                  onClick={() => setInstructionsTarget(nb)}
                                >
                                  <SlidersHorizontal size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="gx-ws-icon-action"
                                  title={nb.archived ? "Restore workspace" : "Archive workspace"}
                                  onClick={() => void toggleArchive(nb)}
                                >
                                  {nb.archived ? <ArchiveRestore size={13} /> : <Archive size={13} />}
                                </button>
                                {isConfirmDelete ? (
                                  <button
                                    type="button"
                                    className="gx-btn gx-btn-danger gx-btn-sm"
                                    style={{ padding: "2px 7px", fontSize: 11 }}
                                    onClick={() => void deleteWorkspace(nb.id)}
                                  >
                                    Delete
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="gx-ws-icon-action"
                                    title="Delete workspace"
                                    onClick={() => setConfirmDeleteId(nb.id)}
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                )}
                                <Link
                                  href={`/workspaces/${encodeURIComponent(nb.id)}`}
                                  className="gx-btn gx-btn-ghost gx-btn-sm whitespace-nowrap shrink-0"
                                >
                                  Open <ArrowRight size={13} />
                                </Link>
                              </div>
                            </>
                          )}
                        </div>

                        {expanded && (
                          <div className="gx-genesis-ws-body">
                            {nb.description && (
                              <p className="text-xs text-[var(--muted)] mb-2">{nb.description}</p>
                            )}

                            {folders.length === 0 && canvases.length === 0 && stories.length === 0 ? (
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
                                              {src.kind} · {src.extractionStatus} · {src.chunkCount} chunk
                                              {src.chunkCount === 1 ? "" : "s"} · {src.charCount.toLocaleString()} chars ·{" "}
                                              {src.selected ? "selected" : "unselected"}
                                            </span>
                                          </div>
                                          <Link
                                            href={`/workspaces/${encodeURIComponent(nb.id)}`}
                                            className="text-[11px] text-[var(--muted)] hover:text-[var(--accent)] whitespace-nowrap shrink-0"
                                          >
                                            Open →
                                          </Link>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                ))}

                                {(canvases.length > 0 || stories.length > 0) && (
                                  <div className="gx-genesis-folder">
                                    <div className="gx-genesis-folder-label">
                                      <GitBranch size={13} />
                                      <span>Workspace Sessions (Canvases &amp; Stories)</span>
                                      <small>{canvases.length + stories.length}</small>
                                    </div>
                                    <ul className="gx-genesis-source-list">
                                      {canvases.map((c) => (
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
                                      {stories.map((st) => (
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
            </section>
          </div>
        )}

        {instructionsTarget && (
          <WorkspaceInstructionsPanel
            ref={instructionsRef}
            open={Boolean(instructionsTarget)}
            onClose={() => setInstructionsTarget(null)}
            notebook={instructionsTarget}
            onUpdated={upsertNotebook}
          />
        )}
      </div>
    </Shell>
  );
}
