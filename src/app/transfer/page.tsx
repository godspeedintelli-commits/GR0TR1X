"use client";

import { useEffect, useState } from "react";
import { ArrowRight, FlaskConical, GitBranch, LoaderCircle, Send, Sparkles } from "lucide-react";
import Shell from "@/components/Shell";
import AgentCompanion from "@/components/agents3d/AgentCompanion";
import { AnimatedContent } from "@/components/reactbits";
import { Badge, Button, EmptyState, Note, Panel } from "@/components/ui";
import { setAgentActivity } from "@/lib/agent-events";
import { api, relative } from "@/lib/client";

type Challenge = {
  id: string;
  concept: string;
  fromDomain: string;
  toDomain: string;
  prompt: string;
  answer: string;
  verdict: string;
  createdAt: string;
};

type ActiveChallenge = { challenge: Challenge; rubric: string; key: string };

export default function TransferPage() {
  const [history, setHistory] = useState<Challenge[]>([]);
  const [active, setActive] = useState<ActiveChallenge | null>(null);
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<{ score: number | null; strengths: string[]; weaknesses: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      setHistory(await api<Challenge[]>("transfer"));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function create() {
    setBusy(true);
    setError("");
    setAgentActivity("examiner", "working");
    try {
      const challenge = await api<ActiveChallenge>("transfer", { method: "POST", action: "create", body: {} });
      setActive(challenge);
      setResult(null);
      setAnswer("");
      setAgentActivity("examiner", "listening");
      await load();
    } catch (err) {
      setAgentActivity("examiner", "error");
      window.setTimeout(() => setAgentActivity("examiner", "idle"), 1600);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!active || !answer.trim()) return;
    setBusy(true);
    setAgentActivity("examiner", "working");
    try {
      const graded = await api<{ score: number | null; strengths: string[]; weaknesses: string[] }>("transfer", {
        method: "POST",
        action: "answer",
        body: { challengeId: active.challenge.id, answer: answer.trim() },
      });
      setResult(graded);
      setAgentActivity("examiner", "success");
      window.setTimeout(() => setAgentActivity("examiner", "idle"), 1800);
      await load();
    } catch (err) {
      setAgentActivity("examiner", "error");
      window.setTimeout(() => setAgentActivity("examiner", "idle"), 1600);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell env="assess" title="Transfer Lab">
      <div className="gx-page">
        <header className="gx-hero gx-hero-compact">
          <div>
            <span className="gx-eyebrow">
              <GitBranch size={14} /> TRANSFER LAB
            </span>
            <h1>Do you recognise it <em>elsewhere?</em></h1>
            <p>
              Understanding in one context is not understanding. Each challenge asks you to apply a concept in a domain
              you did not learn it in.
            </p>
          </div>
          <Button variant="primary" onClick={() => void create()} disabled={busy}>
            {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Sparkles size={15} />} New challenge
          </Button>
        </header>

        {error && <div className="gx-error">{error}</div>}

        <AgentCompanion
          agentId="examiner"
          subtitle="Examiner tests whether a concept holds when you map it into an unfamiliar domain."
          stateOverride={busy ? "working" : undefined}
          className="mb-4"
        />

        <div className="gx-columns">
          <AnimatedContent className="gx-col-main" delay={0.04}>
            <Panel title="Current challenge">
              {active ? (
                <div className="gx-challenge">
                  <div className="gx-review-meta">
                    <Badge tone="accent">from {active.challenge.fromDomain}</Badge>
                    <ArrowRight size={13} />
                    <Badge tone="neutral">into {active.challenge.toDomain}</Badge>
                  </div>
                  <h3>{active.challenge.prompt}</h3>
                  {result ? (
                    <div className="gx-verdict">
                      <div className="gx-verdict-head">
                        <b>{result.score === null ? "Structural review" : `Score ${result.score}`}</b>
                      </div>
                      <p>{active.challenge.verdict}</p>
                      {result.strengths.length > 0 && (
                        <div className="gx-verdict-cols">
                          <div>
                            <h4>Worked</h4>
                            <ul>
                              {result.strengths.map((item, index) => (
                                <li key={index}>{item}</li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <h4>Missing</h4>
                            <ul>
                              {result.weaknesses.map((item, index) => (
                                <li key={index}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      )}
                      <Button variant="ghost" onClick={() => void create()}>
                        Another challenge
                      </Button>
                    </div>
                  ) : (
                    <>
                      <Note tone="info">
                        <b>What counts:</b> you must map the idea onto the new domain explicitly and say where the analogy
                        breaks. Recalling the original explanation is not enough.
                      </Note>
                      <textarea
                        className="gx-textarea"
                        value={answer}
                        onChange={(event) => setAnswer(event.target.value)}
                        onFocus={() => setAgentActivity("examiner", "listening")}
                        onBlur={() => setAgentActivity("examiner", "idle")}
                        placeholder="Describe the situation, name what maps onto what, and where it fails…"
                        rows={8}
                        maxLength={12000}
                      />
                      <div className="gx-submit-row">
                        <span>The concept is hidden on purpose.</span>
                        <Button variant="primary" onClick={() => void submit()} disabled={busy || !answer.trim()}>
                          {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Send size={15} />} Check my answer
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <EmptyState
                  icon={<FlaskConical size={22} />}
                  title="No challenge running"
                  body="Generate one to test whether a concept survives a change of context."
                />
              )}
            </Panel>

            <Panel title="Transfer history">
              {history.length ? (
                <ul className="gx-list gx-list-rows">
                  {history.map((item) => (
                    <li key={item.id}>
                      <button
                        onClick={() => {
                          setActive({ challenge: item, rubric: "", key: "" });
                          setResult({ score: null, strengths: [], weaknesses: [] });
                        }}
                      >
                        <GitBranch size={14} />
                        <span>
                          <b>
                            {item.fromDomain} → {item.toDomain}
                          </b>
                          <small>
                            {item.answer ? "answered" : "not answered"} · {relative(item.createdAt)}
                          </small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="gx-muted">No transfer attempts yet.</p>
              )}
            </Panel>
          </AnimatedContent>

          <AnimatedContent className="gx-col-side" delay={0.1}>
            <Panel title="Why this exists">
              <ul className="gx-bullets">
                <li>Recognition is easy; application under new constraints is not.</li>
                <li>Each attempt is recorded as transfer evidence in your learner model.</li>
                <li>Concepts you cannot transfer are flagged for focused teaching.</li>
              </ul>
            </Panel>
          </AnimatedContent>
        </div>
      </div>
    </Shell>
  );
}
