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
import { Badge, Button, Field, Note, Panel } from "@/components/ui";
import ModeSelector, { useModuleMode } from "@/components/ModeSelector";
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

  async function load() {
    try {
      const rows = await api<Project[]>("forge");
      setProjects(rows);
      setActive((prev) => prev ?? rows[0] ?? null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function create() {
    if (name.trim().length < 2 || goal.trim().length < 3) {
      setError("Give the project a name and a goal.");
      return;
    }
    setBusy(true);
    setError("");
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
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!active || !input.trim() || busy) return;
    setBusy(true);
    setError("");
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
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function restore(versionId: string) {
    if (!active) return;
    try {
      const updated = await api<Project>("forge", {
        method: "POST",
        action: "restore",
        id: active.id,
        body: { versionId },
      });
      setActive(updated);
      setProjects((prev) => prev.map((project) => (project.id === updated.id ? updated : project)));
    } catch (err) {
      setError((err as Error).message);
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
              <select className="gx-select" value={stack} onChange={(event) => setStack(event.target.value)}>
                <option>TypeScript</option>
                <option>JavaScript</option>
                <option>Python</option>
                <option>Go</option>
                <option>Rust</option>
              </select>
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
                    <pre className="gx-code">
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

              <Panel className="gx-chat-panel">
                <ChatThread
                  messages={active.messages}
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
