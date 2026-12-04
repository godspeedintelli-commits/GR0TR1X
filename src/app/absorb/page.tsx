"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  Lightbulb,
  LoaderCircle,
  Plus,
  Send,
  Sliders,
  Sparkles,
} from "lucide-react";
import Shell from "@/components/Shell";
import ModuleWorkspace from "@/components/ModuleWorkspace";
import ImportPicker from "@/components/ImportPicker";
import type { MemoryRef } from "@/lib/types";
import { ChatThread } from "@/components/Chat";
import AgentCompanion from "@/components/agents3d/AgentCompanion";
import { Badge, Button, Field, Note, Panel, Slider, Toggle } from "@/components/ui";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import ModeSelector, { useModuleMode } from "@/components/ModeSelector";
import DiscoveryWorkspace from "@/components/DiscoveryWorkspace";
import { setAgentActivity } from "@/lib/agent-events";
import { getMode, mayExplain } from "@/lib/modes";
import { api, relative } from "@/lib/client";
import type { AbsorbSessionRecord, Controls, SourceDoc } from "@/lib/types";

type AbsorbSession = AbsorbSessionRecord;

const DEFAULT_CONTROLS: Controls = {
  difficulty: 3,
  depth: 3,
  length: 3,
  examples: 2,
  visuals: true,
  socratic: true,
  practice: 3,
  style: "clear",
};

export default function AbsorbPage() {
  const [topic, setTopic] = useState("");
  const [goal, setGoal] = useState("");
  const [material, setMaterial] = useState("");
  const [materialName, setMaterialName] = useState("");
  const [importRefs, setImportRefs] = useState<MemoryRef[]>([]);
  const [controls, setControls] = useState<Controls>(DEFAULT_CONTROLS);
  const [showControls, setShowControls] = useState(false);
  const [sessions, setSessions] = useState<AbsorbSession[]>([]);
  const [active, setActive] = useState<AbsorbSession | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [mode, setMode] = useModuleMode("absorb");
  const activeMode = getMode("absorb", mode);

  async function load() {
    try {
      const [rows, prefs] = await Promise.all([
        api<AbsorbSession[]>("absorb"),
        api<Controls>("preferences"),
      ]);
      setSessions(rows);
      if (prefs) {
        setControls({
          difficulty: prefs.difficulty,
          depth: prefs.depth,
          length: prefs.length,
          examples: prefs.examples,
          visuals: prefs.visuals,
          socratic: prefs.socratic,
          practice: prefs.practice,
          style: prefs.style,
        });
      }
      if (rows.length && !active) setActive(rows[0]);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const companionAgentId =
    (active?.mode ?? mode) === "intuitive"
      ? active?.discovery && mayExplain(active.discovery.stage)
        ? "tutor"
        : "mentor"
      : "tutor";

  async function start() {
    if (topic.trim().length < 2) {
      setError("Name a topic, question or skill you want to learn.");
      return;
    }
    setBusy(true);
    setError("");
    setAgentActivity(companionAgentId, "working", { label: "planning session" });
    try {
      const sources: SourceDoc[] = material.trim()
        ? [{ id: "src-1", name: materialName.trim() || "Pasted material", kind: "text", excerpt: material.slice(0, 4000) }]
        : [];
      const session = await api<AbsorbSession>("absorb", {
        method: "POST",
        action: "create",
        body: { topic: topic.trim(), goal: goal.trim(), mode, controls: mode === "guided" ? controls : undefined, sources, importRefs },
      });
      setSessions((prev) => [session, ...prev]);
      setActive(session);
      setTopic("");
      setGoal("");
      setMaterial("");
      setMaterialName("");
      setImportRefs([]);
      setAgentActivity(companionAgentId, "success", { label: "ready", autoResetMs: 1800 });
    } catch (err) {
      setError((err as Error).message);
      setAgentActivity(companionAgentId, "error", { label: "needs attention", autoResetMs: 2200 });
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!active || !input.trim() || busy) return;
    setBusy(true);
    setError("");
    setAgentActivity(companionAgentId, "thinking", { label: "evaluating attempt" });
    try {
      const updated = await api<AbsorbSession>("absorb", {
        method: "POST",
        action: "respond",
        id: active.id,
        body: { text: input.trim() },
      });
      setActive(updated);
      setSessions((prev) => prev.map((session) => (session.id === updated.id ? updated : session)));
      setInput("");
      setAgentActivity(companionAgentId, "success", { label: "responded", autoResetMs: 1800 });
    } catch (err) {
      setError((err as Error).message);
      setAgentActivity(companionAgentId, "error", { label: "could not respond", autoResetMs: 2200 });
    } finally {
      setBusy(false);
    }
  }

  async function saveToVault() {
    if (!active) return;
    try {
      await api("vault", {
        method: "POST",
        action: "create",
        body: {
          title: `Learning note: ${active.topic}`,
          body: active.messages.map((entry) => `${entry.role}: ${entry.text}`).join("\n\n"),
          kind: "explanation",
          tags: ["absorb", active.topic],
          source: "Absorb",
        },
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2600);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <Shell env="absorb" title="Absorb">
      <ModuleWorkspace module="absorb" topic={active?.topic || topic}>
      <div className="gx-page gx-split">
        <aside className="gx-side">
          <ModeSelector module="absorb" value={mode} onChange={setMode} />

          <Panel title={mode === "intuitive" ? "Start a discovery" : "Start a learning session"}>
            {mode === "intuitive" && (
              <Note tone="info">
                {activeMode.description} You observe, predict, experiment and derive first — the accepted account arrives after
                your own discovery, and the whole topic is covered.
              </Note>
            )}
            <Field
              label="What do you want to understand?"
              hint={mode === "intuitive" ? "The mentor will build a coverage map, then guide you to derive it." : "A topic, a question, a skill — or an exam to prepare for."}
            >
              <input
                className="gx-input"
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
                placeholder="Learn Python, understand quantum mechanics…"
                maxLength={300}
              />
            </Field>
            <Field label="What is it for?" hint="Optional — goals let the tutor pitch the level correctly.">
              <input
                className="gx-input"
                value={goal}
                onChange={(event) => setGoal(event.target.value)}
                placeholder="Build a data pipeline for my job"
                maxLength={300}
              />
            </Field>
            <Field label="Learning material (optional)" hint="Paste notes or text. The tutor separates material from its own knowledge.">
              <input
                className="gx-input gx-input-sm"
                value={materialName}
                onChange={(event) => setMaterialName(event.target.value)}
                placeholder="Source name"
              />
              <textarea
                className="gx-textarea gx-textarea-sm"
                value={material}
                onChange={(event) => setMaterial(event.target.value)}
                placeholder="Paste the material you want to learn from…"
                maxLength={4000}
              />
            </Field>
            <button className="gx-btn gx-btn-ghost gx-btn-block" onClick={() => setShowControls((value) => !value)}>
              <Sliders size={15} /> Learning controls
              {showControls ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
            {mode === "guided" && showControls && (
              <div className="gx-controls">
                <Slider label="Explanation difficulty" value={controls.difficulty} onChange={(value) => setControls({ ...controls, difficulty: value })} />
                <Slider label="Technical depth" value={controls.depth} onChange={(value) => setControls({ ...controls, depth: value })} />
                <Slider label="Response length" value={controls.length} onChange={(value) => setControls({ ...controls, length: value })} />
                <Slider label="Examples" min={0} max={6} value={controls.examples} onChange={(value) => setControls({ ...controls, examples: value })} />
                <Slider label="Practice intensity" min={0} max={5} value={controls.practice} onChange={(value) => setControls({ ...controls, practice: value })} />
                <Toggle
                  label="Visual explanations"
                  description="Ask for diagrams and mental models"
                  checked={controls.visuals}
                  onChange={(value) => setControls({ ...controls, visuals: value })}
                />
                <Toggle
                  label="Socratic questioning"
                  description="Questions instead of lectures"
                  checked={controls.socratic}
                  onChange={(value) => setControls({ ...controls, socratic: value })}
                />
                <Field label="Teaching style">
                  <AnimatedSelect
                    ariaLabel="Teaching style"
                    value={controls.style}
                    onValueChange={(value) => setControls({ ...controls, style: value })}
                    options={[
                      { value: "clear", label: "Clear and direct" },
                      { value: "socratic", label: "Socratic" },
                      { value: "analogy", label: "Analogy heavy" },
                      { value: "rigorous", label: "Rigorous / academic" },
                      { value: "practical", label: "Practical and applied" },
                      { value: "visual", label: "Visual and intuitive" },
                    ]}
                  />
                </Field>
                <Note tone="info">These change how the tutor teaches, not just how it phrases answers.</Note>
              </div>
            )}
            <ImportPicker value={importRefs} onChange={setImportRefs} hint="Learn from another lesson, a thinking session, a project, a simulation or a saved note — the tutor will use it as source material and label it as imported." />
            <Button variant="primary" onClick={() => void start()} disabled={busy} className="gx-btn-block">
              {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Sparkles size={15} />}
              {mode === "intuitive" ? "Start discovering" : "Start learning"}
            </Button>
            {error && <div className="gx-error">{error}</div>}
          </Panel>

          <Panel title="Your sessions">
            {sessions.length ? (
              <ul className="gx-list">
                {sessions.map((session) => (
                  <li key={session.id}>
                    <button className={active?.id === session.id ? "active" : ""} onClick={() => setActive(session)}>
                      <BookOpen size={14} />
                      <span>
                        <b>{session.topic}</b>
                        <small>
                          {session.mode === "intuitive" ? "intuitive" : "guided"} · {relative(session.updatedAt)}
                        </small>
                      </span>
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
            agentId={companionAgentId}
            subtitle={
              (active?.mode ?? mode) === "intuitive"
                ? companionAgentId === "tutor"
                  ? "Formalization unlocked — connecting your derivations to accepted concepts."
                  : "Discovery Mentor guides through observation and experiments without spoiling the concept."
                : "Tutor paces explanations from your background and checks real understanding."
            }
          />
          {active ? (
            <>
              <header className="gx-session-head">
                <div>
                  <span className="gx-eyebrow">
                    <BookOpen size={13} /> ABSORB · {active.mode === "intuitive" ? "LEARN INTUITIVELY" : "GUIDED LEARNING"}
                  </span>
                  <h1>{active.topic}</h1>
                  {active.goal && <p>{active.goal}</p>}
                </div>
                <div className="gx-session-tools">
                  <Button variant="ghost" onClick={() => void saveToVault()}>
                    {saved ? <Check size={15} /> : <Lightbulb size={15} />} {saved ? "Saved" : "Save to vault"}
                  </Button>
                </div>
              </header>

              {active.mode === "intuitive" ? (
                <DiscoveryWorkspace
                  session={active}
                  onSession={(next) => {
                    setActive(next);
                    setSessions((prev) => prev.map((item) => (item.id === next.id ? next : item)));
                  }}
                />
              ) : (
              <>
              {active.sources.length > 0 && (
                <div className="gx-materials">
                  {active.sources.map((source) => (
                    <span key={source.id} className="gx-chip">
                      <FileText size={13} /> {source.name}
                    </span>
                  ))}
                </div>
              )}

              <Panel className="gx-chat-panel">
                <ChatThread
                  messages={active.messages}
                  thinking={busy}
                  agentLabel="Tutor"
                  empty={
                    <div className="gx-empty">
                      <BookOpen size={24} />
                      <h3>Ready when you are</h3>
                      <p>The tutor will start by finding out what you already know.</p>
                    </div>
                  }
                />
                <div className="gx-composer">
                  <textarea
                    className="gx-textarea"
                    value={input}
                    onFocus={() => !busy && setAgentActivity("tutor", "listening", { label: "listening" })}
                    onBlur={() => !busy && setAgentActivity("tutor", "idle")}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        void send();
                      }
                    }}
                    placeholder="Write your attempt, your question, or what you think the answer is…"
                    rows={3}
                    maxLength={8000}
                    disabled={busy}
                  />
                  <div className="gx-composer-actions">
                    <span>Enter to send · Shift + Enter for a new line</span>
                    <button className="gx-btn gx-btn-primary" onClick={() => void send()} disabled={busy || !input.trim()}>
                      {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Send size={15} />} Send
                    </button>
                  </div>
                </div>
              </Panel>

              {active.concepts.length > 0 && (
                <Panel title="Concepts introduced" subtitle="Tracked in your learner model with evidence, not opinions">
                  <div className="gx-chips">
                    {active.concepts.map((concept) => (
                      <Badge key={concept} tone="accent">
                        {concept}
                      </Badge>
                    ))}
                  </div>
                </Panel>
              )}
              </>
              )}
            </>
          ) : (
            <Panel>
              <div className="gx-empty gx-empty-lg">
                <BookOpen size={28} />
                <h3>Absorb is where you learn</h3>
                <p>
                  Give it a topic. It will find out what you already know, teach one idea at a time, and check your
                  understanding with retrieval, explanation and application.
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
