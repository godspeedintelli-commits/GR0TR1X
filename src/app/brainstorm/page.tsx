"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  BrainCircuit,
  Check,
  CheckCircle2,
  ChevronRight,
  Lightbulb,
  LoaderCircle,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import Shell from "@/components/Shell";
import ModuleWorkspace from "@/components/ModuleWorkspace";
import ImportPicker from "@/components/ImportPicker";
import type { MemoryRef } from "@/lib/types";
import { ChatThread } from "@/components/Chat";
import AgentCompanion from "@/components/agents3d/AgentCompanion";
import { AnimatedTabs } from "@/components/primitives";
import { Badge, Button, Field, Note, Panel } from "@/components/ui";
import ModeSelector, { useModuleMode } from "@/components/ModeSelector";
import { setAgentActivity } from "@/lib/agent-events";
import { getMode } from "@/lib/modes";
import { api, relative } from "@/lib/client";
import type { ChatMessage, DiscoveryStep, Finding, Notes } from "@/lib/types";

const BRAINSTORM_AGENT: Record<string, { id: string; label: string }> = {
  normal: { id: "thinker", label: "Thinker" },
  scratch: { id: "mentor", label: "Mentor" },
  sparring: { id: "challenger", label: "Challenger" },
  strategy: { id: "strategist", label: "Strategist" },
  research: { id: "researcher", label: "Researcher" },
};


type BrainSession = {
  id: string;
  mode: string;
  title: string;
  problem: string;
  status: string;
  currentStep: number;
  steps: DiscoveryStep[];
  messages: ChatMessage[];
  notes: Notes;
  findings: Finding[];
  review: string | null;
  updatedAt: string;
};

const NOTE_SECTIONS: { key: keyof Notes; label: string; hint: string }[] = [
  { key: "known", label: "What I know", hint: "Facts and starting points" },
  { key: "assumptions", label: "Assumptions", hint: "Ideas to test" },
  { key: "discoveries", label: "Discoveries", hint: "What you worked out" },
  { key: "corrections", label: "Corrections", hint: "What changed your mind" },
  { key: "questions", label: "Open questions", hint: "Still unresolved" },
];

const EMPTY_NOTES: Notes = { known: [], assumptions: [], discoveries: [], corrections: [], questions: [] };

export default function BrainstormPage() {
  const [mode, setMode] = useModuleMode("brainstorm");
  const activeMode = getMode("brainstorm", mode);
  const [sessions, setSessions] = useState<BrainSession[]>([]);
  const [active, setActive] = useState<BrainSession | null>(null);
  const [problem, setProblem] = useState("");
  const [importRefs, setImportRefs] = useState<MemoryRef[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"thread" | "notes" | "findings">("thread");
  const [noteDraft, setNoteDraft] = useState<{ key: keyof Notes; value: string } | null>(null);

  async function load() {
    try {
      const rows = await api<BrainSession[]>("brainstorm");
      setSessions(rows);
      if (rows.length) setActive((prev) => prev ?? rows[0]);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const activeAgent = BRAINSTORM_AGENT[active?.mode ?? mode] ?? BRAINSTORM_AGENT.normal;

  async function start() {
    if (problem.trim().length < 3) {
      setError("Bring a problem, an ambition or an idea.");
      return;
    }
    const agent = BRAINSTORM_AGENT[mode] ?? BRAINSTORM_AGENT.normal;
    setBusy(true);
    setError("");
    setAgentActivity(agent.id, "working", { label: "framing problem" });
    try {
      const session = await api<BrainSession>("brainstorm", {
        method: "POST",
        action: "create",
        body: { mode, problem: problem.trim(), importRefs },
      });
      setSessions((prev) => [session, ...prev]);
      setActive(session);
      setProblem("");
      setImportRefs([]);
      setTab("thread");
      setAgentActivity(agent.id, "success", { label: "ready", autoResetMs: 1800 });
    } catch (err) {
      setError((err as Error).message);
      setAgentActivity(agent.id, "error", { label: "error", autoResetMs: 2200 });
    } finally {
      setBusy(false);
    }
  }

  async function respond(intent: "continue" | "hint" | "finish" = "continue") {
    if (!active || busy) return;
    if (intent === "continue" && !input.trim()) return;
    setBusy(true);
    setError("");
    setAgentActivity(activeAgent.id, "thinking", { label: intent === "finish" ? "reviewing derivation" : "thinking" });
    try {
      const updated = await api<BrainSession>("brainstorm", {
        method: "POST",
        action: "respond",
        id: active.id,
        body: { text: input.trim() || "I would like a hint here.", intent },
      });
      setActive(updated);
      setSessions((prev) => prev.map((session) => (session.id === updated.id ? updated : session)));
      setInput("");
      setAgentActivity(activeAgent.id, "success", { label: "responded", autoResetMs: 1800 });
    } catch (err) {
      setError((err as Error).message);
      setAgentActivity(activeAgent.id, "error", { label: "check input", autoResetMs: 2200 });
    } finally {
      setBusy(false);
    }
  }

  async function updateNotes(notes: Notes) {
    if (!active) return;
    try {
      const updated = await api<BrainSession>("brainstorm", {
        method: "PATCH",
        action: "update",
        id: active.id,
        body: { notes },
      });
      setActive(updated);
      setSessions((prev) => prev.map((session) => (session.id === updated.id ? updated : session)));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function revisit(index: number) {
    if (!active) return;
    try {
      const updated = await api<BrainSession>("brainstorm", {
        method: "PATCH",
        action: "update",
        id: active.id,
        body: { currentStep: index },
      });
      setActive(updated);
      setSessions((prev) => prev.map((session) => (session.id === updated.id ? updated : session)));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function removeSession(session: BrainSession) {
    if (!window.confirm("Delete this session and its notes?")) return;
    try {
      await api("brainstorm", { method: "DELETE", action: "delete", id: session.id });
      const remaining = sessions.filter((entry) => entry.id !== session.id);
      setSessions(remaining);
      if (active?.id === session.id) setActive(remaining[0] ?? null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const isScratch = active?.mode === "scratch";

  return (
    <Shell env="brainstorm" title="Brainstorm">
      <ModuleWorkspace module="brainstorm" topic={active?.problem || problem}>
      <div className="gx-page gx-split">
        <aside className="gx-side">
          <ModeSelector module="brainstorm" value={mode} onChange={setMode} />

          <Panel title={activeMode.label} subtitle={activeMode.description}>
            <Field label="What do you want to work on?">
              <textarea
                className="gx-textarea"
                value={problem}
                onChange={(event) => setProblem(event.target.value)}
                placeholder={
                  mode === "scratch"
                    ? "How does electricity work?"
                    : mode === "sparring"
                      ? "Should we take this job offer?"
                      : mode === "strategy"
                        ? "I want to launch a side project in six months"
                        : mode === "research"
                          ? "How do retrieval practices affect long-term memory?"
                          : "Break down this problem with me"
                }
                maxLength={3000}
                rows={4}
              />
            </Field>
            <ImportPicker value={importRefs} onChange={setImportRefs} hint="Think with the context of a lesson, an earlier session, a project or a simulation. Your thinking partner will treat it as your own earlier work, not as established fact." />
            <Button variant="primary" onClick={() => void start()} disabled={busy} className="gx-btn-block">
              {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Plus size={15} />} Start {activeMode.label}
            </Button>
            <Note tone="info">Each session keeps its own mode — switching the selector never changes or closes existing work.</Note>
            {error && <div className="gx-error">{error}</div>}
          </Panel>

          <Panel title="Brainstorm history" subtitle="Shared across every mode">
            {sessions.length ? (
              <ul className="gx-list">
                {sessions.map((session) => (
                  <li key={session.id}>
                    <button className={active?.id === session.id ? "active" : ""} onClick={() => setActive(session)}>
                      <BrainCircuit size={14} />
                      <span>
                        <b>{session.title}</b>
                        <small>
                          {session.mode} · {relative(session.updatedAt)}
                        </small>
                      </span>
                    </button>
                    <button className="gx-list-remove" onClick={() => void removeSession(session)} title="Delete session">
                      <Trash2 size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="gx-muted">No sessions yet.</p>
            )}
          </Panel>
        </aside>

        <section className="gx-main-col">
          <AgentCompanion
            agentId={activeAgent.id}
            subtitle={getMode("brainstorm", active?.mode ?? mode).description}
          />
          {active ? (
            <>
              <header className="gx-session-head">
                <div>
                  <span className="gx-eyebrow">
                    <Sparkles size={13} /> BRAINSTORM · {getMode("brainstorm", active.mode).label.toUpperCase()}
                  </span>
                  <h1>{active.title}</h1>
                  <p>{active.problem}</p>
                </div>
                <div className="gx-session-tools">
                  {active.status === "completed" ? <Badge tone="good">completed</Badge> : <Badge tone="accent">in progress</Badge>}
                </div>
              </header>

              {isScratch && active.steps.length > 0 && (
                <div className="gx-progress">
                  {active.steps.map((step, index) => (
                    <button
                      key={index}
                      className={`gx-progress-step ${step.status}`}
                      onClick={() => void revisit(index)}
                      title={index <= active.currentStep ? "Revisit this step" : "Keep exploring to reach it"}
                    >
                      <span className="gx-progress-bubble">
                        {step.status === "complete" ? <Check size={13} /> : String(index + 1).padStart(2, "0")}
                      </span>
                      <span>
                        <b>{step.title}</b>
                        <small>{step.note}</small>
                      </span>
                      {index < active.steps.length - 1 && <ChevronRight size={14} className="gx-progress-arrow" />}
                    </button>
                  ))}
                </div>
              )}

              <AnimatedTabs
                layoutId="gx-brainstorm-tabs"
                ariaLabel="Brainstorm workspace tabs"
                value={tab}
                onChange={(next) => setTab(next as typeof tab)}
                tabs={[
                  { id: "thread", label: "Dialogue" },
                  {
                    id: "notes",
                    label: "Notes",
                    badge: active.notes ? <span className="gx-tab-count">{countNotes(active.notes)}</span> : undefined,
                  },
                  {
                    id: "findings",
                    label: "Findings",
                    badge: active.findings.length > 0 ? <span className="gx-tab-count">{active.findings.length}</span> : undefined,
                  },
                ]}
              />

              {tab === "thread" && (
                <Panel className="gx-chat-panel">
                  <ChatThread
                    messages={active.messages}
                    thinking={busy}
                    agentLabel={activeAgent.label}
                    empty={
                      <div className="gx-empty">
                        <Sparkles size={24} />
                        <h3>Your thinking partner is ready</h3>
                        <p>One question at a time — you do the thinking.</p>
                      </div>
                    }
                  />

                  {active.review && (
                    <div className="gx-review">
                      <div className="gx-review-head">
                        <CheckCircle2 size={18} /> DERIVATION REVIEW
                      </div>
                      <h3>Your own derivation, evaluated</h3>
                      <p>{active.review}</p>
                    </div>
                  )}

                  <div className="gx-composer">
                    <textarea
                      className="gx-textarea"
                      value={input}
                      onFocus={() => !busy && setAgentActivity(activeAgent.id, "listening", { label: "listening" })}
                      onBlur={() => !busy && setAgentActivity(activeAgent.id, "idle")}
                      onChange={(event) => setInput(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey) {
                          event.preventDefault();
                          void respond();
                        }
                      }}
                      placeholder={
                        isScratch
                          ? "Write your reasoning, assumptions and attempts…"
                          : "Think out loud — what are you trying to decide?"
                      }
                      rows={3}
                      maxLength={8000}
                      disabled={busy}
                    />
                    <div className="gx-composer-actions">
                      <span>Enter to send · Shift + Enter for a new line</span>
                      <div className="gx-composer-tools">
                        {isScratch && (
                          <button className="gx-btn gx-btn-ghost" onClick={() => void respond("hint")} disabled={busy}>
                            <Lightbulb size={15} /> Hint
                          </button>
                        )}
                        {isScratch && (
                          <button className="gx-btn gx-btn-ghost" onClick={() => void respond("finish")} disabled={busy}>
                            <CheckCircle2 size={15} /> Review my reasoning
                          </button>
                        )}
                        <button className="gx-btn gx-btn-primary" onClick={() => void respond()} disabled={busy || !input.trim()}>
                          {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Send size={15} />} Send
                        </button>
                      </div>
                    </div>
                  </div>
                </Panel>
              )}

              {tab === "notes" && (
                <Panel title="Your thinking notes" subtitle="The problem, what you know, your assumptions, discoveries and open questions">
                  <div className="gx-notes">
                    {NOTE_SECTIONS.map((section) => (
                      <div className="gx-note-block" key={section.key}>
                        <div className="gx-note-head">
                          <b>{section.label}</b>
                          <small>{section.hint}</small>
                          <button
                            onClick={() => setNoteDraft(noteDraft?.key === section.key ? null : { key: section.key, value: "" })}
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                        <ul>
                          {active.notes[section.key].map((item, index) => (
                            <li key={`${index}-${item}`}>
                              <span>{item}</span>
                              <button
                                onClick={() =>
                                  void updateNotes({
                                    ...active.notes,
                                    [section.key]: active.notes[section.key].filter((_, position) => position !== index),
                                  })
                                }
                              >
                                <X size={12} />
                              </button>
                            </li>
                          ))}
                        </ul>
                        {noteDraft?.key === section.key && (
                          <div className="gx-note-input">
                            <input
                              autoFocus
                              value={noteDraft.value}
                              onChange={(event) => setNoteDraft({ key: section.key, value: event.target.value })}
                              onKeyDown={(event) => {
                                if (event.key === "Enter" && noteDraft.value.trim()) {
                                  void updateNotes({
                                    ...active.notes,
                                    [section.key]: [...active.notes[section.key], noteDraft.value.trim()],
                                  });
                                  setNoteDraft(null);
                                }
                              }}
                              placeholder="Add a thought…"
                              maxLength={500}
                            />
                            <button
                              onClick={() => {
                                if (!noteDraft.value.trim()) return;
                                void updateNotes({
                                  ...active.notes,
                                  [section.key]: [...active.notes[section.key], noteDraft.value.trim()],
                                });
                                setNoteDraft(null);
                              }}
                            >
                              <Check size={14} />
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <Note tone="info">
                    Notes stay editable. Change an assumption whenever your thinking changes — the record follows you.
                  </Note>
                </Panel>
              )}

              {tab === "findings" && (
                <Panel title="Findings" subtitle="Labelled by kind so you can see what is solid and what is not">
                  {active.findings.length ? (
                    <ul className="gx-findings">
                      {active.findings.map((finding, index) => (
                        <li key={index}>
                          <Badge tone={finding.kind === "fact" ? "good" : finding.kind === "assumption" ? "warn" : "neutral"}>
                            {finding.kind}
                          </Badge>
                          <span>{finding.text}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="gx-muted">Findings appear here as the session develops.</p>
                  )}
                </Panel>
              )}
            </>
          ) : (
            <Panel>
              <div className="gx-empty gx-empty-lg">
                <BrainCircuit size={28} />
                <h3>Brainstorm is where you think</h3>
                <p>
                  Pick a mode. The thinking partner will help you frame the problem, explore options and challenge weak
                  reasoning — without pretending everything you believe is right.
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

function countNotes(notes: Notes) {
  return notes.known.length + notes.assumptions.length + notes.discoveries.length + notes.corrections.length + notes.questions.length;
}
