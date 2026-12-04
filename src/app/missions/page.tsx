"use client";

import { useEffect, useState } from "react";
import { Check, Circle, LoaderCircle, Plus, Target, Zap } from "lucide-react";
import Shell from "@/components/Shell";
import AgentCompanion from "@/components/agents3d/AgentCompanion";
import { AnimatedContent, SpotlightTiltCard } from "@/components/reactbits";
import { Badge, Button, EmptyState, Field, Note, Panel } from "@/components/ui";
import { setAgentActivity } from "@/lib/agent-events";
import { api, relative } from "@/lib/client";
import type { MissionStep } from "@/lib/types";

type Mission = {
  id: string;
  title: string;
  objective: string;
  deliverable: string;
  steps: MissionStep[];
  status: string;
  createdAt: string;
  updatedAt: string;
};

const ENV_LABEL: Record<string, string> = {
  absorb: "Absorb",
  brainstorm: "Brainstorm",
  forge: "Forge",
  assessment: "Assessment",
};

export default function MissionsPage() {
  const [missions, setMissions] = useState<Mission[]>([]);
  const [title, setTitle] = useState("");
  const [objective, setObjective] = useState("");
  const [deliverable, setDeliverable] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      setMissions(await api<Mission[]>("missions"));
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function create() {
    if (title.trim().length < 3 || objective.trim().length < 5) {
      setError("A mission needs a title and a real objective.");
      return;
    }
    setBusy(true);
    setError("");
    setAgentActivity("orchestrator", "working");
    try {
      const mission = await api<Mission>("missions", {
        method: "POST",
        action: "create",
        body: {
          title: title.trim(),
          objective: objective.trim(),
          deliverable: deliverable.trim() || "A finished artefact you can show someone.",
          steps: [
            { title: title.trim(), environment: "absorb", requirement: `Learn the core of ${title.trim()}`, keyword: title.trim() },
            { title: title.trim(), environment: "brainstorm", requirement: `Think through ${title.trim()}`, keyword: title.trim() },
            { title: title.trim(), environment: "forge", requirement: `Build something for ${title.trim()}`, keyword: title.trim() },
            { title: title.trim(), environment: "assessment", requirement: `Prove ${title.trim()} independently`, keyword: title.trim() },
          ],
        },
      });
      setMissions((prev) => [mission, ...prev]);
      setTitle("");
      setObjective("");
      setDeliverable("");
      setAgentActivity("orchestrator", "success");
      window.setTimeout(() => setAgentActivity("orchestrator", "idle"), 1600);
    } catch (err) {
      setAgentActivity("orchestrator", "error");
      window.setTimeout(() => setAgentActivity("orchestrator", "idle"), 1600);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell env="genesis" title="Missions">
      <div className="gx-page">
        <header className="gx-hero gx-hero-compact">
          <div>
            <span className="gx-eyebrow">
              <Zap size={14} /> MISSION MODE
            </span>
            <h1>Challenges with a <em>deliverable.</em></h1>
            <p>Missions are earned by completed work, not by hours spent. Progress is measured from what you actually did.</p>
          </div>
        </header>

        {error && <div className="gx-error">{error}</div>}

        <AgentCompanion
          agentId="orchestrator"
          subtitle="Orchestrator tracks deliverable-based missions across Absorb, Brainstorm, Forge, and Assessment."
          stateOverride={busy ? "working" : undefined}
          className="mb-4"
        />

        <div className="gx-columns">
          <AnimatedContent className="gx-col-main" delay={0.04}>
            {missions.length ? (
              missions.map((mission) => {
                const done = mission.steps.filter((step) => step.done).length;
                const progress = mission.steps.length ? done / mission.steps.length : 0;
                return (
                  <SpotlightTiltCard key={mission.id} className="rounded-xl mb-4" maxTilt={2}>
                    <Panel title={mission.title} subtitle={mission.objective}>
                    <div className="gx-mission-top">
                      <div className="gx-mission-progress">
                        <div className="gx-meter">
                          <span style={{ width: `${progress * 100}%` }} />
                        </div>
                        <small>
                          {done} of {mission.steps.length} steps evidenced
                        </small>
                      </div>
                      <Badge tone={progress === 1 ? "good" : "accent"}>{Math.round(progress * 100)}%</Badge>
                    </div>
                    <p className="gx-mission-deliverable">
                      <Target size={14} /> Deliverable: {mission.deliverable}
                    </p>
                    <ul className="gx-mission-steps">
                      {mission.steps.map((step) => (
                        <li key={step.id} className={step.done ? "done" : ""}>
                          {step.done ? <Check size={15} /> : <Circle size={15} />}
                          <div>
                            <b>{step.title}</b>
                            <p>{step.requirement}</p>
                            <small>
                              {ENV_LABEL[step.environment]} · {step.done ? step.evidence : "no evidence yet"}
                            </small>
                          </div>
                        </li>
                      ))}
                    </ul>
                    <div className="gx-footnote">Created {relative(mission.createdAt)}</div>
                    </Panel>
                  </SpotlightTiltCard>
                );
              })
            ) : (
              <EmptyState icon={<Zap size={22} />} title="No missions yet" body="Create one and it will track itself from your real work." />
            )}
          </AnimatedContent>

          <AnimatedContent className="gx-col-side" delay={0.1}>
            <Panel title="New mission">
              <Field label="Title">
                <input
                  className="gx-input"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Build an AI-powered application"
                  maxLength={160}
                />
              </Field>
              <Field label="Objective" hint="The real goal, stated plainly.">
                <textarea
                  className="gx-textarea gx-textarea-sm"
                  value={objective}
                  onChange={(event) => setObjective(event.target.value)}
                  placeholder="Ship a working app that classifies images from the command line."
                  rows={3}
                  maxLength={2000}
                />
              </Field>
              <Field label="Deliverable">
                <input
                  className="gx-input"
                  value={deliverable}
                  onChange={(event) => setDeliverable(event.target.value)}
                  placeholder="A repository anyone can clone and run."
                  maxLength={1000}
                />
              </Field>
              <Button variant="primary" onClick={() => void create()} disabled={busy} className="gx-btn-block">
                {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Plus size={15} />} Create mission
              </Button>
              <Note tone="info">A standard four-step path is added: learn, think, build, prove.</Note>
            </Panel>
          </AnimatedContent>
        </div>
      </div>
    </Shell>
  );
}
