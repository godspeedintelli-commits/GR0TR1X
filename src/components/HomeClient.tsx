"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import Shell from "@/components/Shell";
import StartingScreen from "@/components/StartingScreen";
import NotebookWorkspace from "@/components/NotebookWorkspace";
import WorkspaceSwitcher from "@/components/WorkspaceSwitcher";
import WorkspaceInstructionsPanel, {
  type WorkspaceInstructionsHandle,
} from "@/components/WorkspaceInstructionsPanel";
import CommandPalette from "@/components/CommandPalette";
import { api } from "@/lib/client";
import { useAppearance } from "@/lib/theme";
import { hasCustomWorkspaceInstructions } from "@/lib/workspace-instructions";
import type { NotebookRecord } from "@/lib/types";

export default function HomeClient({
  initialNotebookId = null,
  initialModule = null,
  initialProjectId = null,
  initialOpenAddModal = false,
}: {
  initialNotebookId?: string | null;
  initialModule?: string | null;
  initialProjectId?: string | null;
  initialOpenAddModal?: boolean;
}) {
  const { adoptFromAccount } = useAppearance();
  const [notebooks, setNotebooks] = useState<NotebookRecord[]>([]);
  const [activeNotebookId, setActiveNotebookId] = useState<string | null>(initialNotebookId);
  const [openAddModal, setOpenAddModal] = useState(initialOpenAddModal);
  const [creatingMode, setCreatingMode] = useState<"sources" | "blank" | null>(null);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [error, setError] = useState("");
  const instructionsRef = useRef<WorkspaceInstructionsHandle>(null);

  const loadNotebooks = useCallback(async () => {
    try {
      const res = await api<{ notebooks: NotebookRecord[] }>("notebooks", {
        action: "list",
        query: { includeArchived: "1" },
      });
      setNotebooks(res.notebooks ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading workspaces.");
    }
  }, []);

  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        const authRes = await fetch("/api/auth", { cache: "no-store" });
        const authData = await authRes.json().catch(() => null);
        if (active && authData?.preferences) {
          adoptFromAccount(authData.preferences.theme, authData.preferences.reducedMotion);
        }
      } catch {
        /* ignore auth bootstrap failure; API calls surface errors */
      }

      if (!initialNotebookId && initialModule && initialProjectId) {
        try {
          const res = await api<{ notebook: NotebookRecord }>("notebooks", {
            method: "POST",
            action: "create",
            body: {
              title: "Project Workspace",
              activeModule: initialModule,
              activeProjectId: initialProjectId,
            },
          });
          if (active && res.notebook) {
            const url = new URL(window.location.href);
            url.searchParams.set("notebook", res.notebook.id);
            url.searchParams.delete("module");
            url.searchParams.delete("projectId");
            window.history.replaceState({}, "", `${url.pathname}${url.search}`);
            setActiveNotebookId(res.notebook.id);
          }
        } catch {
          /* remain on starting screen */
        }
      }

      if (active) {
        await loadNotebooks();
      }
    })();

    return () => {
      active = false;
    };
  }, [adoptFromAccount, initialModule, initialNotebookId, initialProjectId, loadNotebooks]);

  const flushPendingInstructions = useCallback(async () => {
    if (instructionsRef.current) {
      await instructionsRef.current.flush();
    }
  }, []);

  const syncNotebookUrl = (id: string | null) => {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("notebook", id);
    else url.searchParams.delete("notebook");
    window.history.replaceState({}, "", `${url.pathname}${url.search}`);
  };

  const createNotebook = async (mode: "sources" | "blank") => {
    const withSources = mode === "sources";
    setCreatingMode(mode);
    setError("");
    try {
      await flushPendingInstructions();
      const res = await api<{ notebook: NotebookRecord }>("notebooks", {
        method: "POST",
        action: "create",
        body: {
          title: withSources ? "Research Workspace" : "Untitled Workspace",
          activeModule: "absorb",
        },
      });
      if (res.notebook) {
        setNotebooks((prev) => [res.notebook, ...prev.filter((n) => n.id !== res.notebook.id)]);
        setOpenAddModal(withSources);
        setInstructionsOpen(false);
        setActiveNotebookId(res.notebook.id);
        syncNotebookUrl(res.notebook.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create workspace.");
    } finally {
      setCreatingMode(null);
    }
  };

  const switchNotebook = async (id: string) => {
    await flushPendingInstructions();
    setInstructionsOpen(false);
    setOpenAddModal(false);
    setActiveNotebookId(id);
    syncNotebookUrl(id);
  };

  const exitToStart = async () => {
    await flushPendingInstructions();
    setInstructionsOpen(false);
    setOpenAddModal(false);
    setActiveNotebookId(null);
    syncNotebookUrl(null);
    void loadNotebooks();
  };

  const upsertNotebook = useCallback((updated: NotebookRecord) => {
    setNotebooks((prev) => {
      const exists = prev.some((n) => n.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((n) => (n.id === updated.id ? { ...n, ...updated } : n));
    });
  }, []);

  const renameNotebook = async (id: string, title: string) => {
    const res = await api<{ notebook: NotebookRecord }>("notebooks", {
      method: "PATCH",
      action: "update",
      id,
      body: { title },
    });
    if (res.notebook) upsertNotebook(res.notebook);
  };

  const archiveNotebook = async (id: string) => {
    await flushPendingInstructions();
    const res = await api<{ notebook: NotebookRecord }>("notebooks", {
      method: "PATCH",
      action: "archive",
      id,
    });
    if (res.notebook) upsertNotebook(res.notebook);
    if (activeNotebookId === id) {
      const nextActive = notebooks.find((n) => n.id !== id && !n.archived);
      if (nextActive) {
        await switchNotebook(nextActive.id);
      } else {
        await exitToStart();
      }
    }
  };

  const restoreNotebook = async (id: string) => {
    const res = await api<{ notebook: NotebookRecord }>("notebooks", {
      method: "PATCH",
      action: "restore",
      id,
    });
    if (res.notebook) upsertNotebook(res.notebook);
  };

  const activeNotebook = useMemo(
    () => notebooks.find((n) => n.id === activeNotebookId) ?? null,
    [notebooks, activeNotebookId],
  );

  if (!activeNotebookId) {
    return (
      <>
        <StartingScreen
          onSelectAddSources={() => void createNotebook("sources")}
          onSelectStartBlank={() => void createNotebook("blank")}
          onOpenPalette={() => setPaletteOpen(true)}
          busyMode={creatingMode}
          error={error}
        />
        <CommandPalette
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
          notebooks={notebooks}
          activeNotebookId={null}
          onSwitchNotebook={(id) => void switchNotebook(id)}
          onCreateNotebook={(mode) => void createNotebook(mode)}
        />
      </>
    );
  }

  const instructionsCustomized = hasCustomWorkspaceInstructions(activeNotebook?.instructions);

  return (
    <Shell
      env="genesis"
      title={activeNotebook?.title ?? "Workspace"}
      onOpenPalette={() => setPaletteOpen(true)}
      topbarCenter={
        activeNotebook ? (
          <WorkspaceSwitcher
            activeNotebook={activeNotebook}
            notebooks={notebooks}
            onSwitch={(id) => void switchNotebook(id)}
            onCreate={(mode) => void createNotebook(mode)}
            onRename={renameNotebook}
            onArchive={archiveNotebook}
            onRestore={restoreNotebook}
            onOpenInstructions={() => setInstructionsOpen(true)}
            onOpenCommandPalette={() => setPaletteOpen(true)}
          />
        ) : undefined
      }
      topbarActions={
        activeNotebook ? (
          <button
            type="button"
            className="gx-icon-btn"
            onClick={() => setInstructionsOpen(true)}
            title="Edit Workspace Instructions"
            data-testid="open-workspace-instructions"
          >
            <SlidersHorizontal size={15} />
            <span className="gx-icon-label">Instructions</span>
            {instructionsCustomized && (
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-2)]" aria-hidden="true" />
            )}
          </button>
        ) : undefined
      }
    >
      <NotebookWorkspace
        key={activeNotebookId}
        notebookId={activeNotebookId}
        initialOpenAddModal={openAddModal}
        onNotebookChanged={upsertNotebook}
        onOpenInstructions={() => setInstructionsOpen(true)}
        onExit={() => void exitToStart()}
      />

      {activeNotebook && (
        <WorkspaceInstructionsPanel
          ref={instructionsRef}
          open={instructionsOpen}
          onClose={() => setInstructionsOpen(false)}
          notebook={activeNotebook}
          onUpdated={upsertNotebook}
        />
      )}

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        notebooks={notebooks}
        activeNotebookId={activeNotebookId}
        onSwitchNotebook={(id) => void switchNotebook(id)}
        onCreateNotebook={(mode) => void createNotebook(mode)}
        onOpenInstructions={() => setInstructionsOpen(true)}
        onExitToStart={() => void exitToStart()}
      />
    </Shell>
  );
}
