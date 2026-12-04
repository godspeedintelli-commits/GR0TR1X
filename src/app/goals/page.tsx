"use client";

import { useEffect, useState } from "react";
import { Check, LoaderCircle, Route, Sparkles, Target } from "lucide-react";
import Shell from "@/components/Shell";
import AgentCompanion from "@/components/agents3d/AgentCompanion";
import { AnimatedContent } from "@/components/reactbits";
import { Badge, Button, EmptyState, Note, Panel } from "@/components/ui";
import { setAgentActivity } from "@/lib/agent-events";
import { api, relative } from "@/lib/client";
import type { Roadmap } from "@/lib/types";

type Goal = {
  id: string;
  title: string;
  ambition: string;
  roadmap: Roadmap | null;
  status: string;
  createdAt: string;
  updatedAt: string;
};

export default function GoalsPage() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [ambition, setAmbition] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      setGoals(await api<Goal[]>("goals"));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function compile() {
    if (ambition.trim().length < 8) {
      setError("Describe the ambition in a sentence or two.");
      return;
    }
    setBusy(true);
    setError("");
    setAgentActivity("strategist", "thinking");
    try {
      const goal = await api<Goal>("goals", { method: "POST", action: "create", body: { ambition: ambition.trim() } });
      setGoals((prev) => [goal, ...prev]);
      setAmbition("");
      setAgentActivity("strategist", "success");
      window.setTimeout(() => setAgentActivity("strategist", "idle"), 1800);
    } catch (err) {
      setAgentActivity("strategist", "error");
      window.setTimeout(() => setAgentActivity("strategist", "idle"), 1600);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell env="genesis" title="Goal Compiler">
      <div className="gx-page">
        <header className="gx-hero gx-hero-compact">
          <div>
            <span className="gx-eyebrow">
              <Target size={14} /> GOAL-TO-SKILL COMPILER
            </span>
            <h1>Ambition into <em>roadmap.</em></h1>
            <p>
              Tell gr0tr1x what you want to build or become. It works out what knowledge, skills and projects that
              actually require — and marks the parts you have already proven.
            </p>
          </div>
        </header>

        {error && <div className="gx-error">{error}</div>}

        <AgentCompanion
          agentId="strategist"
          subtitle="Strategist compiles ambitions into concrete knowledge, projects, and milestones anchored to your learner model."
          stateOverride={busy ? "thinking" : undefined}
          className="mb-4"
        />

        <Panel title="Compile a roadmap">
          <textarea
            className="gx-textarea gx-textarea-lg"
            value={ambition}
            onChange={(event) => setAmbition(event.target.value)}
            onFocus={() => setAgentActivity("strategist", "listening")}
            onBlur={() => setAgentActivity("strategist", "idle")}
            placeholder="I want to build my own artificial intelligence company."
            rows={3}
            maxLength={2000}
          />
          <Button variant="primary" onClick={() => void compile()} disabled={busy}>
            {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Sparkles size={15} />} Compile roadmap
          </Button>
        </Panel>

        {goals.length ? (
          goals.map((goal, idx) => (
            <AnimatedContent key={goal.id} delay={idx * 0.04}>
              <Panel title={goal.title} subtitle={goal.ambition} className="gx-goal">
              {goal.roadmap ? (
                <>
                  <p className="gx-goal-summary">{goal.roadmap.summary}</p>
                  <div className="gx-roadmap">
                    <div className="gx-roadmap-col">
                      <h4>Required knowledge</h4>
                      <ul>
                        {goal.roadmap.requiredKnowledge.map((item, index) => (
                          <li key={index}>
                            <Badge tone={item.status === "known" ? "good" : item.status === "learning" ? "warn" : "neutral"}>
                              {item.status}
                            </Badge>
                            <div>
                              <b>{item.item}</b>
                              <small>{item.why}</small>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="gx-roadmap-col">
                      <h4>Technical skills</h4>
                      <ul>
                        {goal.roadmap.technicalSkills.map((item, index) => (
                          <li key={index}>
                            <Check size={14} />
                            <div>
                              <b>{item.item}</b>
                              <small>{item.why}</small>
                            </div>
                          </li>
                        ))}
                      </ul>
                      <h4>Practical skills</h4>
                      <ul>
                        {goal.roadmap.practicalSkills.map((item, index) => (
                          <li key={index}>
                            <Check size={14} />
                            <div>
                              <b>{item.item}</b>
                              <small>{item.why}</small>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="gx-roadmap-col">
                      <h4>Prerequisites</h4>
                      <ul className="gx-plain">
                        {goal.roadmap.prerequisites.map((item, index) => (
                          <li key={index}>{item}</li>
                        ))}
                      </ul>
                      <h4>Projects</h4>
                      <ul className="gx-plain">
                        {goal.roadmap.projects.map((item, index) => (
                          <li key={index}>
                            <b>{item.item}</b> — {item.outcome}
                          </li>
                        ))}
                      </ul>
                      <h4>Experiences</h4>
                      <ul className="gx-plain">
                        {goal.roadmap.experiences.map((item, index) => (
                          <li key={index}>{item}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="gx-roadmap-col">
                      <h4>Milestones</h4>
                      <ol className="gx-milestones">
                        {goal.roadmap.milestones.map((item, index) => (
                          <li key={index}>
                            <span>{String(index + 1).padStart(2, "0")}</span>
                            <div>
                              <b>{item.title}</b>
                              <p>{item.description}</p>
                              <small>
                                <Route size={12} /> {item.hint}
                              </small>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                  <Note tone="info">Compiled {relative(goal.createdAt)} · update the goal as your direction changes.</Note>
                </>
              ) : (
                <p className="gx-muted">No roadmap attached yet.</p>
              )}
              </Panel>
            </AnimatedContent>
          ))
        ) : (
          <EmptyState
            icon={<Target size={22} />}
            title="No roadmaps yet"
            body="Describe an ambition above and gr0tr1x will work out what it actually takes."
          />
        )}
      </div>
    </Shell>
  );
}
