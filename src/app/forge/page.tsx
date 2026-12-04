"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Code2,
  FileCode2,
  History,
  Hammer,
  Layers,
  LoaderCircle,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import Shell from "@/components/Shell";
import ModuleWorkspace from "@/components/ModuleWorkspace";
import ImportPicker from "@/components/ImportPicker";
import type { MemoryRef } from "@/lib/types";
import { ChatThread } from "@/components/Chat";
import AgentCompanion from "@/components/agents3d/AgentCompanion";
import { Badge, Button, Field, Note, Panel } from "@/components/ui";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import ModeSelector, { useModuleMode } from "@/components/ModeSelector";
import { setAgentActivity } from "@/lib/agent-events";
import { getMode } from "@/lib/modes";
import { api, relative } from "@/lib/client";
import type { ChatMessage, FileNode, ForgeVersion } from "@/lib/types";

type Project = {
  id: string;
  name: string;
  goal: string;
  mode: "learning" | "builder";
  stack: string;
  files: FileNode[];
  history: ForgeVersion[];
  messages: ChatMessage[];
  updatedAt: string;
  // Project Personality & Instructions
  personalityName: string;
  personalityRole: string;
  personalityTraits: string;
  personalityInstructions: string;
  personalityStyle: string;
  personalityGoals: string;
  personalityRestrictions: string;
  personalityTechnicalPreferences: string[];
};

export default function ForgePage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [active, setActive] = useState<Project | null>(null);
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [importRefs, setImportRefs] = useState<MemoryRef[]>([]);
  const [mode, setMode] = useModuleMode("forge");
  const activeMode = getMode("forge", mode);
  const projectMode = active?.mode ?? mode;
  const [stack, setStack] = useState("TypeScript");
  const [input, setInput] = useState("");
  const [openFile, setOpenFile] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [personality, setPersonality] = useState({
    personalityName: "default",
    personalityRole: "assistant",
    personalityTraits: "analytical",
    personalityInstructions: "",
    personalityStyle: "clear",
    personalityGoals: "",
    personalityRestrictions: "",
    personalityTechnicalPreferences: [] as string[],
  });

  async function load() {
    try {
      const rows = await api<Project[]>("forge");
      setProjects(rows);
      setActive((prev) => prev ?? rows[0] ?? null);
      if (rows.length > 0 && rows[0].personalityInstructions) {
        setPersonality({
          personalityName: rows[0].personalityName,
          personalityRole: rows[0].personalityRole,
          personalityTraits: rows[0].personalityTraits,
          personalityInstructions: rows[0].personalityInstructions,
          personalityStyle: rows[0].personalityStyle,
          personalityGoals: rows[0].personalityGoals,
          personalityRestrictions: rows[0].personalityRestrictions,
          personalityTechnicalPreferences: rows[0].personalityTechnicalPreferences,
        });
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }

  // Personality API functions
  async function fetchPersonality() {
    try {
      const result: Record<string, unknown> = await api("forgePersonality", { action: "get" });
      setPersonality({ personalityName: String(result?.personalityName ?? "default"), personalityRole: String(result?.personalityRole ?? "assistant"), personalityTraits: String(result?.personalityTraits ?? "analytical"), personalityInstructions: String(result?.personalityInstructions ?? ""), personalityStyle: String(result?.personalityStyle ?? "clear"), personalityGoals: String(result?.personalityGoals ?? ""), personalityRestrictions: String(result?.personalityRestrictions ?? ""), personalityTechnicalPreferences: Array.isArray(result?.personalityTechnicalPreferences) ? result.personalityTechnicalPreferences : [] });
    } catch (err) {
      console.error("Failed to fetch personality:", err);
    }
  }

  async function updatePersonality(body: Record<string, unknown>) {
    try {
      const result: Record<string, unknown> = await api("forgePersonality", { action: "update", body: body });
      setPersonality({ personalityName: String(result?.personalityName ?? "default"), personalityRole: String(result?.personalityRole ?? "assistant"), personalityTraits: String(result?.personalityTraits ?? "analytical"), personalityInstructions: String(result?.personalityInstructions ?? ""), personalityStyle: String(result?.personalityStyle ?? "clear"), personalityGoals: String(result?.personalityGoals ?? ""), personalityRestrictions: String(result?.personalityRestrictions ?? ""), personalityTechnicalPreferences: Array.isArray(result?.personalityTechnicalPreferences) ? result.personalityTechnicalPreferences : [] });
    } catch (err) {
      console.error("Failed to update personality:", err);
    }
  }

  async function resetPersonality() {
    try {
      const result: Record<string, unknown> = await api("forgePersonality", { action: "reset" });
      setPersonality({ personalityName: String(result?.personalityName ?? "default"), personalityRole: String(result?.personalityRole ?? "assistant"), personalityTraits: String(result?.personalityTraits ?? "analytical"), personalityInstructions: String(result?.personalityInstructions ?? ""), personalityStyle: String(result?.personalityStyle ?? "clear"), personalityGoals: String(result?.personalityGoals ?? ""), personalityRestrictions: String(result?.personalityRestrictions ?? ""), personalityTechnicalPreferences: Array.isArray(result?.personalityTechnicalPreferences) ? result.personalityTechnicalPreferences : [] });
    } catch (err) {
      console.error("Failed to reset personality:", err);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const forgeAgentId = projectMode === "builder" ? "engineer" : "tutor";

  async function create() {
    if (name.trim().length < 2 || goal.trim().length < 3) {
      setError("Give the project a name and a goal.");
      return;
    }
    const targetAgent = mode === "builder" ? "engineer" : "tutor";
    setBusy(true);
    setError("");
    setAgentActivity(targetAgent, "working", { label: "scaffolding project" });
    try {
      const project = await api<Project>("forge", {
        method: "POST",
        action: "create",
        body: { name: name.trim(), goal: goal.trim(), mode, stack, importRefs },
      });
      setProjects((prev) => [project, ...prev]);
      setActive(project);
      setName("");
      setGoal("");
      setImportRefs([]);
      setOpenFile(null);
      setAgentActivity(targetAgent, "success", { label: "created", autoResetMs: 1800 });
    } catch (err) {
      setError((err as Error).message);
      setAgentActivity(targetAgent, "error", { label: "creation error", autoResetMs: 2200 });
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!active || !input.trim() || busy) return;
    setBusy(true);
    setError("");
    setAgentActivity(forgeAgentId, "working", { label: projectMode === "builder" ? "drafting changes" : "reviewing code" });
    try {
      const updated = await api<Project>("forge", {
        method: "POST",
        action: "respond",
        id: active.id,
        body: { text: input.trim() },
      });
      setActive(updated);
      setProjects((prev) => prev.map((project) => (project.id === updated.id ? updated : project)));
      setInput("");
      setAgentActivity(forgeAgentId, "success", { label: "updated files", autoResetMs: 1800 });
    } catch (err) {
      setError((err as Error).message);
      setAgentActivity(forgeAgentId, "error", { label: "request failed", autoResetMs: 2200 });
    } finally {
      setBusy(false);
    }
  }

  async function restore(versionId: string) {
    if (!active) return;
    setAgentActivity(forgeAgentId, "working", { label: "restoring version" });
    try {
      const updated = await api<Project>("forge", {
        method: "POST",
        action: "restore",
        id: active.id,
        body: { versionId },
      });
      setActive(updated);
      setProjects((prev) => prev.map((project) => (project.id === updated.id ? updated : project)));
      setAgentActivity(forgeAgentId, "success", { label: "restored", autoResetMs: 1800 });
    } catch (err) {
      setError((err as Error).message);
      setAgentActivity(forgeAgentId, "error", { label: "restore failed", autoResetMs: 2200 });
    }
  }

  async function switchProjectMode(next: string) {
    setMode(next);
    if (!active) return;
    try {
      const updated = await api<Project>("forge", { method: "PATCH", action: "mode", id: active.id, body: { mode: next } });
      setActive(updated);
      setProjects((prev) => prev.map((project) => (project.id === updated.id ? updated : project)));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const file = active?.files.find((entry) => entry.path === openFile) ?? active?.files[0] ?? null;

  return (
    <Shell env="forge" title="Forge">
      <ModuleWorkspace module="forge" topic={active?.goal || goal}>
      <div className="gx-page gx-split">
        <aside className="gx-side">
          <ModeSelector module="forge" value={mode} onChange={setMode} />

          <Panel title="New project">
            <Field label="Project name">
              <input
                className="gx-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Habit tracker"
                maxLength={120}
              />
            </Field>
            <Field label="What should it do?" hint="The assistant inspects before it changes anything.">
              <textarea
                className="gx-textarea gx-textarea-sm"
                value={goal}
                onChange={(event) => setGoal(event.target.value)}
                placeholder="A small app that tracks daily habits and shows a weekly streak."
                rows={3}
                maxLength={2000}
              />
            </Field>
            <Field label="Stack">
              <AnimatedSelect
                ariaLabel="Project stack"
                value={stack}
                onValueChange={setStack}
                options={[
                  { value: "TypeScript", label: "TypeScript" },
                  { value: "JavaScript", label: "JavaScript" },
                  { value: "Python", label: "Python" },
                  { value: "Go", label: "Go" },
                  { value: "Rust", label: "Rust" },
                ]}
              />
            </Field>
            <Note tone="info">
              {mode === "builder"
                ? "Builder mode proposes reviewable changes and records every version so you can restore it."
                : "Learning mode explains and hints — you write the code, and assistance fades as you improve."}
            </Note>
            <ImportPicker value={importRefs} onChange={setImportRefs} hint="Build from what you already learned or designed: import a lesson, a thinking session, a simulation or another project as context." />
            <Button variant="primary" onClick={() => void create()} disabled={busy} className="gx-btn-block">
              {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Plus size={15} />} Create project
            </Button>
            {error && <div className="gx-error">{error}</div>}
          </Panel>

          <Panel title="Your projects">
            {projects.length ? (
              <ul className="gx-list">
                {projects.map((project) => (
                  <li key={project.id}>
                    <button className={active?.id === project.id ? "active" : ""} onClick={() => setActive(project)}>
                      <Hammer size={14} />
                      <span>
                        <b>{project.name}</b>
                        <small>
                          {project.mode} · {relative(project.updatedAt)}
                        </small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="gx-muted">No projects yet.</p>
            )}
          </Panel>
        </aside>

        <section className="gx-main-col">
          <AgentCompanion
            agentId={forgeAgentId}
            subtitle={
              projectMode === "builder"
                ? "Engineer inspects project context first, drafts diffs, and lists exact verification steps."
                : "Learning Mode guides architecture and hints while keeping the code yours."
            }
          />
          {active ? (
            <>
              <header className="gx-session-head">
                <div>
                  <span className="gx-eyebrow">
                    <Hammer size={13} /> FORGE · {getMode("forge", projectMode).label.toUpperCase()}
                  </span>
                  <h1>{active.name}</h1>
                  <p>{active.goal}</p>
                </div>
                <div className="gx-session-tools">
                  <Badge tone="accent">{active.stack}</Badge>
                  <Badge tone="neutral">{active.files.length} files</Badge>
                </div>
              </header>

              <ModeSelector module="forge" value={projectMode} onChange={(next) => void switchProjectMode(next)} compact />

              <Note tone="warn">
                <ShieldCheck size={14} /> Code is never executed inside gr0tr1x. The assistant proposes changes and states
                exactly which commands you should run to verify them — nothing is claimed as tested unless it was.
              </Note>

              <div className="gx-forge-grid">
                <Panel title="Project files" subtitle="Proposed changes land here as reviewable versions">
                  {active.files.length ? (
                    <ul className="gx-file-list">
                      {active.files.map((entry) => (
                        <li key={entry.path}>
                          <button className={file?.path === entry.path ? "active" : ""} onClick={() => setOpenFile(entry.path)}>
                            <FileCode2 size={14} />
                            <span>{entry.path}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="gx-muted">No files yet — describe what you want built.</p>
                  )}
                  {file && (
                    <pre className="gx-code" data-no-cursor-fx="true">
                      <code>{file.content}</code>
                    </pre>
                  )}
                </Panel>

                <Panel title="Version history" subtitle="Restore any previous state">
                  {active.history.length ? (
                    <ul className="gx-versions">
                      {active.history
                        .slice()
                        .reverse()
                        .map((version) => (
                          <li key={version.id}>
                            <div>
                              <b>{version.label}</b>
                              <small>{relative(version.createdAt)}</small>
                              <p>{version.note}</p>
                            </div>
                            <button className="gx-btn gx-btn-ghost" onClick={() => void restore(version.id)}>
                              <RotateCcw size={14} /> Restore
                            </button>
                          </li>
                        ))}
                    </ul>
                  ) : (
                    <p className="gx-muted">No versions recorded yet.</p>
                  )}
                </Panel>
              </div>

              <Panel>
                <h3 className="gx-panel-title">Project Personality</h3>
                <p className="gx-panel-subtitle">AI personality and instructions for this project</p>
                <div className="gx-personality-grid">
                  <div className="gx-personality-field">
                    <label>Name <input type="text" value={personality.personalityName} onChange={(e) => setPersonality({ ...personality, personalityName: e.target.value })} /></label>
                  </div>
                  <div className="gx-personality-field">
                    <label>Role <input type="text" value={personality.personalityRole} onChange={(e) => setPersonality({ ...personality, personalityRole: e.target.value })} /></label>
                  </div>
                  <div className="gx-personality-field">
                    <label>Traits <input type="text" value={personality.personalityTraits} onChange={(e) => setPersonality({ ...personality, personalityTraits: e.target.value })} /></label>
                  </div>
                </div>
                <textarea
                  className="gx-personality-textarea"
                  value={personality.personalityInstructions}
                  onChange={(e) => setPersonality({ ...personality, personalityInstructions: e.target.value })}
                  placeholder="Enter custom instructions for the AI in this project..."
                  rows={4}
                  maxLength={10000}
                />
                <div className="gx-personality-actions">
                  <button className="gx-btn gx-btn-secondary" onClick={() => resetPersonality()}>
                    Reset to default
                  </button>
                  <button className="gx-btn gx-btn-primary" onClick={() => updatePersonality({ personalityName: personality.personalityName, personalityRole: personality.personalityRole, personalityTraits: personality.personalityTraits, personalityInstructions: personality.personalityInstructions, personalityStyle: personality.personalityStyle, personalityGoals: personality.personalityGoals, personalityRestrictions: personality.personalityRestrictions, personalityTechnicalPreferences: personality.personalityTechnicalPreferences })}>
                    Save personality
                  </button>
                </div>
              </Panel>

              <Panel className="gx-chat-panel">
                <ChatThread
                  messages={active.messages}
                  thinking={busy}
                  agentLabel={projectMode === "builder" ? "Engineer" : "Tutor"}
                  empty={
                    <div className="gx-empty">
                      <Hammer size={24} />
                      <h3>Describe the change you want</h3>
                      <p>The assistant will inspect, plan, implement and tell you how to verify it.</p>
                    </div>
                  }
                />
                <div className="gx-composer">
                  <textarea
                    className="gx-textarea"
                    value={input}
                    onFocus={() => !busy && setAgentActivity(forgeAgentId, "listening", { label: "listening" })}
                    onBlur={() => !busy && setAgentActivity(forgeAgentId, "idle")}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        void send();
                      }
                    }}
                    placeholder="Add a feature, paste an error, or ask for a plan…"
                    rows={3}
                    maxLength={8000}
                    disabled={busy}
                  />
                  <div className="gx-composer-actions">
                    <span>
                      <Terminal size={13} /> Nothing here runs without you
                    </span>
                    <button className="gx-btn gx-btn-primary" onClick={() => void send()} disabled={busy || !input.trim()}>
                      {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Send size={15} />} Send
                    </button>
                  </div>
                </div>
              </Panel>

              {active.history.length > 0 && (
                <div className="gx-footnote">
                  <History size={14} /> {active.history.length} version{active.history.length > 1 ? "s" : ""} recorded ·
                  every change is reversible.
                </div>
              )}
            </>
          ) : (
            <Panel>
              <div className="gx-empty gx-empty-lg">
                <Hammer size={28} />
                <h3>Forge is where you build</h3>
                <p>
                  Start a project and the assistant reads it before touching it, plans the change, implements it, and
                  tells you exactly how to verify the result.
                </p>
              </div>
            </Panel>
          )}
        </section>
      </div>
      </ModuleWorkspace>
    </Shell>
  );
}
