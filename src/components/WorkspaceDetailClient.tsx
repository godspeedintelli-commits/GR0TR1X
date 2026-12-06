"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";
import Shell from "@/components/Shell";
import NotebookWorkspace from "@/components/NotebookWorkspace";
import WorkspaceSwitcher from "@/components/WorkspaceSwitcher";
import WorkspaceInstructionsPanel, {
  type WorkspaceInstructionsHandle,
} from "@/components/WorkspaceInstructionsPanel";
import CommandPalette from "@/components/CommandPalette";
import { api } from "@/lib/client";
import { hasCustomWorkspaceInstructions } from "@/lib/workspace-instructions";
import type { NotebookRecord } from "@/lib/types";

export default function WorkspaceDetailClient({
  notebookId,
  initialOpenAddModal = false,
}: {
  notebookId: string;
  initialOpenAddModal?: boolean;
}) {
  const router = useRouter();
  const [notebooks, setNotebooks] = useState<NotebookRecord[]>([]);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const instructionsRef = useRef<WorkspaceInstructionsHandle>(null);

  const loadNotebooks = useCallback(async () => {
    try {
      const res = await api<{ notebooks: NotebookRecord[] }>("notebooks", {
        action: "list",
        query: { includeArchived: "1" },
      });
      setNotebooks(res.notebooks ?? []);
    } catch {
      /* handled by workspace component */
    }
  }, []);

  useEffect(() => {
    void loadNotebooks();
  }, [loadNotebooks]);

  const flushPendingInstructions = useCallback(async () => {
    if (instructionsRef.current) {
      await instructionsRef.current.flush();
    }
  }, []);

  const upsertNotebook = useCallback((updated: NotebookRecord) => {
    setNotebooks((prev) => {
      const exists = prev.some((n) => n.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((n) => (n.id === updated.id ? { ...n, ...updated } : n));
    });
  }, []);

  const createNotebook = async (mode: "sources" | "blank") => {
    await flushPendingInstructions();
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
  };

  const switchNotebook = async (id: string) => {
    await flushPendingInstructions();
    setInstructionsOpen(false);
    router.push(`/workspaces/${encodeURIComponent(id)}`);
  };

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
    if (notebookId === id) {
      const nextActive = notebooks.find((n) => n.id !== id && !n.archived);
      if (nextActive) {
        await switchNotebook(nextActive.id);
      } else {
        router.push("/workspaces");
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
    () => notebooks.find((n) => n.id === notebookId) ?? null,
    [notebooks, notebookId],
  );

  const instructionsCustomized = hasCustomWorkspaceInstructions(activeNotebook?.instructions);

  return (
    <Shell
      env="workspaces"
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
        key={notebookId}
        notebookId={notebookId}
        initialOpenAddModal={initialOpenAddModal}
        onNotebookChanged={upsertNotebook}
        onOpenInstructions={() => setInstructionsOpen(true)}
        onExit={() => router.push("/workspaces")}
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
        activeNotebookId={notebookId}
        onSwitchNotebook={(id) => void switchNotebook(id)}
        onCreateNotebook={(mode) => void createNotebook(mode)}
        onOpenInstructions={() => setInstructionsOpen(true)}
        onExitToStart={() => router.push("/workspaces")}
      />
    </Shell>
  );
}
