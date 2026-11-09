"use client";

import { useEffect, useState, type ReactNode } from "react";
import { BookOpen, BrainCircuit, Hammer, Swords } from "lucide-react";
import DebateWorkspace from "@/components/DebateWorkspace";
import type { ModuleId } from "@/lib/modes";

export default function ModuleWorkspace({ module, topic = "", children }: { module: ModuleId; topic?: string; children: ReactNode }) {
  const [view, setView] = useState<"workspace" | "debate">("workspace");
  useEffect(() => { if (new URLSearchParams(window.location.search).get("view") === "debate") setView("debate"); }, []);
  const label = module === "absorb" ? "Learning workspace" : module === "brainstorm" ? "Thinking workspace" : "Project workspace";
  const Icon = module === "absorb" ? BookOpen : module === "brainstorm" ? BrainCircuit : Hammer;
  function select(next: "workspace" | "debate") {
    setView(next);
    const url = new URL(window.location.href);
    if (next === "debate") url.searchParams.set("view", "debate"); else url.searchParams.delete("view");
    window.history.replaceState({}, "", `${url.pathname}${url.search}`);
  }
  return <>
    <div className="db-module-switch" role="group" aria-label={`${module} workspace experience`}>
      <button className={view === "workspace" ? "active" : ""} aria-pressed={view === "workspace"} onClick={() => select("workspace")}><Icon size={15}/>{label}</button>
      <button className={view === "debate" ? "active" : ""} aria-pressed={view === "debate"} onClick={() => select("debate")}><Swords size={15}/> Agent debate <span>6 rounds</span></button>
      <small>One workspace. More than one perspective.</small>
    </div>
    <div hidden={view !== "workspace"}>{children}</div>
    {view === "debate" && <DebateWorkspace module={module} initialTopic={topic}/>}
  </>;
}
