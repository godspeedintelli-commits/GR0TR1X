"use client";

import { useEffect, useState } from "react";
import { Check, LoaderCircle, Plus, Save, ShieldCheck, Trash2, UserRoundCog } from "lucide-react";
import AgentCompanion from "@/components/agents3d/AgentCompanion";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { Button, Field, Note, Panel } from "@/components/ui";
import { api } from "@/lib/client";
import type { AgentModel, AgentTool } from "@/lib/debate-types";

type PersonalAgent = { id: string; name: string; purpose: string; instructions: string; capabilities: string[]; tools: AgentTool[]; model: AgentModel; enabled: boolean; accent: string };
const EMPTY = { name: "", purpose: "", instructions: "", capabilities: [] as string[], tools: ["transcript"] as AgentTool[], model: { provider: "auto", model: "", tier: "strong" } as AgentModel, enabled: true, accent: "#7e9d9a" };

export default function PersonalAgentStudio({ onChange }: { onChange?: () => void }) {
  const [agents, setAgents] = useState<PersonalAgent[]>([]);
  const [draft, setDraft] = useState(EMPTY);
  const [capabilities, setCapabilities] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [allowed, setAllowed] = useState(true);
  const [testing, setTesting] = useState(false);
  async function load() {
    try {
      const data = await api<{ agents: PersonalAgent[]; testAccess: boolean }>("agents", { action: "personal-list" });
      setAgents(data.agents); setTesting(data.testAccess); setAllowed(true);
    } catch (reason) { setError((reason as Error).message); setAllowed(false); }
  }
  useEffect(() => { void load(); }, []);
  function reset() { setDraft(EMPTY); setEditing(null); setCapabilities(""); setError(""); }
  async function save() {
    setBusy(true); setError(""); setNotice("");
    try {
      await api("agents", { method: editing ? "PATCH" : "POST", action: editing ? "personal-update" : "personal-create", id: editing ?? undefined,
        body: { ...draft, capabilities: capabilities.split(",").map((item) => item.trim()).filter(Boolean) } });
      reset(); await load(); onChange?.(); setNotice("Saved to the shared agent registry. This agent can now participate in your debates.");
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function remove(agent: PersonalAgent) {
    if (!window.confirm(`Delete ${agent.name}? Its past debate contributions remain saved, but it cannot take new turns.`)) return;
    setBusy(true);
    try { await api("agents", { method: "DELETE", action: "personal-delete", id: agent.id }); if (editing === agent.id) reset(); await load(); onChange?.(); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  return <Panel title="Your personally created agents" subtitle={`One registry for Agent Studio, Agent Universe and debates. ${testing ? "Premium access is open for testing." : "Available with Premium."}`}>
    {error && <div className="gx-error" role="alert">{error}</div>}
    {notice && <Note tone="good"><Check size={15}/>{notice}</Note>}
    {allowed && <div className="personal-agent-layout">
      <div className="personal-agent-list"><button className="gx-btn gx-btn-ghost gx-btn-block" onClick={reset}><Plus size={15}/> Create an agent</button>{agents.map((agent) => <div className={`personal-agent-row ${editing === agent.id ? "selected" : ""}`} key={agent.id}><button onClick={() => { setEditing(agent.id); setDraft(agent); setCapabilities(agent.capabilities.join(", ")); setError(""); }}><span style={{ background: agent.accent }}>{agent.name.slice(0, 1)}</span><div><b>{agent.name}</b><small>{agent.enabled ? "Enabled" : "Disabled"} · {agent.model.model || `${agent.model.tier} default`}</small></div></button><button onClick={() => void remove(agent)} aria-label={`Delete ${agent.name}`} disabled={busy}><Trash2 size={14}/></button></div>)}{!agents.length && <p className="gx-muted">Your specialists will appear here. Each has its own instructions, capabilities, tools and model configuration.</p>}</div>
      <div className="personal-agent-form"><div className="personal-agent-form-head"><UserRoundCog size={20}/><h3>{editing ? "Edit your agent" : "Give a new perspective an identity"}</h3></div><AgentCompanion variant="studio" agentId={editing ?? `draft-${draft.name.trim().toLowerCase() || "custom"}`} accentColor={draft.accent} stateOverride={!draft.enabled ? "sleeping" : busy ? "working" : undefined} height={185} /><div className="personal-agent-grid"><Field label="Agent name"><input className="gx-input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={60} placeholder="e.g. Systems Skeptic"/></Field><Field label="Identity color"><input className="gx-input" type="color" value={draft.accent} onChange={(e) => setDraft({ ...draft, accent: e.target.value })}/></Field></div><Field label="Purpose"><input className="gx-input" value={draft.purpose} onChange={(e) => setDraft({ ...draft, purpose: e.target.value })} maxLength={500} placeholder="What should this agent specialize in?"/></Field><Field label="System instructions" hint="These remain part of its identity in every debate. Debate roles add a perspective; they do not replace this."><textarea className="gx-textarea" value={draft.instructions} onChange={(e) => setDraft({ ...draft, instructions: e.target.value })} rows={4} maxLength={4000} placeholder="Describe how your agent should reason, challenge assumptions and communicate…"/></Field><Field label="Capabilities" hint="Comma separated, up to eight."><input className="gx-input" value={capabilities} onChange={(e) => setCapabilities(e.target.value)} placeholder="Risk analysis, systems thinking, evidence review"/></Field><div className="personal-agent-grid"><Field label="Provider"><AnimatedSelect ariaLabel="Personal agent provider" value={draft.model.provider} onValueChange={(val) => setDraft({ ...draft, model: { ...draft.model, provider: val as AgentModel["provider"], model: "" } })} options={[{ value: "auto", label: "Automatic" }, { value: "openai", label: "OpenAI" }, { value: "anthropic", label: "Anthropic" }]}/></Field><Field label="Model tier"><AnimatedSelect ariaLabel="Personal agent tier" value={draft.model.tier} onValueChange={(val) => setDraft({ ...draft, model: { ...draft.model, tier: val as AgentModel["tier"] } })} options={[{ value: "fast", label: "Fast" }, { value: "strong", label: "Strong" }]}/></Field></div><Field label="Exact model ID (optional)" hint="Leave blank for the configured server default. An exact ID requires a specific provider."><input className="gx-input" value={draft.model.model} onChange={(e) => setDraft({ ...draft, model: { ...draft.model, model: e.target.value } })} maxLength={100} disabled={draft.model.provider === "auto"} placeholder="Server model default"/></Field><div className="personal-agent-tools"><span className="gx-field-label">Permitted tools</span>{[{ key: "transcript", label: "Debate transcript" }, { key: "shared-memory", label: "Explicitly shared memory" }, { key: "calculator", label: "Restricted calculator" }].map((tool) => <label key={tool.key}><input type="checkbox" checked={draft.tools.includes(tool.key as AgentTool)} onChange={(e) => setDraft({ ...draft, tools: e.target.checked ? [...draft.tools, tool.key as AgentTool] : draft.tools.filter((id) => id !== tool.key) })}/>{tool.label}</label>)}</div><label className="personal-agent-enabled"><input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}/> Agent enabled</label><Note tone="info"><ShieldCheck size={15}/>Private to your account. No agent can run unrestricted code or use a tool outside this allow-list. API keys remain on the server.</Note><Button variant="primary" onClick={() => void save()} disabled={busy}>{busy ? <LoaderCircle size={15} className="gx-spin"/> : <Save size={15}/>} {editing ? "Save agent" : "Register agent"}</Button></div>
    </div>}
  </Panel>;
}
