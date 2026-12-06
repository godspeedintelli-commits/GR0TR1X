"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "radix-ui";
import { AnimatePresence, motion } from "motion/react";
import {
  BookOpen,
  BrainCircuit,
  FlaskConical,
  FolderOpen,
  Hammer,
  Home,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Upload,
  Wand2,
} from "lucide-react";
import { MOTION_EASE, useReducedMotion } from "@/lib/motion";
import type { NotebookRecord } from "@/lib/types";

type PaletteAction = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  run: () => void;
};

export default function CommandPalette({
  open,
  onOpenChange,
  notebooks,
  activeNotebookId,
  onSwitchNotebook,
  onCreateNotebook,
  onOpenInstructions,
  onExitToStart,
  hideModules = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  notebooks: NotebookRecord[];
  activeNotebookId?: string | null;
  onSwitchNotebook?: (id: string) => void;
  onCreateNotebook?: (mode: "sources" | "blank") => void;
  onOpenInstructions?: () => void;
  onExitToStart?: () => void;
  hideModules?: boolean;
}) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setSelectedIndex(0);
    }
  }, [open]);

  const actions = useMemo<PaletteAction[]>(() => {
    const items: PaletteAction[] = [];

    if (onCreateNotebook) {
      items.push({
        id: "create-sources",
        group: "New Workspace",
        label: "New Workspace · Add Sources",
        hint: "Upload docs, URLs or session notes",
        icon: <Upload size={14} />,
        run: () => {
          onOpenChange(false);
          onCreateNotebook("sources");
        },
      });
      items.push({
        id: "create-blank",
        group: "New Workspace",
        label: "New Workspace · Start Blank",
        hint: "Clean slate ready to think",
        icon: <Plus size={14} />,
        run: () => {
          onOpenChange(false);
          onCreateNotebook("blank");
        },
      });
    }

    if (activeNotebookId && onOpenInstructions) {
      items.push({
        id: "open-instructions",
        group: "Active Workspace",
        label: "Edit Workspace Instructions",
        hint: "Purpose, AI behavior, rules & history",
        icon: <SlidersHorizontal size={14} />,
        run: () => {
          onOpenChange(false);
          onOpenInstructions();
        },
      });
    }

    if (activeNotebookId && onExitToStart) {
      items.push({
        id: "exit-start",
        group: "Active Workspace",
        label: "Open Workspace Manager",
        hint: "Manage, rename, archive or create workspaces",
        icon: <FolderOpen size={14} />,
        run: () => {
          onOpenChange(false);
          onExitToStart();
        },
      });
    }

    for (const nb of notebooks) {
      if (nb.archived && !query.trim()) continue;
      items.push({
        id: `nb-${nb.id}`,
        group: "Workspaces",
        label: nb.title,
        hint: `${nb.selectedSourceCount ?? 0} selected · ${nb.activeModule}${nb.archived ? " · archived" : ""}`,
        icon: <FolderOpen size={14} />,
        run: () => {
          onOpenChange(false);
          if (onSwitchNotebook) {
            onSwitchNotebook(nb.id);
          } else {
            router.push(`/workspaces/${encodeURIComponent(nb.id)}`);
          }
        },
      });
    }

    const navTargets = hideModules
      ? [
          { id: "nav-workspaces", label: "Open Workspace Manager", hint: "Create & manage workspaces", href: "/workspaces", icon: <FolderOpen size={14} /> },
        ]
      : [
          { id: "nav-start", label: "Go to Start Screen", hint: "Start blank, add sources & branches", href: "/", icon: <Plus size={14} /> },
          { id: "nav-workspaces", label: "Open Workspace Manager", hint: "Create & manage workspaces", href: "/workspaces", icon: <FolderOpen size={14} /> },
          { id: "nav-genesis", label: "Open Genesis", hint: "Graphs, stats & Shared Brain", href: "/genesis", icon: <Home size={14} /> },
          { id: "nav-absorb", label: "Go to Absorb", hint: "Learn", href: "/absorb", icon: <BookOpen size={14} /> },
          { id: "nav-brainstorm", label: "Go to Brainstorm", hint: "Think", href: "/brainstorm", icon: <BrainCircuit size={14} /> },
          { id: "nav-forge", label: "Go to Forge", hint: "Build", href: "/forge", icon: <Hammer size={14} /> },
          { id: "nav-sim", label: "Open Simulation Studio", hint: "Agent models", href: "/sim", icon: <FlaskConical size={14} /> },
          { id: "nav-agents", label: "Open Agent Universe", hint: "3D specialists", href: "/agents", icon: <Wand2 size={14} /> },
          { id: "nav-settings", label: "Open Settings", hint: "Providers & models", href: "/settings", icon: <Settings size={14} /> },
        ];
    for (const nav of navTargets) {
      items.push({
        id: nav.id,
        group: "Navigate",
        label: nav.label,
        hint: nav.hint,
        icon: nav.icon,
        run: () => {
          onOpenChange(false);
          router.push(nav.href);
        },
      });
    }

    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q) ||
        (item.hint?.toLowerCase().includes(q) ?? false),
    );
  }, [
    notebooks,
    activeNotebookId,
    query,
    hideModules,
    onCreateNotebook,
    onOpenInstructions,
    onExitToStart,
    onSwitchNotebook,
    onOpenChange,
    router,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  const groups = useMemo(() => {
    const map = new Map<string, PaletteAction[]>();
    for (const action of actions) {
      const list = map.get(action.group) ?? [];
      list.push(action);
      map.set(action.group, list);
    }
    return [...map.entries()];
  }, [actions]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild>
              <motion.div
                className="gx-modal-backdrop"
                initial={reduced ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduced ? 0 : 0.16 }}
              />
            </Dialog.Overlay>
            <Dialog.Content
              asChild
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setSelectedIndex((idx) => (actions.length ? (idx + 1) % actions.length : 0));
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setSelectedIndex((idx) => (actions.length ? (idx - 1 + actions.length) % actions.length : 0));
                } else if (event.key === "Enter" && actions[selectedIndex]) {
                  event.preventDefault();
                  actions[selectedIndex].run();
                }
              }}
            >
              <div className="fixed inset-0 z-[110] grid place-items-center p-4 pointer-events-none">
                <motion.div
                  initial={reduced ? false : { opacity: 0, y: -8, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.97 }}
                  transition={{ duration: reduced ? 0 : 0.18, ease: MOTION_EASE.snappy }}
                  className="gx-cmdk-dialog pointer-events-auto"
                  data-no-cursor-fx="true"
                >
                  <Dialog.Title className="sr-only">Workspace and command palette</Dialog.Title>
                  <div className="gx-cmdk-search">
                    <Search size={16} className="text-[var(--muted)] shrink-0" />
                    <input
                      autoFocus
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Switch workspace, create blank/sources, or jump to module…"
                      aria-label="Search workspaces and commands"
                    />
                    <span className="gx-cmdk-kbd">Esc</span>
                  </div>

                  <div className="gx-cmdk-list">
                    {actions.length === 0 ? (
                      <p className="muted px-3 py-6 text-center text-sm">No matching workspaces or commands.</p>
                    ) : (
                      groups.map(([group, groupActions]) => (
                        <div key={group}>
                          <div className="gx-cmdk-group">{group}</div>
                          {groupActions.map((item) => {
                            const flatIdx = actions.indexOf(item);
                            const isSelected = flatIdx === selectedIndex;
                            const isCurrentNb = activeNotebookId && item.id === `nb-${activeNotebookId}`;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                data-selected={isSelected ? "true" : "false"}
                                className="gx-cmdk-item"
                                onMouseEnter={() => setSelectedIndex(flatIdx)}
                                onClick={item.run}
                              >
                                <span className="flex items-center gap-2.5 min-w-0">
                                  <span className="text-[var(--muted)] shrink-0">{item.icon}</span>
                                  <span className="truncate font-medium">{item.label}</span>
                                  {isCurrentNb && <span className="gx-pill gx-pill-accent">Active</span>}
                                </span>
                                {item.hint && (
                                  <span className="text-xs text-[var(--muted)] shrink-0 truncate max-w-[42%]">
                                    {item.hint}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}
