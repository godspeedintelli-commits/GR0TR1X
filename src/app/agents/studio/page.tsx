"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, Cpu, LoaderCircle, Play, Save, Sliders, Sparkles, Terminal } from "lucide-react";
import Shell from "@/components/Shell";
import PersonalAgentStudio from "@/components/PersonalAgentStudio";
import PremiumGate from "@/components/PremiumGate";
import AgentCompanion from "@/components/agents3d/AgentCompanion";
import { AnimatedContent } from "@/components/reactbits";
import { Badge, Button, EmptyState, Field, Note, Panel } from "@/components/ui";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { setAgentActivity } from "@/lib/agent-events";
import { api } from "@/lib/client";
import type { AgentConfig } from "@/lib/types";

type Agent = {
  id: string;
  name: string;
  purpose: string;
  capabilities: string[];
  accent: string;
  runs: number;
  status: string;
  lastTask: string;
  origin?: "prebuilt" | "personal";
};

type StudioData = { agents: Agent[] };
type ConfigData = { config: AgentConfig };
type RunResult = {
  agent: string;
  text: string;
  provider: string;
  model: string;
  fallback: boolean;
  error: string | null;
};

export default function AgentStudioPage() {
  return (
    <PremiumGate feature="agentStudio">
      <StudioBody />
    </PremiumGate>
  );
}

function StudioBody() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [config, setConfig] = useState<AgentConfig>({});
  const [selected, setSelected] = useState("tutor");
  const [brief, setBrief] = useState("");
  const [result, setResult] = useState<RunResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      const [universe, stored] = await Promise.all([
        api<StudioData>("agents"),
        api<ConfigData>("agents", { action: "config" }),
      ]);
      setAgents(universe.agents.filter((agent) => agent.origin !== "personal"));
      setConfig(stored.config);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const agent = agents.find((entry) => entry.id === selected) ?? null;
  const entry = config[selected] ?? { enabled: true, instruction: "", tier: "fast" as const };
  const enabledCount = Object.values(config).filter((value) => value.enabled).length;

  function patch(next: Partial<typeof entry>) {
    setConfig({ ...config, [selected]: { ...entry, ...next } });
    setSaved(false);
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      await api("agents", { method: "PATCH", action: "config", body: { config } });
      setSaved(true);
      setTimeout(() => setSaved(false), 2400);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runTest() {
    if (!agent) return;
    if (!entry.enabled) {
      setError(`${agent.name} is disabled. Enable the agent before running a test.`);
      return;
    }
    setBusy(true);
    setError("");
    setResult(null);
    setAgentActivity(agent.id, "working");
    try {
      const output = await api<RunResult>("agents", {
        method: "POST",
        action: "run",
        body: { agent: agent.id, brief: brief.trim() },
      });
      setResult(output);
      setAgentActivity(agent.id, output.error ? "error" : "success");
      window.setTimeout(() => setAgentActivity(agent.id, "idle"), 1800);
      await load();
    } catch (err) {
      setAgentActivity(agent.id, "error");
      window.setTimeout(() => setAgentActivity(agent.id, "idle"), 1800);
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell env="agents" title="Agent Studio">
      <div className="gx-page">
        <header className="gx-hero gx-hero-compact">
          <div>
            <span className="gx-eyebrow">
              <Sliders size={14} /> AGENT STUDIO
            </span>
            <h1>Decide how your specialists <em>behave.</em></h1>
            <p>
              Every agent has a clear purpose. Here you can switch it on or off, add owner instructions and choose which
              model tier it uses. Test runs really execute — and are labelled when no model is connected.
            </p>
          </div>
          <Link href="/agents" className="gx-btn gx-btn-ghost">
            Agent Universe <ArrowRight size={15} />
          </Link>
        </header>

        {error && <div className="gx-error">{error}</div>}

        <PersonalAgentStudio onChange={() => void load()} />

        <div className="gx-columns">
          <AnimatedContent className="gx-col-main" delay={0.04}>
            <Panel
              title="Configure an agent"
              subtitle={`${enabledCount} of ${agents.length} agents enabled`}
              action={
                <Button variant="primary" onClick={() => void save()} disabled={busy}>
                  {saved ? <Check size={15} /> : <Save size={15} />} {saved ? "Saved" : "Save configuration"}
                </Button>
              }
            >
              {agent ? (
                <div className="gx-studio">
                  <div className="gx-studio-picker">
                    {agents.map((item) => {
                      const value = config[item.id];
                      return (
                        <button
                          key={item.id}
                          className={`gx-studio-pill ${selected === item.id ? "active" : ""} ${value?.enabled === false ? "off" : ""}`}
                          onClick={() => setSelected(item.id)}
                          style={{ ["--agent" as string]: item.accent }}
                        >
                          <span className="gx-studio-dot" />
                          {item.name}
                          {value?.enabled === false && <small>off</small>}
                        </button>
                      );
                    })}
                  </div>

                  <div className="gx-studio-head">
                    <div>
                      <h3>{agent.name}</h3>
                      <p>{agent.purpose}</p>
                    </div>
                    <Badge tone={entry.enabled ? "good" : "neutral"}>{entry.enabled ? "enabled" : "disabled"}</Badge>
                  </div>

                  <AgentCompanion
                    variant="studio"
                    agentId={agent.id}
                    accentColor={agent.accent}
                    stateOverride={!entry.enabled ? "sleeping" : busy ? "working" : undefined}
                    height={210}
                  />

                  <div className="gx-agent-caps">
                    {agent.capabilities.map((capability) => (
                      <span key={capability}>{capability}</span>
                    ))}
                  </div>

                  <div className="gx-studio-controls">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={entry.enabled}
                      className={`gx-toggle ${entry.enabled ? "on" : ""}`}
                      onClick={() => patch({ enabled: !entry.enabled })}
                    >
                      <span className="gx-toggle-track">
                        <span className="gx-toggle-thumb" />
                      </span>
                      <span className="gx-toggle-text">
                        <b>Agent enabled</b>
                        <small>When disabled, gr0tr1x will not hand it work.</small>
                      </span>
                    </button>

                    <Field label="Model tier" hint="Fast suits routine teaching and review. Strong suits reasoning-heavy work.">
                      <div className="gx-seg">
                        <button className={entry.tier === "fast" ? "active" : ""} onClick={() => patch({ tier: "fast" })}>
                          Fast
                        </button>
                        <button className={entry.tier === "strong" ? "active" : ""} onClick={() => patch({ tier: "strong" })}>
                          Strong
                        </button>
                      </div>
                    </Field>

                    <Field label="Model provider" hint="The same saved configuration is used in debates.">
                      <AnimatedSelect
                        ariaLabel="Model provider"
                        value={entry.provider ?? "auto"}
                        onValueChange={(value) => patch({ provider: value as "auto" | "openai" | "anthropic", model: "" })}
                        options={[
                          { value: "auto", label: "Automatic provider" },
                          { value: "openai", label: "OpenAI" },
                          { value: "anthropic", label: "Anthropic" },
                        ]}
                      />
                    </Field>
                    <Field label="Exact model ID (optional)" hint="Leave blank to use the chosen tier's server default.">
                      <input className="gx-input" value={entry.model ?? ""} disabled={!entry.provider || entry.provider === "auto"} onChange={(event) => patch({ model: event.target.value })} placeholder="Server-configured model" maxLength={100} />
                    </Field>
                    <div className="personal-agent-tools"><span className="gx-field-label">Permitted tools</span>
                      {(["transcript", "shared-memory", "calculator"] as const).map((tool) => <label key={tool}>
                        <input type="checkbox" checked={(entry.tools ?? ["transcript"]).includes(tool)} onChange={(event) => patch({ tools: event.target.checked ? [...(entry.tools ?? ["transcript"]), tool] : (entry.tools ?? ["transcript"]).filter((id) => id !== tool) })} />{tool}
                      </label>)}
                    </div>
                    <Field label="Owner instruction" hint="Appended to this agent's fixed purpose. It cannot remove the honesty rules.">
                      <textarea
                        className="gx-textarea gx-textarea-sm"
                        value={entry.instruction}
                        onChange={(event) => patch({ instruction: event.target.value })}
                        placeholder="Example: always give a worked example before asking me to try."
                        rows={3}
                        maxLength={1200}
                      />
                    </Field>
                  </div>
                </div>
              ) : (
                <div className="gx-boot">
                  <LoaderCircle size={16} className="gx-spin" /> Loading agents…
                </div>
              )}
            </Panel>

            <Panel title="Test this agent" subtitle="A real execution, recorded in Agent Universe">
              <Field label="Brief" hint="What should the agent do right now?">
                <textarea
                  className="gx-textarea"
                  value={brief}
                  onChange={(event) => setBrief(event.target.value)}
                  placeholder={agent ? `Ask ${agent.name} to demonstrate its specialism…` : ""}
                  rows={3}
                  maxLength={2000}
                />
              </Field>
              <div className="gx-submit-row">
                <span>
                  <Terminal size={13} /> Nothing is invented: if no provider is connected the output is labelled local.
                </span>
                <Button variant="primary" onClick={() => void runTest()} disabled={busy || !agent}>
                  {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Play size={15} />} Run test
                </Button>
              </div>

              {result && (
                <div className="gx-studio-result">
                  <div className="gx-review-meta">
                    <Badge tone={result.fallback ? "warn" : "good"}>{result.fallback ? "local engine" : result.provider}</Badge>
                    <span>{result.model}</span>
                  </div>
                  <p>{result.text}</p>
                  {result.error && <Note tone="warn">{result.error}</Note>}
                </div>
              )}
            </Panel>
          </AnimatedContent>

          <AnimatedContent className="gx-col-side" delay={0.1}>
            <Panel title="How configuration is applied" subtitle="Server-side, on every handoff">
              <ul className="gx-bullets">
                <li>Disabled agents are rejected by the API, not merely hidden in the UI.</li>
                <li>Owner instructions are appended to the agent's fixed purpose.</li>
                <li>Honesty rules always win: no fabricated results, no fake verification.</li>
                <li>Test runs are written to real execution history.</li>
              </ul>
            </Panel>

            <Panel title="Tier guidance">
              <ul className="gx-bullets">
                <li>
                  <Cpu size={13} /> <b>Fast</b> — routine teaching turns, review prompts, short checks.
                </li>
                <li>
                  <Sparkles size={13} /> <b>Strong</b> — derivations, sparring, architecture, assessment grading.
                </li>
                <li>Model names come from environment variables, never hardcoded.</li>
              </ul>
            </Panel>

            {agents.length > 0 && (
              <Panel title="Current activity">
                {agents.filter((item) => item.runs > 0).length ? (
                  <ul className="gx-simple-list">
                    {agents
                      .filter((item) => item.runs > 0)
                      .sort((a, b) => b.runs - a.runs)
                      .map((item) => (
                        <li key={item.id}>
                          <Cpu size={15} />
                          <div>
                            <b>{item.name}</b>
                            <small>
                              {item.runs} run{item.runs === 1 ? "" : "s"}
                              {item.lastTask ? ` · ${item.lastTask.slice(0, 48)}` : ""}
                            </small>
                          </div>
                        </li>
                      ))}
                  </ul>
                ) : (
                  <EmptyState icon={<Cpu size={20} />} title="No activity yet" body="Run a test or use any environment." />
                )}
              </Panel>
            )}
          </AnimatedContent>
        </div>
      </div>
    </Shell>
  );
}
