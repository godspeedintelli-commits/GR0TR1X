"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock3, LoaderCircle, Repeat, Sparkles } from "lucide-react";
import Shell from "@/components/Shell";
import AgentCompanion from "@/components/agents3d/AgentCompanion";
import { AnimatedContent } from "@/components/reactbits";
import { Badge, Button, EmptyState, Meter, Note, Panel } from "@/components/ui";
import { setAgentActivity } from "@/lib/agent-events";
import { api, relative } from "@/lib/client";

type ReviewItem = {
  id: string;
  concept: string;
  domain: string;
  reps: number;
  lapses: number;
  ease: number;
  intervalDays: number;
  dueAt: string;
  lastResult: string;
};

type Mistake = { id: string; concept: string; misconception: string; createdAt: string };
type WeakNode = { id: string; name: string; strength: number; status: string };

type ReviewData = {
  due: ReviewItem[];
  all: ReviewItem[];
  mistakes: Mistake[];
  weak: WeakNode[];
  stats: { due: number; tracked: number; lapsed: number; mastered: number };
};

type Active = {
  item: ReviewItem;
  format: string;
  prompt: string;
  rubric: string;
  key: string;
};

export default function ReviewPage() {
  const [data, setData] = useState<ReviewData | null>(null);
  const [active, setActive] = useState<Active | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      const result = await api<ReviewData>("review");
      setData(result);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function start(itemId?: string) {
    setBusy(true);
    setError("");
    setAgentActivity("curator", "working");
    try {
      const result = await api<Active>("review", { method: "POST", action: "start", body: itemId ? { itemId } : {} });
      setActive(result);
      setAnswer("");
      setAgentActivity("curator", "listening");
    } catch (err) {
      setAgentActivity("curator", "error");
      window.setTimeout(() => setAgentActivity("curator", "idle"), 1600);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function grade(result: "again" | "hard" | "good" | "easy") {
    if (!active) return;
    setBusy(true);
    setAgentActivity("curator", "working");
    try {
      await api("review", {
        method: "POST",
        action: "grade",
        body: { itemId: active.item.id, answer, result },
      });
      setActive(null);
      setAnswer("");
      setAgentActivity("curator", "success");
      window.setTimeout(() => setAgentActivity("curator", "idle"), 1600);
      await load();
    } catch (err) {
      setAgentActivity("curator", "error");
      window.setTimeout(() => setAgentActivity("curator", "idle"), 1600);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell env="review" title="Review">
      <div className="gx-page">
        <header className="gx-hero gx-hero-compact">
          <div>
            <span className="gx-eyebrow">
              <Repeat size={14} /> REVIEW CENTER
            </span>
            <h1>Keep it. <em>Use it.</em></h1>
            <p>Retrieval is scheduled from your own performance. The format changes so you practise understanding, not flashcards.</p>
          </div>
          {data && (
            <div className="gx-hero-stats">
              <div>
                <b>{data.stats.due}</b>
                <span>due now</span>
              </div>
              <div>
                <b>{data.stats.tracked}</b>
                <span>in rotation</span>
              </div>
              <div>
                <b>{data.stats.mastered}</b>
                <span>strong concepts</span>
              </div>
            </div>
          )}
        </header>

        {error && <div className="gx-error">{error}</div>}

        <AgentCompanion
          agentId="curator"
          subtitle="Curator schedules active recall and grades every concept by genuine retrieval."
          stateOverride={busy ? "working" : undefined}
          className="mb-4"
        />

        <div className="gx-columns">
          <AnimatedContent className="gx-col-main" delay={0.04}>
            <Panel
              title="Due for review"
              subtitle="Concepts scheduled by your performance history"
              action={
                <Button variant="primary" onClick={() => void start()} disabled={busy || !data?.due.length}>
                  {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Sparkles size={15} />} Start review
                </Button>
              }
            >
              {active ? (
                <div className="gx-review-card">
                  <div className="gx-review-meta">
                    <Badge tone="accent">{active.format} practice</Badge>
                    <span>{active.item.domain}</span>
                  </div>
                  <h3>{active.prompt}</h3>
                  <Note tone="info">
                    <b>What a strong answer contains:</b> {active.rubric}
                  </Note>
                  <textarea
                    className="gx-textarea"
                    value={answer}
                    onChange={(event) => setAnswer(event.target.value)}
                    onFocus={() => setAgentActivity("curator", "listening")}
                    onBlur={() => setAgentActivity("curator", "idle")}
                    placeholder="Answer from memory — no notes, no searching…"
                    rows={7}
                    maxLength={12000}
                  />
                  <div className="gx-grade-row">
                    <span>How did that go?</span>
                    <button className="gx-btn gx-btn-danger" onClick={() => void grade("again")} disabled={busy}>
                      Again
                    </button>
                    <button className="gx-btn gx-btn-ghost" onClick={() => void grade("hard")} disabled={busy}>
                      Hard
                    </button>
                    <button className="gx-btn gx-btn-ghost" onClick={() => void grade("good")} disabled={busy}>
                      Good
                    </button>
                    <button className="gx-btn gx-btn-primary" onClick={() => void grade("easy")} disabled={busy}>
                      Easy
                    </button>
                  </div>
                  <button className="gx-btn gx-btn-ghost" onClick={() => setActive(null)}>
                    Skip this one
                  </button>
                </div>
              ) : data?.due.length ? (
                <ul className="gx-list gx-list-rows">
                  {data.due.map((item) => (
                    <li key={item.id}>
                      <button onClick={() => void start(item.id)}>
                        <Clock3 size={14} />
                        <span>
                          <b>{item.concept}</b>
                          <small>
                            {item.domain} · due {relative(item.dueAt)} · {item.reps} reviews
                            {item.lapses > 0 ? ` · ${item.lapses} lapses` : ""}
                          </small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  icon={<CheckCircle2 size={22} />}
                  title="Nothing is due"
                  body="Concepts enter the rotation as evidence accumulates. Learn and apply something to schedule it."
                />
              )}
            </Panel>

            <Panel title="Weak foundations" subtitle="Concepts where your evidence is thinnest">
              {data?.weak.length ? (
                <ul className="gx-node-list">
                  {data.weak.map((node) => (
                    <li key={node.id}>
                      <div className="gx-node-head">
                        <b>{node.name}</b>
                        <Badge tone="bad">{node.status}</Badge>
                      </div>
                      <Meter value={node.strength} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="gx-muted">No weak foundations recorded.</p>
              )}
            </Panel>

            <Panel title="Previous mistakes" subtitle="Misconceptions the system caught">
              {data?.mistakes.length ? (
                <ul className="gx-mistakes">
                  {data.mistakes.map((mistake) => (
                    <li key={mistake.id}>
                      <AlertTriangle size={14} />
                      <div>
                        <b>{mistake.concept}</b>
                        <p>{mistake.misconception}</p>
                        <small>{relative(mistake.createdAt)}</small>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="gx-muted">No mistakes recorded yet — which is a good sign.</p>
              )}
            </Panel>
          </AnimatedContent>

          <AnimatedContent className="gx-col-side" delay={0.1}>
            <Panel title="Rotation" subtitle="Every concept keeps a schedule">
              {data?.all.length ? (
                <ul className="gx-simple-list">
                  {data.all.map((item) => (
                    <li key={item.id}>
                      <Repeat size={15} />
                      <div>
                        <b>{item.concept}</b>
                        <small>
                          every {item.intervalDays.toFixed(1)}d · ease {item.ease.toFixed(2)}
                        </small>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="gx-muted">Nothing in rotation yet.</p>
              )}
            </Panel>
          </AnimatedContent>
        </div>
      </div>
    </Shell>
  );
}
