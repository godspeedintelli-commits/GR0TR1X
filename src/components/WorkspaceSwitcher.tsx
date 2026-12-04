"use client";

import { useMemo, useState } from "react";
import { Archive, ArchiveRestore, Check, ChevronDown, FileText, FolderOpen, Pencil, Plus, Search, SlidersHorizontal, Sparkles, Upload } from "lucide-react";
import { hasCustomWorkspaceInstructions } from "@/lib/workspace-instructions";
import type { NotebookRecord } from "@/lib/types";
import {
  AnimatedDropdown,
  AnimatedDropdownContent,
  AnimatedDropdownLabel,
  AnimatedDropdownSeparator,
  AnimatedDropdownTrigger,
} from "@/components/motion/AnimatedMenu";

export default function WorkspaceSwitcher({
  activeNotebook,
  notebooks,
  onSwitch,
  onCreate,
  onRename,
  onArchive,
  onRestore,
  onOpenInstructions,
  onOpenCommandPalette,
}: {
  activeNotebook: NotebookRecord;
  notebooks: NotebookRecord[];
  onSwitch: (id: string) => void;
  onCreate: (mode: "sources" | "blank") => void;
  onRename: (id: string, title: string) => Promise<void>;
  onArchive: (id: string) => Promise<void>;
  onRestore: (id: string) => Promise<void>;
  onOpenInstructions: () => void;
  onOpenCommandPalette: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);

  const hasCustom = hasCustomWorkspaceInstructions(activeNotebook.instructions);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notebooks.filter((nb) => {
      if (!showArchived && nb.archived) return false;
      if (!q) return true;
      return nb.title.toLowerCase().includes(q) || nb.description.toLowerCase().includes(q);
    });
  }, [notebooks, query, showArchived]);

  const archivedCount = useMemo(() => notebooks.filter((n) => n.archived).length, [notebooks]);

  const submitRename = async (id: string) => {
    const trimmed = editDraft.trim();
    setEditingId(null);
    if (!trimmed) return;
    await onRename(id, trimmed);
  };

  return (
    <AnimatedDropdown
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setEditingId(null);
          setConfirmArchiveId(null);
          setQuery("");
        }
      }}
    >
      <AnimatedDropdownTrigger>
        <button
          type="button"
          className="gx-ws-trigger"
          data-testid="workspace-switcher-trigger"
          title={`Active workspace: ${activeNotebook.title}`}
        >
          <FolderOpen size={14} className="shrink-0 text-[var(--muted)]" />
          <span className="gx-ws-trigger-name">{activeNotebook.title}</span>
          {hasCustom && (
            <span
              className="h-1.5 w-1.5 rounded-full bg-[var(--accent-2)] shrink-0"
              title="Custom workspace instructions active"
            />
          )}
          <ChevronDown size={13} className="shrink-0 text-[var(--muted)]" />
        </button>
      </AnimatedDropdownTrigger>

      <AnimatedDropdownContent align="start" style={{ width: 344, padding: 8 }}>
        <div className="px-1.5 pb-2">
          <div
            className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-2.5 py-1.5"
            data-no-cursor-fx="true"
          >
            <Search size={13} className="text-[var(--muted)] shrink-0" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.stopPropagation()}
              placeholder="Search workspaces…"
              className="w-full bg-transparent text-xs text-[var(--text)] outline-none placeholder:text-[var(--muted)]"
            />
          </div>
        </div>

        <AnimatedDropdownLabel>Workspaces ({filtered.length})</AnimatedDropdownLabel>

        <div className="gx-ws-list" data-no-cursor-fx="true">
          {filtered.length === 0 ? (
            <p className="muted px-2.5 py-3 text-xs">No matching workspaces.</p>
          ) : (
            filtered.map((nb) => {
              const isCurrent = nb.id === activeNotebook.id;
              const isEditing = editingId === nb.id;
              const isConfirmingArchive = confirmArchiveId === nb.id;

              return (
                <div key={nb.id} className={`gx-ws-row ${isCurrent ? "is-active" : ""}`}>
                  {isEditing ? (
                    <form
                      className="flex flex-1 items-center gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void submitRename(nb.id);
                      }}
                    >
                      <input
                        autoFocus
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === "Escape") setEditingId(null);
                        }}
                        className="gx-input flex-1 py-1 text-xs"
                      />
                      <button type="submit" className="gx-ws-icon-action" title="Save name">
                        <Check size={13} />
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="gx-ws-row-main"
                        onClick={() => {
                          setOpen(false);
                          if (!isCurrent) onSwitch(nb.id);
                        }}
                      >
                        <b className="inline-flex items-center gap-1.5">
                          <span className="truncate">{nb.title}</span>
                          {nb.archived && <span className="gx-pill">Archived</span>}
                        </b>
                        <small>
                          {nb.selectedSourceCount ?? 0} active / {nb.sourceCount ?? 0} sources · {nb.activeModule}
                        </small>
                      </button>

                      <div className="gx-ws-row-actions">
                        <button
                          type="button"
                          className="gx-ws-icon-action"
                          title="Rename workspace"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingId(nb.id);
                            setEditDraft(nb.title);
                            setConfirmArchiveId(null);
                          }}
                        >
                          <Pencil size={12} />
                        </button>

                        {nb.archived ? (
                          <button
                            type="button"
                            className="gx-ws-icon-action"
                            title="Restore workspace"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onRestore(nb.id);
                            }}
                          >
                            <ArchiveRestore size={13} />
                          </button>
                        ) : isConfirmingArchive ? (
                          <button
                            type="button"
                            className="gx-btn gx-btn-danger gx-btn-sm"
                            style={{ padding: "2px 7px", fontSize: 11 }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmArchiveId(null);
                              setOpen(false);
                              void onArchive(nb.id);
                            }}
                          >
                            Archive
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="gx-ws-icon-action"
                            title="Archive workspace"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmArchiveId(nb.id);
                            }}
                          >
                            <Archive size={12} />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        {(archivedCount > 0 || showArchived) && (
          <button
            type="button"
            className="gx-menu-item mt-1 text-xs"
            onClick={() => setShowArchived((v) => !v)}
          >
            <FileText size={13} />
            <span>{showArchived ? "Hide archived workspaces" : `Show archived (${archivedCount})`}</span>
          </button>
        )}

        <AnimatedDropdownSeparator />

        <div className="grid grid-cols-2 gap-1.5 px-1 py-1">
          <button
            type="button"
            className="gx-btn gx-btn-secondary gx-btn-sm justify-center"
            onClick={() => {
              setOpen(false);
              onCreate("sources");
            }}
          >
            <Upload size={13} /> Add Sources
          </button>
          <button
            type="button"
            className="gx-btn gx-btn-secondary gx-btn-sm justify-center"
            onClick={() => {
              setOpen(false);
              onCreate("blank");
            }}
          >
            <Plus size={13} /> Start Blank
          </button>
        </div>

        <button
          type="button"
          className="gx-menu-item mt-1"
          onClick={() => {
            setOpen(false);
            onOpenInstructions();
          }}
        >
          <SlidersHorizontal size={13} />
          <span>Workspace Instructions</span>
        </button>

        <button
          type="button"
          className="gx-menu-item"
          onClick={() => {
            setOpen(false);
            onOpenCommandPalette();
          }}
        >
          <Sparkles size={13} />
          <span>Command Palette</span>
          <span className="gx-cmdk-kbd ml-auto">Ctrl K</span>
        </button>
      </AnimatedDropdownContent>
    </AnimatedDropdown>
  );
}
