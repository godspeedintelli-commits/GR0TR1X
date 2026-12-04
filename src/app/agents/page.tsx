"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Check,
  Copy,
  Cpu,
  LoaderCircle,
  Radio,
  Route,
  Scissors,
  Send,
  Sliders,
  Sparkles,
  Terminal,
  Waves,
} from "lucide-react";
import Shell from "@/components/Shell";
import PremiumGate from "@/components/PremiumGate";
import AgentUniverseScene, { type AgentRosterStatus } from "@/components/agents3d/AgentUniverseScene";
import { AnimatedContent } from "@/components/reactbits";
import { Badge, Button, EmptyState, Field, Note, Panel, Spinner } from "@/components/ui";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { setAgentActivity, triggerAgentHandoff } from "@/lib/agent-events";
import { api, relative } from "@/lib/client";

type Agent = {
  id: string;
  name: string;
  purpose: string;
  capabilities: string[];
  accent: string;
  runs: number;
  status: string;
  lastTask: string;
  task?: string;
  origin?: "prebuilt" | "personal";
};

type Run = { id: string; agent: string; task: string; status: string; detail: string; durationMs: number; createdAt: string };
type Technique = { id: string; name: string; description: string; weight: string };

type AgentsData = { agents: Agent[]; runs: Run[]; environment: Record<string, string>; techniques: Technique[] };

type PromptData = {
  agent: string;
  name: string;
  purpose: string;
  capabilities: string[];
  task: string;
  tier: string;
  enabled: boolean;
  instruction: string;
  system: string;
  sections: { label: string; content: string }[];
  characters: number;
  lines: number;
};

type Decision = {
  agent: string;
  agentName: string;
  task: string;
  tier: "fast" | "strong";
  technique: string;
  techniqueName: string;
  confidence: number;
  rationale: string;
  scores: { agent: string; name: string; score: number; reasons: string[]; enabled: boolean }[];
  disabled: string[];
};

const ENVIRONMENTS = [
  { value: "", label: "No environment (pure text routing)" },
  { value: "absorb", label: "Absorb" },
  { value: "brainstorm", label: "Brainstorm" },
  { value: "scratch", label: "Brainstorm · From Scratch" },
  { value: "sparring", label: "Brainstorm · Sparring" },
  { value: "strategy", label: "Brainstorm · Strategy" },
  { value: "research", label: "Brainstorm · Research" },
  { value: "forge", label: "Forge" },
  { value: "sim", label: "Simulation Studio" },
  { value: "assessment", label: "Assessment Lab" },
  { value: "review", label: "Review Center" },
];

export default function AgentsPage() {
  return (
    <PremiumGate feature="agentUniverse">
      <AgentsBody />
    </PremiumGate>
  );
}

function AgentsBody() {
  const [data, setData] = useState<AgentsData | null>(null);
  const [prompt, setPrompt] = useState<PromptData | null>(null);
  const [selected, setSelected] = useState("orchestrator");
  const [brief, setBrief] = useState("");
  const [environment, setEnvironment] = useState("");
  const [decision, setDecision] = useState<Decision | null>(null);
  const [loadingPrompt, setLoadingPrompt] = useState(false);
  const [routing, setRouting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api<AgentsData>("agents")
      .then(setData)
      .catch((err) => setError((err as Error).message));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadingPrompt(true);
    api<PromptData>("agents", { action: "prompt", id: selected })
      .then((result) => {
        if (!cancelled) setPrompt(result);
      })
      .catch((err) => {
        if (!cancelled) setError((err as Error).message);
      })
      .finally(() => {
        if (!cancelled) setLoadingPrompt(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  async function route(override?: string) {
    const text = (override ?? brief).trim();
    if (!text) {
      setError("Describe a request to route.");
      return;
    }
    setRouting(true);
    setError("");
    setAgentActivity("orchestrator", "thinking");
    try {
      const result = await api<{ decision: Decision }>("agents", {
        method: "POST",
        action: "route",
        body: { text, environment },
      });
      setDecision(result.decision);
      setSelected(result.decision.agent);
      triggerAgentHandoff("orchestrator", result.decision.agent, result.decision.techniqueName);
      setAgentActivity(result.decision.agent, "success");
      window.setTimeout(() => {
        setAgentActivity("orchestrator", "idle");
        setAgentActivity(result.decision.agent, "idle");
      }, 2200);
      const refreshed = await api<AgentsData>("agents");
      setData(refreshed);
    } catch (err) {
      setAgentActivity("orchestrator", "error");
      window.setTimeout(() => setAgentActivity("orchestrator", "idle"), 1600);
      setError((err as Error).message);
    } finally {
      setRouting(false);
    }
  }

  function replayRun(run: Run) {
    setSelected(run.agent);
    if (run.agent !== "orchestrator") {
      triggerAgentHandoff("orchestrator", run.agent, run.task);
    } else {
      setAgentActivity("orchestrator", "communicating");
      window.setTimeout(() => setAgentActivity("orchestrator", "idle"), 1400);
    }
  }

  async function copyPrompt() {
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt.system);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Clipboard access was blocked by the browser.");
    }
  }

  const topScore = decision?.scores[0]?.score ?? 0;

  const roster: AgentRosterStatus[] = (data?.agents ?? []).map((agent) => ({
    id: agent.id,
    name: agent.name,
    accent: agent.accent,
    enabled: agent.status === "active",
    isPersonal: agent.origin === "personal",
  }));

  const latestRun = data?.runs[0] ?? null;

  return (
    <Shell env="agents" title="Agent Universe">
      <div className="gx-page">
        <header className="gx-hero gx-hero-compact">
          <div>
            <span className="gx-eyebrow">
              <Cpu size={14} /> AGENT UNIVERSE
            </span>
            <h1>The system behind <em>your work.</em></h1>
            <p>
              Every specialist gr0tr1x can call, the exact prompt it is given, how the Orchestrator routes work, and what
              has actually run for you.
            </p>
          </div>
          <Link href="/agents/studio" className="gx-btn gx-btn-primary">
            <Sliders size={15} /> Open Agent Studio
          </Link>
        </header>

        {error && <div className="gx-error">{error}</div>}

        {roster.length > 0 && (
          <AgentUniverseScene
            agents={roster}
            selectedId={selected}
            onSelectAgent={setSelected}
            canReplay={Boolean(latestRun)}
            onReplayLastHandoff={latestRun ? () => replayRun(latestRun) : undefined}
          />
        )}

        <div className="gx-agent-grid">
          {data?.agents.map((agent) => (
            <button
              className={`gx-agent ${agent.status === "active" ? "active" : ""} ${selected === agent.id ? "selected" : ""}`}
              key={agent.id}
              onClick={() => setSelected(agent.id)}
              style={{ ["--agent" as string]: agent.accent }}
            >
              <header>
                <span className="gx-agent-orb">
                  <span />
                </span>
                <div>
                  <b>{agent.name}</b>
                  <Badge tone={agent.status === "active" ? "good" : "neutral"}>{agent.status}</Badge>
                </div>
              </header>
              <p>{agent.purpose}</p>
              <div className="gx-agent-caps">
                {agent.capabilities.slice(0, 3).map((capability) => (
                  <span key={capability}>{capability}</span>
                ))}
              </div>
              <footer>
                <span>
                  <Activity size={13} /> {agent.runs} task{agent.runs === 1 ? "" : "s"}
                </span>
                <small>{selected === agent.id ? "prompt shown below" : "view prompt"}</small>
              </footer>
            </button>
          ))}
        </div>

        <div className="gx-columns">
          <AnimatedContent className="gx-col-main" delay={0.04}>
            {/* ---------------- prompt inspector ---------------- */}
            <Panel
              title="Agent prompt"
              subtitle="The exact system prompt sent to the model for this specialist"
              action={
                prompt ? (
                  <div className="gx-prompt-actions">
                    <Badge tone={prompt.enabled ? "good" : "neutral"}>{prompt.enabled ? "enabled" : "disabled"}</Badge>
                    <Badge tone="accent">{prompt.tier} tier</Badge>
                    <Button variant="ghost" onClick={() => void copyPrompt()}>
                      {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copied" : "Copy"}
                    </Button>
                  </div>
                ) : undefined
              }
            >
              <div className="gx-prompt-picker">
                {data?.agents.map((agent) => (
                  <button
                    key={agent.id}
                    className={`gx-studio-pill ${selected === agent.id ? "active" : ""}`}
                    onClick={() => setSelected(agent.id)}
                    style={{ ["--agent" as string]: agent.accent }}
                  >
                    <span className="gx-studio-dot" />
                    {agent.name}
                  </button>
                ))}
              </div>

              {loadingPrompt && !prompt && <Spinner label="Assembling prompt…" />}

              {prompt && (
                <>
                  <div className="gx-prompt-meta">
                    <span>
                      <b>{prompt.name}</b> · {prompt.task} task
                    </span>
                    <span>
                      {prompt.characters.toLocaleString()} chars · {prompt.lines} lines · {prompt.sections.length} sections
                    </span>
                  </div>
                  <div className="gx-prompt-div" id="agent-prompt" data-no-cursor-fx="true">
                    <pre data-no-cursor-fx="true">{prompt.system}</pre>
                  </div>
                  <div className="gx-prompt-sections">
                    {prompt.sections.map((section) => (
                      <span key={section.label} className="gx-chip">
                        {section.label}
                      </span>
                    ))}
                    {!prompt.instruction && (
                      <span className="gx-chip gx-chip-warn">
                        no owner instruction — add one in Agent Studio
                      </span>
                    )}
                  </div>
                  <Note tone="info">
                    <Terminal size={14} /> This is assembled from the agent's fixed purpose, its environment rules and your
                    owner instruction. The same builder is used when the agent actually runs, so this cannot drift from what
                    is sent.
                  </Note>
                </>
              )}
            </Panel>

            {/* ---------------- routing ---------------- */}
            <Panel title="Routing techniques" subtitle="Evaluated in this order, every request">
              <ol className="gx-routing-list">
                {data?.techniques.map((technique, index) => (
                  <li key={technique.id}>
                    <span className="gx-routing-index">{String(index + 1).padStart(2, "0")}</span>
                    <div>
                      <div className="gx-routing-head">
                        <b>{technique.name}</b>
                        <code>{technique.weight}</code>
                      </div>
                      <p>{technique.description}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </Panel>

            <Panel title="Route a request" subtitle="Test the live router — the decision is recorded as real activity">
              <Field label="Request brief">
                <textarea
                  className="gx-textarea"
                  value={brief}
                  onChange={(event) => setBrief(event.target.value)}
                  placeholder="e.g. @mentor I want to derive the formula for a pendulum's period myself"
                  rows={3}
                  maxLength={2000}
                />
              </Field>
              <Field label="Coming from" hint="Environment affinity is applied before keyword scoring.">
                <AnimatedSelect
                  ariaLabel="Coming from environment"
                  value={environment}
                  onValueChange={setEnvironment}
                  options={ENVIRONMENTS}
                />
              </Field>
              <div className="gx-submit-row">
                <span>Try an @mention, an environment, or plain language.</span>
                <Button variant="primary" onClick={() => void route()} disabled={routing}>
                  {routing ? <LoaderCircle size={15} className="gx-spin" /> : <Send size={15} />} Route request
                </Button>
              </div>

              {decision && (
                <div className="gx-decision">
                  <div className="gx-decision-head">
                    <span className="gx-decision-icon">
                      <Route size={17} />
                    </span>
                    <div>
                      <small>ROUTED TO</small>
                      <b>{decision.agentName}</b>
                    </div>
                    <div className="gx-decision-badges">
                      <Badge tone="accent">{decision.tier} tier</Badge>
                      <Badge tone="good">{Math.round(decision.confidence * 100)}% confidence</Badge>
                    </div>
                  </div>
                  <p className="gx-decision-rationale">{decision.rationale}</p>
                  <div className="gx-decision-meta">
                    <span>
                      <b>Technique:</b> {decision.techniqueName}
                    </span>
                    <span>
                      <b>Task:</b> {decision.task}
                    </span>
                  </div>
                  <div className="gx-scores">
                    {decision.scores.map((score) => (
                      <div className={`gx-score ${score.agent === decision.agent ? "winner" : ""}`} key={score.agent}>
                        <div className="gx-score-top">
                          <b>{score.name}</b>
                          <span>{score.score.toFixed(1)}</span>
                        </div>
                        <div className="gx-score-bar">
                          <span style={{ width: `${topScore > 0 ? Math.max(3, (score.score / topScore) * 100) : 3}%` }} />
                        </div>
                        <small>{score.reasons.length ? score.reasons.join(" · ") : "no signals"}</small>
                      </div>
                    ))}
                  </div>
                  {decision.disabled.length > 0 && (
                    <Note tone="warn">
                      <Scissors size={14} /> Excluded because they are disabled in Agent Studio: {decision.disabled.join(", ")}.
                    </Note>
                  )}
                </div>
              )}
            </Panel>

            <Panel title="Execution history" subtitle="Real handoffs, in order">
              {data?.runs.length ? (
                <ul className="gx-runs">
                  {data.runs.map((run) => (
                    <li key={run.id}>
                      <span className="gx-run-dot" />
                      <div className="min-w-0 flex-1">
                        <b>{run.task}</b>
                        <p>{run.detail}</p>
                        <small>
                          {run.agent} · {run.status} · {run.durationMs}ms · {relative(run.createdAt)}
                        </small>
                      </div>
                      <Button variant="ghost" onClick={() => replayRun(run)}>
                        Replay 3D
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  icon={<Activity size={20} />}
                  title="No activity yet"
                  body="Work in any environment, or route a request above, and it will appear here."
                />
              )}
            </Panel>
          </AnimatedContent>

          <AnimatedContent className="gx-col-side" delay={0.1}>
            <Panel title="Who handles what" subtitle="Environment → primary agent">
              <ul className="gx-bullets">
                {Object.entries(data?.environment ?? {}).map(([key, agent]) => (
                  <li key={key}>
                    <Radio size={13} /> <b>{key}</b> → {agent}
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title="Routing rules that matter">
              <ul className="gx-bullets">
                <li>One clear owner per request — no delegation theatre.</li>
                <li>Disabled agents are removed before scoring, not after.</li>
                <li>An @mention is an explicit override, and it is logged.</li>
                <li>Confidence below the threshold keeps the work with the Orchestrator.</li>
                <li>Reasoning-heavy tasks select the strong model tier.</li>
              </ul>
              <Note tone="info">
                <Waves size={14} /> The technique list and the router share one source file, so the explanation you read is the
                logic that runs.
              </Note>
            </Panel>

            <Panel title="Tier guidance">
              <ul className="gx-bullets">
                <li>
                  <Cpu size={13} /> <b>Fast</b> — routine teaching turns, review prompts, short checks.
                </li>
                <li>
                  <Sparkles size={13} /> <b>Strong</b> — derivations, sparring, architecture, assessment grading.
                </li>
              </ul>
            </Panel>
          </AnimatedContent>
        </div>
      </div>
    </Shell>
  );
}
