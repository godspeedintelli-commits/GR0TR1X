"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  Compass,
  Hammer,
  History,
  Lightbulb,
  LoaderCircle,
  Repeat,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import Shell from "@/components/Shell";
import { Badge, EmptyState, Meter, Panel } from "@/components/ui";
import { api, relative } from "@/lib/client";

type Node = { id: string; name: string; domain: string; strength: number; status: string; observations: number };
type Goal = { id: string; title: string; ambition: string; createdAt: string };
type Project = { id: string; name: string; goal: string; mode: string; updatedAt: string; files: { path: string }[] };
type Idea = { id: string; title: string; kind: string; updatedAt: string };
type Session = { id: string; title?: string; topic?: string; mode?: string; updatedAt: string };
type Recommendation = { title: string; reason: string; href: string; kind: string };

type Dashboard = {
  continueLearning: Session | null;
  continueThinking: Session | null;
  continueBuilding: Project | null;
  goals: Goal[];
  projects: Project[];
  needsRevision: Node[];
  dueReviews: number;
  savedIdeas: Idea[];
  recent: { id: string; type: string; label: string; createdAt: string }[];
  assessments: { id: string; title: string; score: number | null; mode: string }[];
  recommendations: Recommendation[];
  stats: { concepts: number; strong: number; known: number; weak: number };
};

export default function GenesisPage() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Dashboard>("dashboard")
      .then(setData)
      .catch((err) => setError((err as Error).message));
  }, []);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <Shell env="genesis" title="Genesis">
      <div className="gx-page gx-genesis">
        <header className="gx-hero">
          <div>
            <span className="gx-eyebrow">
              <Sparkles size={14} /> GENESIS · CONTROL ROOM
            </span>
            <h1>
              {greeting}. <em>Where should we go next?</em>
            </h1>
            <p>Everything below is derived from what you have actually done — not from a random suggestion engine.</p>
          </div>
          <div className="gx-hero-stats">
            <div>
              <b>{data?.stats.concepts ?? 0}</b>
              <span>concepts tracked</span>
            </div>
            <div>
              <b>{data?.stats.strong ?? 0}</b>
              <span>independently strong</span>
            </div>
            <div>
              <b>{data?.stats.weak ?? 0}</b>
              <span>need work</span>
            </div>
          </div>
        </header>

        {error && <div className="gx-error">{error}</div>}
        {!data && (
          <div className="gx-boot">
            <LoaderCircle className="gx-spin" size={18} /> Reading your learner model…
          </div>
        )}

        {data && (
          <>
            <section className="gx-continue">
              <article className="gx-continue-card" data-tone="absorb">
                <span className="gx-continue-icon">
                  <BookOpen size={18} />
                </span>
                <div>
                  <small>Continue learning</small>
                  {data.continueLearning ? (
                    <>
                      <h3>{data.continueLearning.topic}</h3>
                      <p>Last touched {relative(data.continueLearning.updatedAt)}</p>
                    </>
                  ) : (
                    <>
                      <h3>Nothing in progress</h3>
                      <p>Start with anything you want to understand.</p>
                    </>
                  )}
                </div>
                <Link href="/absorb" className="gx-btn gx-btn-ghost">
                  Open <ArrowRight size={15} />
                </Link>
              </article>

              <article className="gx-continue-card" data-tone="brainstorm">
                <span className="gx-continue-icon">
                  <BrainCircuit size={18} />
                </span>
                <div>
                  <small>Continue thinking</small>
                  {data.continueThinking ? (
                    <>
                      <h3>{data.continueThinking.title}</h3>
                      <p>
                        {data.continueThinking.mode} · {relative(data.continueThinking.updatedAt)}
                      </p>
                    </>
                  ) : (
                    <>
                      <h3>No open thought</h3>
                      <p>Bring a problem, an ambition or a question.</p>
                    </>
                  )}
                </div>
                <Link href="/brainstorm" className="gx-btn gx-btn-ghost">
                  Open <ArrowRight size={15} />
                </Link>
              </article>

              <article className="gx-continue-card" data-tone="forge">
                <span className="gx-continue-icon">
                  <Hammer size={18} />
                </span>
                <div>
                  <small>Continue building</small>
                  {data.continueBuilding ? (
                    <>
                      <h3>{data.continueBuilding.name}</h3>
                      <p>
                        {data.continueBuilding.files.length} files · {relative(data.continueBuilding.updatedAt)}
                      </p>
                    </>
                  ) : (
                    <>
                      <h3>No project open</h3>
                      <p>Turn an idea into something real.</p>
                    </>
                  )}
                </div>
                <Link href="/forge" className="gx-btn gx-btn-ghost">
                  Open <ArrowRight size={15} />
                </Link>
              </article>
            </section>

            <div className="gx-columns">
              <div className="gx-col-main">
                <Panel
                  title="Recommended next activities"
                  subtitle="Chosen from your own evidence, goals and open sessions"
                  action={
                    data.dueReviews > 0 ? (
                      <Link href="/review" className="gx-btn gx-btn-ghost">
                        <Repeat size={15} /> {data.dueReviews} due for review
                      </Link>
                    ) : undefined
                  }
                >
                  <ul className="gx-rec-list">
                    {data.recommendations.map((item) => (
                      <li key={item.title}>
                        <span className="gx-rec-kind">{item.kind}</span>
                        <div>
                          <b>{item.title}</b>
                          <p>{item.reason}</p>
                        </div>
                        <Link href={item.href} className="gx-btn gx-btn-ghost">
                          Go <ArrowRight size={15} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Panel>

                <Panel title="Concepts that need revision" subtitle="Weakest evidence first — your learner model, not a percentage">
                  {data.needsRevision.length ? (
                    <ul className="gx-node-list">
                      {data.needsRevision.map((node) => (
                        <li key={node.id}>
                          <div className="gx-node-head">
                            <b>{node.name}</b>
                            <Badge tone={node.status === "weak" ? "bad" : "warn"}>{node.status}</Badge>
                          </div>
                          <Meter value={node.strength} label={`strength ${node.strength.toFixed(2)}`} />
                          <div className="gx-node-meta">
                            <span>{node.domain}</span>
                            <span>{node.observations} observations</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState
                      icon={<TrendingUp size={22} />}
                      title="Nothing flagged yet"
                      body="Concepts enter this list as evidence accumulates. Learn, explain and apply something to see it appear."
                    />
                  )}
                </Panel>

                <Panel title="Recent activity" subtitle="Everything recorded across your three environments">
                  {data.recent.length ? (
                    <ul className="gx-timeline">
                      {data.recent.map((event) => (
                        <li key={event.id}>
                          <span className="gx-timeline-dot" />
                          <div>
                            <b>{event.label || event.type}</b>
                            <small>
                              {event.type} · {relative(event.createdAt)}
                            </small>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <EmptyState icon={<History size={22} />} title="No activity yet" body="Your timeline fills as you learn, think and build." />
                  )}
                </Panel>
              </div>

              <div className="gx-col-side">
                <Panel title="Current goals" subtitle="Compiled from your ambitions">
                  {data.goals.length ? (
                    <ul className="gx-simple-list">
                      {data.goals.map((goal) => (
                        <li key={goal.id}>
                          <Target size={15} />
                          <div>
                            <b>{goal.title}</b>
                            <small>{goal.ambition.slice(0, 90)}</small>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="gx-muted">No active goal. The Goal Compiler turns an ambition into a roadmap.</p>
                  )}
                  <Link href="/goals" className="gx-btn gx-btn-ghost gx-btn-block">
                    Open Goal Compiler
                  </Link>
                </Panel>

                <Panel title="Projects in progress" subtitle="Context is restored when you return">
                  {data.projects.length ? (
                    <ul className="gx-simple-list">
                      {data.projects.map((project) => (
                        <li key={project.id}>
                          <Hammer size={15} />
                          <div>
                            <b>{project.name}</b>
                            <small>
                              {project.mode} · {project.files.length} files · {relative(project.updatedAt)}
                            </small>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="gx-muted">No projects yet.</p>
                  )}
                </Panel>

                <Panel title="Discoveries & saved ideas" subtitle="Kept in your Knowledge Vault">
                  {data.savedIdeas.length ? (
                    <ul className="gx-simple-list">
                      {data.savedIdeas.map((idea) => (
                        <li key={idea.id}>
                          <Lightbulb size={15} />
                          <div>
                            <b>{idea.title}</b>
                            <small>
                              {idea.kind} · {relative(idea.updatedAt)}
                            </small>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="gx-muted">Nothing saved yet.</p>
                  )}
                  <Link href="/vault" className="gx-btn gx-btn-ghost gx-btn-block">
                    Open Knowledge Vault
                  </Link>
                </Panel>

                <Panel title="Assessment history" subtitle="Independent and assisted kept separate">
                  {data.assessments.length ? (
                    <ul className="gx-simple-list">
                      {data.assessments.map((item) => (
                        <li key={item.id}>
                          <Compass size={15} />
                          <div>
                            <b>{item.title}</b>
                            <small>
                              {item.mode} · {item.score === null ? "not scored" : `score ${item.score}`}
                            </small>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="gx-muted">No assessments yet.</p>
                  )}
                </Panel>
              </div>
            </div>
          </>
        )}
      </div>
    </Shell>
  );
}
