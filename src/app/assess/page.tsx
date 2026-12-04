"use client";

import { useEffect, useState } from "react";
import { ClipboardCheck, Gauge, LoaderCircle, Lock, Plus, ShieldAlert } from "lucide-react";
import Shell from "@/components/Shell";
import AgentCompanion from "@/components/agents3d/AgentCompanion";
import { AnimatedContent } from "@/components/reactbits";
import { Badge, Button, EmptyState, Field, Note, Panel } from "@/components/ui";
import { setAgentActivity } from "@/lib/agent-events";
import { api, relative } from "@/lib/client";
import type { AssessmentItem, AssessmentReport, AssessmentResult } from "@/lib/types";

type Assessment = {
  id: string;
  title: string;
  subject: string;
  mode: "assisted" | "independent";
  items: AssessmentItem[];
  results: AssessmentResult[];
  report: AssessmentReport | null;
  score: number | null;
  createdAt: string;
};

export default function AssessPage() {
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [active, setActive] = useState<Assessment | null>(null);
  const [subject, setSubject] = useState("");
  const [mode, setMode] = useState<"assisted" | "independent">("independent");
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      const rows = await api<Assessment[]>("assess");
      setAssessments(rows);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function create() {
    if (subject.trim().length < 2) {
      setError("Name the subject you want to be assessed on.");
      return;
    }
    setBusy(true);
    setError("");
    setAgentActivity("examiner", "working");
    try {
      const assessment = await api<Assessment>("assess", {
        method: "POST",
        action: "create",
        body: { subject: subject.trim(), mode },
      });
      setAssessments((prev) => [assessment, ...prev]);
      setActive(assessment);
      setAnswers({});
      setSubject("");
      setAgentActivity("examiner", "listening");
    } catch (err) {
      setAgentActivity("examiner", "error");
      window.setTimeout(() => setAgentActivity("examiner", "idle"), 1600);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!active) return;
    setBusy(true);
    setError("");
    setAgentActivity("examiner", "working");
    try {
      const updated = await api<Assessment>("assess", {
        method: "POST",
        action: "submit",
        body: {
          assessmentId: active.id,
          answers: active.items.map((item) => ({ itemId: item.id, answer: answers[item.id] ?? "" })),
        },
      });
      setActive(updated);
      setAssessments((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setAgentActivity("examiner", "success");
      window.setTimeout(() => setAgentActivity("examiner", "idle"), 1800);
    } catch (err) {
      setAgentActivity("examiner", "error");
      window.setTimeout(() => setAgentActivity("examiner", "idle"), 1600);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const unanswered = active ? active.items.filter((item) => !(answers[item.id] ?? "").trim()).length : 0;

  return (
    <Shell env="assess" title="Assessment Lab">
      <div className="gx-page">
        <header className="gx-hero gx-hero-compact">
          <div>
            <span className="gx-eyebrow">
              <Gauge size={14} /> ASSESSMENT LAB
            </span>
            <h1>What can you <em>actually do?</em></h1>
            <p>Assisted and independent attempts are recorded separately. Only independent evidence counts as proof of ability.</p>
          </div>
        </header>

        {error && <div className="gx-error">{error}</div>}

        <AgentCompanion
          agentId="examiner"
          subtitle="Examiner creates independent checks and grades proof separately from assisted study."
          stateOverride={busy ? "working" : undefined}
          className="mb-4"
        />

        <div className="gx-columns">
          <AnimatedContent className="gx-col-main" delay={0.04}>
            {active ? (
              <Panel
                title={active.title}
                subtitle={`${active.items.length} items · ${active.mode === "independent" ? "no-AI mode" : "assisted mode"}`}
                action={<Badge tone={active.mode === "independent" ? "good" : "warn"}>{active.mode}</Badge>}
              >
                {active.mode === "independent" && (
                  <Note tone="good">
                    <Lock size={14} /> Hints and generated answers are disabled for this attempt. Nothing will help you
                    while you work.
                  </Note>
                )}

                {active.report ? (
                  <AnimatedContent className="gx-report">
                    <div className="gx-report-score">
                      <div>
                        <b>{active.score === null ? "—" : Math.round(active.score * 100)}</b>
                        <span>score</span>
                      </div>
                      <p>{active.report.independence}</p>
                    </div>
                    <div className="gx-report-grid">
                      <div>
                        <h4>Strengths</h4>
                        <ul>
                          {active.report.strengths.map((item, index) => (
                            <li key={index}>{item}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <h4>Weaknesses</h4>
                        <ul>
                          {active.report.weaknesses.map((item, index) => (
                            <li key={index}>{item}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <h4>Next steps</h4>
                        <ul>
                          {active.report.nextSteps.map((item, index) => (
                            <li key={index}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <div className="gx-results">
                      {active.items.map((item) => {
                        const result = active.results.find((entry) => entry.itemId === item.id);
                        return (
                          <div key={item.id} className="gx-result">
                            <div className="gx-result-head">
                              <Badge tone="neutral">{item.type}</Badge>
                              <span>
                                {result?.score === null || result?.score === undefined
                                  ? "not scored"
                                  : `score ${result.score}`}
                              </span>
                            </div>
                            <p className="gx-result-prompt">{item.prompt}</p>
                            {result && <p className="gx-result-feedback">{result.feedback}</p>}
                          </div>
                        );
                      })}
                    </div>
                    <Button variant="ghost" onClick={() => setActive(null)}>
                      Back to assessments
                    </Button>
                  </AnimatedContent>
                ) : (
                  <>
                    <ol className="gx-items">
                      {active.items.map((item, index) => (
                        <li key={item.id}>
                          <div className="gx-item-head">
                            <span className="gx-item-index">{String(index + 1).padStart(2, "0")}</span>
                            <Badge tone="neutral">{item.type}</Badge>
                          </div>
                          <p className="gx-item-prompt">{item.prompt}</p>
                          <textarea
                            className="gx-textarea"
                            value={answers[item.id] ?? ""}
                            onChange={(event) => setAnswers({ ...answers, [item.id]: event.target.value })}
                            placeholder="Work it out yourself…"
                            rows={4}
                            maxLength={12000}
                          />
                          {active.mode === "assisted" && <small className="gx-item-hint">Assisted mode: you may ask for help in Brainstorm afterwards.</small>}
                        </li>
                      ))}
                    </ol>
                    <div className="gx-submit-row">
                      <span>{unanswered ? `${unanswered} item(s) still blank` : "All items answered"}</span>
                      <Button variant="primary" onClick={() => void submit()} disabled={busy || !active.items.length}>
                        {busy ? <LoaderCircle size={15} className="gx-spin" /> : <ClipboardCheck size={15} />} Submit assessment
                      </Button>
                    </div>
                  </>
                )}
              </Panel>
            ) : (
              <Panel title="Start an assessment">
                <Field label="Subject or skill">
                  <input
                    className="gx-input"
                    value={subject}
                    onChange={(event) => setSubject(event.target.value)}
                    placeholder="Python fundamentals, supply and demand, argument structure…"
                    maxLength={200}
                  />
                </Field>
                <div className="gx-seg">
                  <button className={mode === "independent" ? "active" : ""} onClick={() => setMode("independent")}>
                    <Lock size={14} /> No-AI mode
                  </button>
                  <button className={mode === "assisted" ? "active" : ""} onClick={() => setMode("assisted")}>
                    <ShieldAlert size={14} /> Assisted
                  </button>
                </div>
                <Note tone="info">
                  No-AI mode disables hints and generated answers during the attempt — the strongest evidence of what you
                  can do unaided.
                </Note>
                <Button variant="primary" onClick={() => void create()} disabled={busy} className="gx-btn-block">
                  {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Plus size={15} />} Create assessment
                </Button>
              </Panel>
            )}

            <Panel title="Assessment history">
              {assessments.length ? (
                <ul className="gx-list gx-list-rows">
                  {assessments.map((item) => (
                    <li key={item.id}>
                      <button onClick={() => setActive(item)}>
                        <ClipboardCheck size={14} />
                        <span>
                          <b>{item.title}</b>
                          <small>
                            {item.mode} · {item.score === null ? "not scored" : `score ${item.score}`} ·{" "}
                            {relative(item.createdAt)}
                          </small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState icon={<Gauge size={22} />} title="No assessments yet" body="Create one to see what you can do without help." />
              )}
            </Panel>
          </AnimatedContent>

          <AnimatedContent className="gx-col-side" delay={0.1}>
            <Panel title="How results are used">
              <ul className="gx-bullets">
                <li>Independent attempts count as evidence of ability.</li>
                <li>Assisted attempts show learning progress, not mastery.</li>
                <li>Weak items feed the Review Center and your next lessons.</li>
                <li>Confidence is recorded separately from correctness.</li>
              </ul>
            </Panel>
          </AnimatedContent>
        </div>
      </div>
    </Shell>
  );
}
