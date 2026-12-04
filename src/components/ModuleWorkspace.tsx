"use client";

import { useEffect, useState, type ReactNode } from "react";
import { BookOpen, BrainCircuit, FileSearch, GitBranch, Hammer, Swords } from "lucide-react";
import DebateWorkspace from "@/components/DebateWorkspace";
import StoryWorkspace from "@/components/StoryWorkspace";
import ThinkingCanvas from "@/components/ThinkingCanvas";
import { AnimatedTabs } from "@/components/primitives";
import type { ModuleId } from "@/lib/modes";

type WorkspaceView = "workspace" | "canvas" | "story" | "debate";

export default function ModuleWorkspace({
  module,
  topic = "",
  notebookId,
  projectId,
  children,
}: {
  module: ModuleId;
  topic?: string;
  notebookId?: string;
  projectId?: string;
  children: ReactNode;
}) {
  const [view, setView] = useState<WorkspaceView>("workspace");

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("view");
    if (param === "debate" || param === "story" || (param === "canvas" && module === "brainstorm")) {
      setView(param);
    }
  }, [module]);

  const label = module === "absorb" ? "Learning workspace" : module === "brainstorm" ? "Thinking workspace" : "Project workspace";
  const Icon = module === "absorb" ? BookOpen : module === "brainstorm" ? BrainCircuit : Hammer;

  function select(next: string) {
    const mode: WorkspaceView =
      next === "debate" || next === "story" || (next === "canvas" && module === "brainstorm") ? next : "workspace";
    setView(mode);
    const url = new URL(window.location.href);
    if (mode === "workspace") url.searchParams.delete("view");
    else url.searchParams.set("view", mode);
    window.history.replaceState({}, "", `${url.pathname}${url.search}`);
  }

  const tabs = [
    { id: "workspace", label, icon: <Icon size={14} /> },
    ...(module === "brainstorm"
      ? [{ id: "canvas", label: "Thinking Canvas", icon: <GitBranch size={14} /> }]
      : []),
    { id: "story", label: "Story Mode", icon: <FileSearch size={14} /> },
    {
      id: "debate",
      label: "Agent debate",
      icon: <Swords size={14} />,
      badge: (
        <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[var(--accent)]">
          6 rounds
        </span>
      ),
    },
  ];

  return (
    <>
      <div className="db-module-switch" role="group" aria-label={`${module} workspace experience`}>
        <AnimatedTabs
          value={view}
          onChange={select}
          layoutId={`gx-module-switch-${module}`}
          ariaLabel={`${module} workspace view`}
          tabs={tabs}
        />
        <small>One workspace. Grounded dialogue, visual thinking, playable mysteries & debate.</small>
      </div>
      <div hidden={view !== "workspace"}>{children}</div>
      {view === "canvas" && module === "brainstorm" && (
        <ThinkingCanvas notebookId={notebookId} title={topic || "Brainstorm Thinking Canvas"} />
      )}
      {view === "story" && (
        <StoryWorkspace module={module} notebookId={notebookId} projectId={projectId} />
      )}
      {view === "debate" && <DebateWorkspace module={module} initialTopic={topic} />}
    </>
  );
}
