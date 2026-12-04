"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  CheckCircle2,
  Circle,
  FlaskConical,
  Lightbulb,
  LoaderCircle,
  Map as MapIcon,
  Send,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";
import { AnimatedTabs } from "@/components/primitives";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { Badge, Button, Meter, Note, Panel } from "@/components/ui";
import { setAgentActivity } from "@/lib/agent-events";
import { api } from "@/lib/client";
import { DISCOVERY_STAGES, FORMALIZE_STAGE, mayExplain } from "@/lib/modes";
import { MOTION_EASE, useReducedMotion } from "@/lib/motion";
import type { AbsorbSessionRecord, DiscoveryState, SimResult } from "@/lib/types";

type LibrarySim = {
  id: string;
  title: string;
  request: string;
  spec: {
    summary: string;
    explanation: string;
    kind: string;
    axis: { label: string; min: number; max: number; samples: number };
    parameters: { key: string; label: string; min: number; max: number; step: number; default: number; unit?: string }[];
  };
};
type SimRun = { run: { result: SimResult; params: Record<string, number> }; explanation: string };

const EMPTY: DiscoveryState = {
  stage: 0,
  hintLevel: 0,
  objectives: [],
  prerequisites: [],
  observations: [],
  predictions: [],
  assumptions: [],
  discoveries: [],
  misconceptions: [],
  experiments: [],
  verdicts: [],
  formalization: null,
  assessment: null,
};

type BoardKey = "observations" | "assumptions" | "discoveries" | "misconceptions";

const BOARD: { key: BoardKey; label: string; hint: string }[] = [
  { key: "observations", label: "Observations", hint: "What you actually noticed" },
  { key: "assumptions", label: "Assumptions", hint: "What you are taking as given" },
  { key: "discoveries", label: "Discoveries", hint: "What you worked out" },
  { key: "misconceptions", label: "Corrected", hint: "What you had to give up" },
];

export default function DiscoveryWorkspace({
  session,
  onSession,
}: {
  session: AbsorbSessionRecord;
  onSession: (next: AbsorbSessionRecord) => void;
}) {
  const [state, setState] = useState<DiscoveryState>(session.discovery ?? EMPTY);
  const [input, setInput] = useState("");
  const [tab, setTab] = useState<"board" | "coverage" | "experiments" | "formalize">("board");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [models, setModels] = useState<LibrarySim[]>([]);
  const [modelId, setModelId] = useState("");
  const [params, setParams] = useState<Record<string, number>>({});
  const [prediction, setPrediction] = useState("");
  const [simRun, setSimRun] = useState<SimRun | null>(null);
  const [boardDraft, setBoardDraft] = useState<{ key: BoardKey; value: string } | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});

  useEffect(() => {
    setState(session.discovery ?? EMPTY);
  }, [session.id, session.discovery]);

  useEffect(() => {
    api<{ library: LibrarySim[] }>("sim")
      .then((data) => {
        setModels(data.library);
        if (data.library[0]) {
          setModelId(data.library[0].id);
          setParams(Object.fromEntries(data.library[0].spec.parameters.map((param) => [param.key, param.default])));
        }
      })
      .catch(() => setModels([]));
  }, []);

  const model = models.find((entry) => entry.id === modelId) ?? null;
  const formalizeIndex = FORMALIZE_STAGE;
  const progress = useMemo(() => {
    const derived = state.objectives.filter((objective) => objective.status === "derived" || objective.status === "formalized").length;
    return { derived, total: state.objectives.length };
  }, [state.objectives]);

  async function persist(patch: Partial<DiscoveryState>) {
    const next = { ...state, ...patch };
    setState(next);
    try {
      const updated = await api<AbsorbSessionRecord>("absorb", { method: "PATCH", action: "update", id: session.id, body: patch });
      onSession(updated);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const reduced = useReducedMotion();
  const activeAgent = mayExplain(state.stage) ? "tutor" : "mentor";

  async function send(intent: "continue" | "hint" = "continue") {
    if (!input.trim() && intent === "continue") return;
    setBusy(true);
    setError("");
    setAgentActivity(activeAgent, "thinking", { label: intent === "hint" ? "preparing hint" : "checking reasoning" });
    try {
      const updated = await api<AbsorbSessionRecord>("absorb", {
        method: "POST",
        action: "respond",
        id: session.id,
        body: { text: input.trim() || "I'm stuck — give me a hint.", intent },
      });
      onSession(updated);
      setState(updated.discovery ?? EMPTY);
      setInput("");
      setAgentActivity(activeAgent, "success", { label: "updated stage", autoResetMs: 1800 });
    } catch (err) {
      setError((err as Error).message);
      setAgentActivity(activeAgent, "error", { label: "check input", autoResetMs: 2200 });
    } finally {
      setBusy(false);
    }
  }

  async function runExperiment() {
    if (!model) return;
    setBusy(true);
    setError("");
    setAgentActivity(activeAgent, "working", { label: "running experiment" });
    try {
      const output = await api<{ session: AbsorbSessionRecord; result: SimResult }>("absorb", {
        method: "POST",
        action: "experiment",
        id: session.id,
        body: { simulationId: model.id, params, prediction },
      });
      onSession(output.session);
      setState(output.session.discovery ?? EMPTY);
      setSimRun({ run: { result: output.result, params }, explanation: output.result.summary });
      setPrediction("");
      setTab("experiments");
      setAgentActivity(activeAgent, "success", { label: "experiment logged", autoResetMs: 1800 });
    } catch (err) {
      setError((err as Error).message);
      setAgentActivity(activeAgent, "error", { label: "experiment failed", autoResetMs: 2200 });
    } finally {
      setBusy(false);
    }
  }

  async function formalize() {
    setBusy(true);
    setError("");
    setAgentActivity("tutor", "working", { label: "formalizing derivation" });
    try {
      const updated = await api<AbsorbSessionRecord>("absorb", { method: "POST", action: "formalize", id: session.id });
      onSession(updated);
      setState(updated.discovery ?? EMPTY);
      setTab("formalize");
      setAgentActivity("tutor", "success", { label: "formalized", autoResetMs: 2000 });
    } catch (err) {
      setError((err as Error).message);
      setAgentActivity("tutor", "error", { label: "cannot formalize yet", autoResetMs: 2200 });
    } finally {
      setBusy(false);
    }
  }

  async function submitAssessment() {
    const questions = [...(state.assessment?.retrieval ?? []), ...(state.assessment?.applications ?? [])];
    const payload = questions.map((prompt) => ({ prompt, answer: answers[prompt] ?? "" })).filter((entry) => entry.answer.trim());
    if (!payload.length) {
      setError("Answer at least one question.");
      return;
    }
    setBusy(true);
    setError("");
    setAgentActivity("examiner", "working", { label: "grading mastery" });
    setAgentActivity(activeAgent, "working", { label: "reviewing answers" });
    try {
      const updated = await api<AbsorbSessionRecord>("absorb", { method: "POST", action: "assess", id: session.id, body: { answers: payload } });
      onSession(updated);
      setState(updated.discovery ?? EMPTY);
      setAgentActivity(activeAgent, "success", { label: "graded", autoResetMs: 2000 });
    } catch (err) {
      setError((err as Error).message);
      setAgentActivity(activeAgent, "error", { label: "grading error", autoResetMs: 2200 });
    } finally {
      setBusy(false);
    }
  }

  function addBoardItem(key: BoardKey, value: string) {
    if (!value.trim()) return;
    void persist({ [key]: [...state[key], value.trim()].slice(-40) } as Partial<DiscoveryState>);
    setBoardDraft(null);
  }

  const assessment = state.assessment;
  const stage = DISCOVERY_STAGES[Math.min(state.stage, DISCOVERY_STAGES.length - 1)];

  return (
    <div className="gx-discovery">
      {/* progression */}
      <div className="gx-stage-rail" aria-label="Discovery progression">
        {DISCOVERY_STAGES.map((entry, index) => {
          const status = index < state.stage ? "done" : index === state.stage ? "current" : "ahead";
          return (
            <div className={`gx-stage ${status}`} key={entry.key} title={entry.directive}>
              <span className="gx-stage-dot">{index < state.stage ? <CheckCircle2 size={12} /> : String(index + 1).padStart(2, "0")}</span>
              <span className="gx-stage-name">{entry.label}</span>
            </div>
          );
        })}
      </div>

      <div className="gx-discovery-grid">
        <section className="gx-discovery-main">
          <div className="gx-discovery-head">
            <div>
              <span className="gx-eyebrow">
                <Sparkles size={13} /> LEARN INTUITIVELY · {stage.label.toUpperCase()}
              </span>
              <h2>{session.topic}</h2>
              <p>{stage.learnerAction}</p>
            </div>
            <div className="gx-discovery-meta">
              <Badge tone="accent">stage {state.stage + 1}/10</Badge>
              <Badge tone={state.hintLevel > 4 ? "warn" : "neutral"}>hints {state.hintLevel}/8</Badge>
            </div>
          </div>

          <div className="gx-discovery-thread">
            {session.messages.map((message) => {
              const meta = (message.meta ?? {}) as Record<string, unknown>;
              const verdict = typeof meta.verdict === "string" ? meta.verdict : "";
              const mistake = typeof meta.mistake === "string" ? meta.mistake : "";
              const isUser = message.role === "user";
              return (
                <motion.article
                  key={message.id}
                  initial={reduced ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={reduced ? { duration: 0 } : { duration: 0.24, ease: MOTION_EASE.editorial }}
                  className={`gx-dmsg ${isUser ? "user" : "bot"} ${verdict === "incorrect" ? "flagged" : ""}`}
                >
                  <div className="gx-dmsg-top">
                    <b>{isUser ? "You" : "Discovery mentor"}</b>
                    {typeof meta.stageKey === "string" && <span>{meta.stageKey}</span>}
                    {verdict && <Badge tone={verdict === "correct" ? "good" : verdict === "partial" ? "warn" : verdict === "incorrect" ? "bad" : "neutral"}>{verdict}</Badge>}
                  </div>
                  <div className="gx-dmsg-text">{message.text.split("\n\n").map((part, index) => <p key={index}>{part}</p>)}</div>
                  {mistake && (
                    <div className="gx-dmsg-mistake">
                      <TriangleAlert size={13} /> {mistake}
                    </div>
                  )}
                </motion.article>
              );
            })}
          </div>

          <div className="gx-discovery-composer">
            <textarea
              className="gx-textarea"
              value={input}
              onFocus={() => !busy && setAgentActivity(activeAgent, "listening", { label: "listening" })}
              onBlur={() => !busy && setAgentActivity(activeAgent, "idle")}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send();
                }
              }}
              placeholder={`Your working area — ${stage.learnerAction.toLowerCase()}`}
              rows={3}
              maxLength={8000}
              disabled={busy}
            />
            <div className="gx-submit-row">
              <span>{mayExplain(state.stage) ? "Explanations are allowed from here." : "The mentor will not hand you the established explanation yet."}</span>
              <div className="gx-composer-tools">
                <Button variant="ghost" onClick={() => void send("hint")} disabled={busy}>
                  <Lightbulb size={15} /> Escalating hint
                </Button>
                <Button variant="primary" onClick={() => void send()} disabled={busy || !input.trim()}>
                  {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Send size={15} />} Send reasoning
                </Button>
              </div>
            </div>
          </div>
          {error && <div className="gx-error">{error}</div>}
        </section>

        <aside className="gx-discovery-side">
          <AnimatedTabs
            compact
            layoutId="gx-discovery-side-tabs"
            ariaLabel="Discovery tools"
            value={tab}
            onChange={(next) => setTab(next as typeof tab)}
            tabs={[
              { id: "board", label: "Board" },
              { id: "coverage", label: "Coverage" },
              { id: "experiments", label: "Experiments" },
              { id: "formalize", label: "Formalize" },
            ]}
          />

          {tab === "board" && (
            <Panel className="gx-discovery-panel">
              {BOARD.map((section) => (
                <div className="gx-note-block" key={section.key}>
                  <div className="gx-note-head">
                    <b>{section.label}</b>
                    <small>{section.hint}</small>
                    <button onClick={() => setBoardDraft(boardDraft?.key === section.key ? null : { key: section.key, value: "" })} aria-label={`Add ${section.label}`}>
                      +
                    </button>
                  </div>
                  <ul>
                    {state[section.key].map((item, index) => (
                      <li key={`${section.key}-${index}`}>
                        <span>{item}</span>
                        <button onClick={() => void persist({ [section.key]: state[section.key].filter((_, position) => position !== index) } as Partial<DiscoveryState>)}>
                          <X size={12} />
                        </button>
                      </li>
                    ))}
                  </ul>
                  {boardDraft?.key === section.key && (
                    <div className="gx-note-input">
                      <input
                        autoFocus
                        value={boardDraft.value}
                        onChange={(event) => setBoardDraft({ key: section.key, value: event.target.value })}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") addBoardItem(section.key, boardDraft.value);
                          if (event.key === "Escape") setBoardDraft(null);
                        }}
                        placeholder="Add a thought…"
                        maxLength={400}
                      />
                      <button onClick={() => addBoardItem(section.key, boardDraft.value)}>✓</button>
                    </div>
                  )}
                </div>
              ))}
            </Panel>
          )}

          {tab === "coverage" && (
            <Panel className="gx-discovery-panel" title="Topic coverage" subtitle="Every essential idea is tracked so one interesting corner cannot crowd out the rest">
              <div className="gx-coverage-top">
                <Meter value={progress.total ? progress.derived / progress.total : 0} />
                <small>
                  {progress.derived} of {progress.total || "—"} objectives reached
                </small>
              </div>
              <ul className="gx-coverage">
                {state.objectives.map((objective) => (
                  <li key={objective.id}>
                    <span className={`gx-cov-dot ${objective.status}`}>{objective.status === "unexplored" ? <Circle size={11} /> : <CheckCircle2 size={12} />}</span>
                    <div>
                      <b>{objective.title}</b>
                      <small>{objective.status}{objective.essential ? " · essential" : ""}</small>
                    </div>
                    <button
                      onClick={() =>
                        void persist({
                          objectives: state.objectives.map((entry) =>
                            entry.id === objective.id ? { ...entry, status: entry.status === "derived" || entry.status === "formalized" ? "exploring" : "derived" } : entry,
                          ),
                        })
                      }
                      title="Mark reached / reopen"
                    >
                      {objective.status === "derived" || objective.status === "formalized" ? "reopen" : "reached"}
                    </button>
                  </li>
                ))}
                {!state.objectives.length && <li className="gx-muted">Coverage map unavailable for this session.</li>}
              </ul>
              {state.prerequisites.length > 0 && (
                <>
                  <h4 className="gx-mini-title">Prerequisites checked</h4>
                  <ul className="gx-coverage">
                    {state.prerequisites.map((entry, index) => (
                      <li key={index}>
                        <span className={`gx-cov-dot ${entry.status === "ready" ? "derived" : entry.status === "needs-work" ? "unexplored" : "exploring"}`}>
                          <Circle size={11} />
                        </span>
                        <div>
                          <b>{entry.item}</b>
                          <small>{entry.note || entry.status}</small>
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <Note tone="info">The mentor uses this map to steer the arc and to notice what has not been touched.</Note>
            </Panel>
          )}

          {tab === "experiments" && (
            <Panel className="gx-discovery-panel" title="Experiments" subtitle="Results come from validated models — never invented by the AI">
              <div className="gx-field">
                <span className="gx-field-label">Model</span>
                <AnimatedSelect
                  ariaLabel="Experiment simulation model"
                  value={modelId}
                  onValueChange={(nextId) => {
                    setModelId(nextId);
                    const next = models.find((entry) => entry.id === nextId);
                    setParams(next ? Object.fromEntries(next.spec.parameters.map((param) => [param.key, param.default])) : {});
                  }}
                  options={models.map((entry) => ({ value: entry.id, label: entry.title }))}
                  placeholder="No simulation models available"
                />
              </div>
              {!models.length && (
                <Note tone="info">
                  Your generated simulations appear here. Create one in <a href="/sim">Simulation Studio</a> — describing the
                  relationships you want modelled — and it becomes available as an experiment.
                </Note>
              )}
              {model && (
                <>
                  <p className="gx-muted">{model.spec.summary}</p>
                  <div className="gx-param-grid">
                    {model.spec.parameters.map((param) => (
                      <label key={param.key} className="gx-param">
                        <span>{param.label}{param.unit ? ` (${param.unit})` : ""}</span>
                        <input
                          type="number"
                          className="gx-input gx-input-sm"
                          min={param.min}
                          max={param.max}
                          step={param.step}
                          value={params[param.key] ?? param.default}
                          onChange={(event) => setParams({ ...params, [param.key]: Number(event.target.value) })}
                        />
                      </label>
                    ))}
                  </div>
                  <input
                    className="gx-input"
                    value={prediction}
                    onChange={(event) => setPrediction(event.target.value)}
                    placeholder="Predict the outcome before you run it"
                    maxLength={400}
                  />
                  <Button variant="primary" onClick={() => void runExperiment()} disabled={busy} className="gx-btn-block">
                    {busy ? <LoaderCircle size={15} className="gx-spin" /> : <FlaskConical size={15} />} Run experiment
                  </Button>
                </>
              )}
              {simRun && (
                <div className="gx-sim-result">
                  <ul className="gx-metrics">
                    {simRun.run.result.metrics.map((metric) => (
                      <li key={metric.label}><span>{metric.label}</span><b>{metric.value}</b></li>
                    ))}
                  </ul>
                  <p className="gx-muted">{simRun.run.result.summary}</p>
                </div>
              )}
              {state.experiments.length > 0 && (
                <ul className="gx-exp-log">
                  {state.experiments.slice().reverse().map((entry) => (
                    <li key={entry.id}>
                      <b>{entry.modelName}</b>
                      <small>{entry.summary}</small>
                      {entry.prediction && <em>predicted: {entry.prediction}</em>}
                    </li>
                  ))}
                </ul>
              )}

            </Panel>
          )}

          {tab === "formalize" && (
            <Panel className="gx-discovery-panel" title="Formalize" subtitle="The established account arrives once you have derived something">
              {!state.formalization ? (
                <>
                  <Note tone="warn">
                    You are at stage {state.stage + 1}. Formalisation unlocks after a discovery of your own
                    {state.discoveries.length ? " — you have one recorded." : " — record one on the board first."}
                  </Note>
                  <Button
                    variant="primary"
                    className="gx-btn-block"
                    disabled={busy || (!state.discoveries.length && state.stage < formalizeIndex)}
                    onClick={() => void formalize()}
                  >
                    {busy ? <LoaderCircle size={15} className="gx-spin" /> : <MapIcon size={15} />} Reveal the established account
                  </Button>
                </>
              ) : (
                <div className="gx-formalization">
                  <Badge tone="good">formalized</Badge>
                  <h3>Established explanation</h3>
                  <p>{state.formalization.explanation}</p>
                  {state.formalization.terminology.length > 0 && (
                    <div className="gx-chips">{state.formalization.terminology.map((entry) => <Badge key={entry} tone="accent">{entry}</Badge>)}</div>
                  )}
                  {state.formalization.equations.length > 0 && <pre className="gx-equation-block">{state.formalization.equations.join("\n")}</pre>}
                  {state.formalization.evidence.length > 0 && (
                    <>
                      <h4 className="gx-mini-title">Evidence</h4>
                      <ul className="gx-plain">{state.formalization.evidence.map((entry, index) => <li key={index}>{entry}</li>)}</ul>
                    </>
                  )}
                  {state.formalization.comparison && (
                    <>
                      <h4 className="gx-mini-title">Your derivation vs the accepted account</h4>
                      <p className="gx-muted">{state.formalization.comparison}</p>
                    </>
                  )}
                </div>
              )}

              {assessment && (
                <div className="gx-mastery">
                  <h4 className="gx-mini-title">Mastery check</h4>
                  <p className="gx-muted">{assessment.rubric}</p>
                  {[...assessment.retrieval, ...assessment.applications].map((prompt) => (
                    <label className="gx-assess-q" key={prompt}>
                      <span>{prompt}</span>
                      <textarea
                        className="gx-textarea gx-textarea-sm"
                        value={answers[prompt] ?? ""}
                        onChange={(event) => setAnswers({ ...answers, [prompt]: event.target.value })}
                        placeholder="Answer from memory…"
                        rows={2}
                        maxLength={3000}
                      />
                    </label>
                  ))}
                  <Button variant="primary" className="gx-btn-block" onClick={() => void submitAssessment()} disabled={busy}>
                    {busy ? <LoaderCircle size={15} className="gx-spin" /> : <CheckCircle2 size={15} />} Submit for assessment
                  </Button>
                  {assessment.done && (
                    <div className="gx-assess-report">
                      <div className="gx-assess-score">{assessment.score === null ? "—" : `${Math.round(assessment.score * 100)}%`}</div>
                      {assessment.answers.map((entry) => (
                        <div key={entry.prompt} className="gx-assess-answer">
                          <b>{entry.prompt}</b>
                          <p>{entry.feedback}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Panel>
          )}
        </aside>
      </div>
    </div>
  );
}
