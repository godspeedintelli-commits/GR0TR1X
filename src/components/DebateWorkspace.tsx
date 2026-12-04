"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, Check, CheckCheck, ChevronDown, ChevronRight, Clock3, Download, History, Lightbulb, LoaderCircle, MessageCircle, Pause, Play, Plus, RotateCcw, Scale, ShieldCheck, SkipForward, Sparkles, Swords, Trash2, Users, X } from "lucide-react";
import ImportPicker from "@/components/ImportPicker";
import DebateStage3D from "@/components/agents3d/DebateStage3D";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { api, download, relative } from "@/lib/client";
import { DEBATE_STAGES, MODULE_DEBATE, type AgentCatalogue, type DebateContribution, type DebateParticipant, type DebateRecord, type RegisteredAgent } from "@/lib/debate-types";
import type { ModuleId } from "@/lib/modes";
import type { MemoryRef } from "@/lib/types";

type Seat = { agentId: string; role: string; perspective: string };
const cursorOf = (debate: DebateRecord) => `${debate.currentRound}:${debate.rounds[debate.currentRound].attempt}:${debate.rounds[debate.currentRound].contributions.length}`;
const totalTurns = (stage: number, agents: number) => stage === 5 ? 1 : stage === 2 ? agents * 2 : agents;

export default function DebateWorkspace({ module, notebookId, initialTopic = "" }: { module: ModuleId; notebookId?: string; initialTopic?: string }) {
  const moduleInfo = MODULE_DEBATE[module];
  const [catalogue, setCatalogue] = useState<AgentCatalogue | null>(null);
  const [history, setHistory] = useState<DebateRecord[]>([]);
  const [active, setActive] = useState<DebateRecord | null>(null);
  const [topic, setTopic] = useState(initialTopic);
  const [context, setContext] = useState("");
  const [refs, setRefs] = useState<MemoryRef[]>([]);
  const [seats, setSeats] = useState<Seat[]>(moduleInfo.defaults.map((agentId, index) => ({ agentId, role: moduleInfo.roles[index], perspective: moduleInfo.perspectives[index] })));
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState(false);
  const [autoRun, setAutoRun] = useState(false);
  const [tick, setTick] = useState(0);
  const [viewStage, setViewStage] = useState(0);
  const [showHistory, setShowHistory] = useState(false);
  const [showIdentity, setShowIdentity] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [referenceTarget, setReferenceTarget] = useState<string | null>(null);
  const runningRequest = useRef(false);
  const activeId = useRef<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    void Promise.all([api<AgentCatalogue>("debate", { action: "catalogue" }), api<{ debates: DebateRecord[] }>("debate", { query: { module } })])
      .then(([agents, saved]) => { if (alive) { setCatalogue(agents); setHistory(saved.debates); } })
      .catch((reason: Error) => { if (alive) setError(reason.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [module]);

  function sync(debate: DebateRecord) {
    setHistory((items) => [debate, ...items.filter((entry) => entry.id !== debate.id)]);
    if (activeId.current === debate.id) setActive(debate);
  }

  // Deliberately one request per turn. No completed turn is repeated on reload.
  useEffect(() => {
    if (!autoRun || !active || active.status !== "running" || runningRequest.current) return;
    const id = active.id;
    const cursor = cursorOf(active);
    const timer = window.setTimeout(async () => {
      if (activeId.current !== id) return;
      runningRequest.current = true; setWorking(true);
      try {
        const data = await api<{ debate: DebateRecord; busy?: boolean }>("debate", { method: "POST", action: "step", id, body: { cursor } });
        sync(data.debate);
        if (data.debate.status !== "running") setAutoRun(false);
      } catch (reason) {
        setError((reason as Error).message); setAutoRun(false);
        const latest = await api<{ debate: DebateRecord }>("debate", { id }).catch(() => null);
        if (latest) sync(latest.debate);
      } finally {
        runningRequest.current = false; setWorking(false); setTick((value) => value + 1);
      }
    }, active.leaseToken ? 1100 : 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun, active?.id, active?.status, active?.currentRound, active?.rounds, tick]);

  // If another tab or a disconnected request is finishing a turn, watch its real state.
  useEffect(() => {
    if (!active?.leaseToken || autoRun) return;
    const id = active.id;
    const timer = window.setInterval(() => {
      void api<{ debate: DebateRecord }>("debate", { id }).then((data) => sync(data.debate)).catch(() => {});
    }, 1600);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, active?.leaseToken, autoRun]);

  useEffect(() => { if (autoRun) endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [active?.rounds, autoRun]);

  const agents = catalogue?.agents.filter((agent) => agent.id !== "judge") ?? [];
  const judge = catalogue?.agents.find((agent) => agent.id === "judge");
  const round = active?.rounds[viewStage];
  const current = active?.rounds[active.currentRound];
  const complete = active?.status === "completed";
  const viewedContributions = round?.contributions ?? [];
  const allContributions = active?.rounds.flatMap((entry) => entry.contributions) ?? [];
  const savedTurns = allContributions.length;
  const archived = active?.archive.filter((entry) => entry.id === round?.id) ?? [];

  const anyDisabled = seats.some((seat) => !agents.find((agent) => agent.id === seat.agentId)?.enabled);

  function followReference(id: string) {
    if (!active) return;
    const index = active.rounds.findIndex((stage) => stage.contributions.some((item) => item.id === id));
    if (index >= 0) setViewStage(index);
    else {
      const archivedRound = active.archive.find((stage) => stage.contributions.some((item) => item.id === id));
      if (archivedRound) setViewStage(DEBATE_STAGES.findIndex((stage) => stage.id === archivedRound.id));
    }
    setReferenceTarget(id);
  }
  useEffect(() => {
    if (!referenceTarget) return;
    const element = document.getElementById(`turn-${referenceTarget}`);
    if (element) {
      element.closest("details")?.setAttribute("open", "");
      element.scrollIntoView({ behavior: "smooth", block: "center" });
      element.focus({ preventScroll: true });
    }
    setReferenceTarget(null);
  }, [referenceTarget, viewStage]);

  async function create() {
    if (topic.trim().length < 8) { setError("Give the agents a clear question or decision to debate."); return; }
    setBusy(true); setError("");
    try {
      const data = await api<{ debate: DebateRecord }>("debate", { method: "POST", action: "create", body: { module, notebookId, topic: topic.trim(), context, participants: seats, execution: preview ? "preview" : "live", importRefs: refs } });
      activeId.current = data.debate.id; setActive(data.debate); sync(data.debate); setViewStage(0); setShowHistory(false);
      setRefs([]); setAutoRun(false);
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  async function open(debate: DebateRecord) {
    setAutoRun(false); setBusy(true); setError("");
    try {
      const data = await api<{ debate: DebateRecord }>("debate", { id: debate.id });
      activeId.current = data.debate.id; setActive(data.debate); sync(data.debate); setViewStage(data.debate.currentRound); setShowHistory(false);
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  async function control(action: "continue" | "resume" | "pause" | "repeat" | "skip") {
    if (!active) return;
    if (action === "repeat" && !window.confirm(`Repeat ${DEBATE_STAGES[viewStage].title}? This attempt and all dependent later stages will be archived, not deleted.`)) return;
    if (action === "skip" && !window.confirm(`Skip ${DEBATE_STAGES[active.currentRound].title}? The Judge will be told this stage was skipped.`)) return;
    setAutoRun(false); setBusy(true); setError("");
    try {
      const data = await api<{ debate: DebateRecord }>("debate", { method: "POST", action, id: active.id, body: { cursor: cursorOf(active), roundIndex: viewStage } });
      sync(data.debate); setViewStage(data.debate.currentRound);
      if (action === "continue" || action === "resume") setAutoRun(true);
    } catch (reason) {
      setError((reason as Error).message);
      const latest = await api<{ debate: DebateRecord }>("debate", { id: active.id }).catch(() => null);
      if (latest) sync(latest.debate);
    } finally { setBusy(false); }
  }

  async function remove(debate: DebateRecord) {
    if (!window.confirm("Delete this debate, including its archived attempts?")) return;
    setBusy(true); setAutoRun(false);
    try {
      await api("debate", { method: "DELETE", action: "delete", id: debate.id });
      setHistory((items) => items.filter((item) => item.id !== debate.id));
      if (activeId.current === debate.id) { activeId.current = null; setActive(null); }
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  function fresh() { setAutoRun(false); activeId.current = null; setActive(null); setTopic(initialTopic); setError(""); setShowHistory(false); }
  function exportDebate() {
    if (!active) return;
    download(`gr0tr1x-debate-${active.id.slice(0, 8)}.json`, JSON.stringify(active, null, 2));
    setCopied(true); window.setTimeout(() => setCopied(false), 2000);
  }

  const primaryLabel = current?.status === "completed" ? `Continue to ${DEBATE_STAGES[Math.min((active?.currentRound ?? 0) + 1, 5)].short}`
    : active?.status === "paused" || active?.status === "error" || (current?.contributions.length ?? 0) > 0 ? "Resume this round" : "Run this round";

  return <section className="debate-workspace" aria-label={`${module} agent debate`}>
    <header className="debate-hero">
      <div><div className="debate-eyebrow"><Swords size={14} /> A BETTER WAY TO THINK IT THROUGH</div><h1>{active ? "The floor is open." : moduleInfo.title}</h1><p>{active ? "Different perspectives. A shared question. Every argument, challenge and change of mind, preserved." : moduleInfo.description}</p></div>
      <div className="debate-hero-actions"><button className={`db-btn ${showHistory ? "selected" : ""}`} onClick={() => setShowHistory(!showHistory)}><History size={15} /> Saved debates <span className="db-count">{history.length}</span></button>{active && <button className="db-btn db-btn-primary" onClick={fresh} disabled={working}><Plus size={15} /> New debate</button>}</div>
    </header>
    {error && <div className="debate-alert error" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss error"><X size={15}/></button></div>}

    {showHistory && <div className="debate-history"><div className="db-section-label"><History size={14} /> YOUR {module.toUpperCase()} DEBATES</div>{history.length ? history.map((debate) => <div className="db-history-row" key={debate.id}><button onClick={() => void open(debate)} disabled={busy}><span className={`db-status-dot ${debate.status}`}/><span><b>{debate.topic}</b><small>{debate.participants.map((agent) => agent.name).join(" · ")} · {relative(debate.updatedAt)}</small></span><span className="db-history-status">{debate.status} · {debate.execution}</span><ArrowRight size={16}/></button><button aria-label={`Delete debate ${debate.topic}`} onClick={() => void remove(debate)}><Trash2 size={14}/></button></div>) : <p className="db-muted">Your debates will appear here. Every completed turn is saved automatically.</p>}</div>}

    {!active ? <div className="db-setup-grid">
      <div className="db-setup-main">
        <div className="db-brief"><div className="db-section-label"><MessageCircle size={14} /> THE QUESTION AT THE TABLE</div><label className="db-sr" htmlFor={`debate-topic-${module}`}>Debate topic</label><textarea id={`debate-topic-${module}`} value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={1000} rows={2} placeholder={moduleInfo.topicPlaceholder}/><div className="db-brief-bottom"><span>Make it specific. Leave room for disagreement.</span><span>{topic.length}/1,000</span></div></div>
        <div className="db-seating-heading"><div><h2>Choose your thinking partners</h2><p>Registered agents, each with a different perspective—not a list of AI models.</p></div><span className="db-seat-count"><Users size={14}/>{seats.length} / 4 seats</span></div>
        <div className="db-seats">{seats.map((seat, index) => {
          const agent = agents.find((entry) => entry.id === seat.agentId);
          return <div className="db-seat" key={index} style={{ "--agent-color": agent?.accent ?? "#708a8b" } as React.CSSProperties}>
            <div className="db-seat-top"><span className="db-seat-number">SEAT {String(index + 1).padStart(2, "0")}</span>{seats.length > 2 && <button aria-label={`Remove seat ${index + 1}`} onClick={() => setSeats((items) => items.filter((_, i) => i !== index))}><X size={13}/></button>}</div>
            <div className="db-agent-select" style={{ paddingRight: 4 }}>
              <span className="db-agent-avatar">{agent?.name.slice(0, 1) ?? "?"}</span>
              <div className="flex-1 min-w-0">
                <AnimatedSelect
                  ariaLabel={`Agent for seat ${index + 1}`}
                  size="sm"
                  disabled={loading}
                  value={seat.agentId}
                  onValueChange={(nextId) => setSeats((items) => items.map((item, i) => (i === index ? { ...item, agentId: nextId } : item)))}
                  options={[
                    ...agents
                      .filter((entry) => entry.origin === "prebuilt")
                      .map((entry) => ({
                        value: entry.id,
                        label: `${entry.name}${entry.enabled ? "" : " · disabled"}`,
                        disabled: !entry.enabled || seats.some((s, i) => i !== index && s.agentId === entry.id),
                      })),
                    ...(catalogue?.customAccess
                      ? agents
                          .filter((entry) => entry.origin === "personal")
                          .map((entry) => ({
                            value: entry.id,
                            label: `${entry.name}${entry.enabled ? "" : " · disabled"} (Custom)`,
                            disabled: !entry.enabled || seats.some((s, i) => i !== index && s.agentId === entry.id),
                          }))
                      : []),
                  ]}
                />
              </div>
            </div>
            <p className="db-agent-purpose">{agent?.purpose ?? "Loading registered agents…"}</p>
            <label className="db-field"><span>Debate role</span><input value={seat.role} onChange={(e) => setSeats((items) => items.map((item, i) => i === index ? { ...item, role: e.target.value } : item))} maxLength={100}/></label>
            <label className="db-field"><span>Perspective to bring</span><textarea value={seat.perspective} onChange={(e) => setSeats((items) => items.map((item, i) => i === index ? { ...item, perspective: e.target.value } : item))} rows={3} maxLength={700}/></label>
            <div className="db-agent-footer"><span><span className="db-tiny-dot"/>{agent?.origin === "personal" ? "Your agent" : "Prebuilt agent"}</span><button onClick={() => setShowIdentity(showIdentity === agent?.id ? null : agent?.id ?? null)}>Inspect identity <ChevronRight size={12}/></button></div>
            {showIdentity === agent?.id && agent && <Identity agent={agent}/>}
          </div>;
        })}</div>
        {seats.length < 4 && <button className="db-add-seat" onClick={() => { const next = agents.find((agent) => agent.enabled && !seats.some((seat) => seat.agentId === agent.id)); if (next) setSeats([...seats, { agentId: next.id, role: "Offer an alternative", perspective: "Identify a distinct alternative and the conditions in which it would work better." }]); }}><Plus size={15}/> Add another perspective</button>}
        <div className="db-context"><details><summary><BookOpen size={15}/> Add background or decision criteria <ChevronDown size={14}/></summary><textarea className="gx-textarea" value={context} onChange={(e) => setContext(e.target.value)} rows={3} maxLength={6000} placeholder="Constraints, relevant evidence, or the project context agents should consider…"/></details><ImportPicker value={refs} onChange={setRefs} title="Bring in saved context" hint="Select the lessons, sessions or projects you want agents to read. Agents need the shared-memory tool permission to read imported digests."/></div>
        <div className="db-launch"><div>{!catalogue?.providerConfigured && !loading && <p className="db-provider-note">No AI provider is connected. Live mode will pause safely rather than invent agent arguments.</p>}<label className="db-preview-option"><input type="checkbox" checked={preview} onChange={(e) => setPreview(e.target.checked)}/><span>Use protocol preview <small>Test the lifecycle with labeled scaffolds, not live AI arguments.</small></span></label></div><button className="db-btn db-btn-primary db-launch-btn" onClick={() => void create()} disabled={busy || loading || anyDisabled || !judge?.enabled}>{busy ? <LoaderCircle size={17} className="gx-spin"/> : <Swords size={17}/>} Set the debate in motion <ArrowRight size={16}/></button></div>
      </div>
      <aside className="db-setup-side"><div className="db-judge-card"><div className="db-judge-icon"><Scale size={24}/></div><div className="db-section-label">AN INDEPENDENT PERSPECTIVE</div><h3>Meet your Judge.</h3><p>The Judge stays out of the exchange, then weighs the arguments—not the personalities.</p><div className="db-judge-profile"><span className="db-agent-avatar">J</span><div><b>{judge?.name ?? "Judge"}</b><small>No assigned side · {judge?.enabled === false ? "disabled in Studio" : "independent evaluator"}</small></div><ShieldCheck size={17}/></div><ul><li>Quality of reasoning and evidence</li><li>Weak links and unanswered challenges</li><li>Where the agents agree—and still differ</li></ul></div><div className="db-how-it-works"><span className="db-section-label">SIX STAGES. ONE SHARED THREAD.</span>{DEBATE_STAGES.map((stage, index) => <div key={stage.id}><span>{String(index + 1).padStart(2, "0")}</span><div><b>{stage.title}</b><small>{stage.description}</small></div></div>)}</div><div className="db-side-note"><Lightbulb size={18}/><p>You’re not watching separate answers. Each agent reads the debate so far and responds to specific contributions.</p></div><Link className="db-studio-link" href="/agents/studio">Create or configure your agents <ArrowRight size={14}/></Link><small className="db-access-note">Personal agents: {catalogue?.customAccess ? catalogue.testAccess ? "Premium access open for testing." : "included in your plan." : "Premium required. Prebuilt agents are available."}</small></aside>
    </div> : <div className="db-live">
      <div className="db-topic-bar"><div><span className="db-section-label">THE QUESTION AT THE TABLE</span><h2>{active.topic}</h2></div><div><span className={`db-state-badge ${active.status}`}><span/>{active.status === "ready" ? "Ready to continue" : active.status}</span><button className="db-icon-btn" onClick={exportDebate} title="Export complete debate"><Download size={16}/></button></div></div>
      {active.execution === "preview" && <div className="debate-alert preview"><Sparkles size={15}/><span><b>Protocol preview</b> · Contributions below are labeled local scaffolds, not model-generated arguments or a verified judgment.</span></div>}
      {active.error && <div className="debate-alert error" role="alert"><span><b>The turn was not completed.</b> {active.error} All earlier contributions are saved.</span></div>}
      <div className="db-participant-strip">{active.participants.map((agent, index) => <button key={agent.id} onClick={() => setShowIdentity(showIdentity === agent.id ? null : agent.id)} className={showIdentity === agent.id ? "selected" : ""} style={{ "--agent-color": agent.accent } as React.CSSProperties}><span className="db-agent-avatar">{agent.name.slice(0, 1)}</span><span><b>{agent.name}</b><small>{agent.role}</small></span><span className="db-participant-no">0{index + 1}</span></button>)}<div className="db-judge-seat"><Scale size={20}/><span><b>Judge</b><small>Independent · final stage</small></span><ShieldCheck size={16}/></div></div>
      {showIdentity && [...active.participants, active.judge].filter((agent) => agent.id === showIdentity).map((agent) => <Identity key={agent.id} agent={agent}/>)}
      {(() => {
        const latestTurn = viewedContributions[viewedContributions.length - 1] ?? allContributions[allContributions.length - 1];
        const liveSpeaker =
          working && active.status === "running"
            ? active.currentRound === 5
              ? "judge"
              : active.participants[(current?.contributions.length ?? 0) % Math.max(1, active.participants.length)]?.id
            : latestTurn?.agentId;
        return (
          <DebateStage3D
            participants={active.participants.map((agent, index) => ({
              seatId: `${agent.id}-${index}`,
              agentId: agent.id,
              name: agent.name,
              accent: agent.accent,
            }))}
            activeSpeakerAgentId={liveSpeaker ?? null}
            targetAgentId={latestTurn?.targetAgentId ?? null}
            isBusy={working || busy}
            roundNumber={active.currentRound + 1}
            selectedSeatAgentId={showIdentity}
            onSelectAgent={(id) => setShowIdentity((prev) => (prev === id ? null : id))}
          />
        );
      })()}
      <nav className="db-stepper" aria-label="Debate stages">{active.rounds.map((entry, index) => <button key={entry.id} aria-current={index === active.currentRound ? "step" : undefined} className={`${entry.status} ${viewStage === index ? "viewed" : ""}`} onClick={() => setViewStage(index)}><span className="db-step-circle">{entry.status === "completed" ? <Check size={13}/> : entry.status === "skipped" ? <SkipForward size={11}/> : String(index + 1).padStart(2, "0")}</span><span><b>{DEBATE_STAGES[index].short}</b><small>{entry.status === "active" ? "Current stage" : entry.status === "completed" ? "Completed" : entry.status === "skipped" ? "Skipped" : "Upcoming"}</small></span>{index < 5 && <span className="db-step-line"/>}</button>)}</nav>
      <div className="db-round-layout"><section className="db-round-panel"><header><div><span className="db-section-label">ROUND {String(viewStage + 1).padStart(2, "0")} · ATTEMPT {round?.attempt}</span><h2>{DEBATE_STAGES[viewStage].title}</h2><p>{DEBATE_STAGES[viewStage].description}</p></div><span className="db-turn-counter">{viewedContributions.length} / {totalTurns(viewStage, active.participants.length)} turns</span></header><div className="db-conversation" aria-live="polite">{round?.status === "skipped" && <div className="db-skipped"><SkipForward size={16}/> This stage was skipped. The Judge will take the gap into account.</div>}{viewedContributions.length ? viewedContributions.map((entry) => <Contribution key={entry.id} contribution={entry} agents={[...active.participants, active.judge]} transcript={allContributions} onReference={followReference}/>) : <div className="db-round-empty"><MessageCircle size={28}/><h3>{round?.status === "upcoming" ? "This part of the conversation is ahead." : "Give the agents the floor."}</h3><p>{round?.status === "upcoming" ? "Complete or explicitly skip the current stage to move forward." : "Run the round to begin. Each agent’s turn is saved before the next agent responds."}</p></div>}{working && viewStage === active.currentRound && <div className="db-thinking"><LoaderCircle className="gx-spin" size={17}/><span>{active.execution === "preview" ? "Preparing a protocol-preview turn…" : "The next agent is reading the shared transcript…"}</span></div>}<div ref={endRef}/></div><footer><span><CheckCheck size={15}/>{savedTurns} saved turn{savedTurns === 1 ? "" : "s"} · {relative(active.updatedAt)}</span><span>{copied ? "Export downloaded" : "Your work stays when you leave."}</span></footer></section>
        <aside className="db-round-side"><div className="db-control-panel"><span className="db-section-label">YOU SET THE PACE</span><h3>{complete ? "The exchange is complete." : autoRun ? "The round is in motion." : "A moment to reflect."}</h3><p>{complete ? "Revisit any stage, read the judgment, or export the full debate for later." : "Pause when something deserves a closer look. Continue only when you’re ready."}</p>{autoRun ? <button className="db-btn db-btn-primary db-wide" onClick={() => void control("pause")} disabled={busy}><Pause size={15}/> Pause debate</button> : !complete && <button className="db-btn db-btn-primary db-wide" onClick={() => void control(active.status === "paused" || active.status === "error" ? "resume" : "continue")} disabled={busy}>{busy ? <LoaderCircle className="gx-spin" size={15}/> : <Play size={15}/>} {primaryLabel}</button>}{!complete && <button className="db-btn db-wide" disabled={busy || (current?.status === "completed")} onClick={() => void control("skip")}><SkipForward size={15}/> Skip current stage</button>}<button className="db-btn db-wide" disabled={busy || viewStage > active.currentRound} onClick={() => void control("repeat")}><RotateCcw size={15}/> Repeat {DEBATE_STAGES[viewStage].short}</button><small>Repeating archives this attempt and any later stages. Earlier rounds stay untouched.</small></div><div className="db-integrity-note"><ShieldCheck size={18}/><b>Traceable, not interchangeable.</b><p>Roles guide the debate. Each agent keeps its registered identity, instructions, capabilities, permitted tools and configured model.</p></div>{active.imports.length > 0 && <div className="db-attached-context"><span className="db-section-label">SHARED CONTEXT</span>{active.imports.map((source) => <span key={`${source.kind}:${source.id}`}><BookOpen size={13}/>{source.title}</span>)}</div>}</aside>
      </div>
      {archived.length > 0 && <details className="db-archives"><summary><History size={15}/> {archived.length} archived attempt{archived.length === 1 ? "" : "s"} for {DEBATE_STAGES[viewStage].title}<ChevronDown size={14}/></summary>{archived.map((attempt) => <div className="db-archive-attempt" key={`${attempt.id}-${attempt.attempt}`}><b>Attempt {attempt.attempt} · {attempt.status}</b><p>{attempt.reason}</p>{attempt.contributions.map((entry) => <Contribution key={entry.id} contribution={entry} agents={[...active.participants, active.judge]} transcript={[...allContributions, ...active.archive.flatMap((item) => item.contributions)]} onReference={followReference}/>)}</div>)}</details>}
    </div>}
  </section>;
}

function Identity({ agent }: { agent: RegisteredAgent }) {
  return <details className="db-identity" open><summary>{agent.name} · registered identity <ChevronDown size={13}/></summary><div className="db-identity-meta"><span>{agent.origin === "prebuilt" ? "gr0tr1x prebuilt" : "Personally created"}</span><span>Model: {agent.model.provider} / {agent.model.model || `${agent.model.tier} default`}</span><span>Tools: {agent.tools.join(", ") || "none"}</span></div><div className="db-capabilities">{agent.capabilities.map((item) => <span key={item}>{item}</span>)}</div><pre>{agent.system}</pre></details>;
}

function Contribution({ contribution: entry, agents, transcript, onReference }: { contribution: DebateContribution; agents: RegisteredAgent[]; transcript: DebateContribution[]; onReference: (id: string) => void }) {
  const agent = agents.find((candidate) => candidate.id === entry.agentId);
  const target = agents.find((candidate) => candidate.id === entry.targetAgentId);
  const judgment = entry.judgment;
  return <article className={`db-contribution ${entry.turn === "judgment" ? "db-judgment" : ""}`} id={`turn-${entry.id}`} tabIndex={-1} style={{ "--agent-color": agent?.accent ?? "#9f825f" } as React.CSSProperties}>
    <div className="db-agent-avatar">{entry.turn === "judgment" ? <Scale size={19}/> : entry.agentName.slice(0, 1)}</div>
    <div className="db-contribution-main"><header><div><b>{entry.agentName}</b><span>{entry.role}</span></div><small>{entry.turn === "question" ? "QUESTION" : entry.turn === "answer" ? "RESPONSE" : entry.turn === "judgment" ? "INDEPENDENT REVIEW" : "CONTRIBUTION"}</small></header>
      {target && <div className="db-addressed">{entry.turn === "question" ? "To" : "Answering"} <b>{target.name}</b></div>}
      <div className="db-contribution-text">{entry.text.split(/\n\n/).map((part, index) => <p key={index}>{part}</p>)}</div>
      {entry.respondsTo.length > 0 && <div className="db-reply-links"><span>Responding to</span>{entry.respondsTo.map((id) => { const source = transcript.find((item) => item.id === id); return <a key={id} href={`#turn-${id}`} onClick={(event) => { event.preventDefault(); onReference(id); }} title={source?.text ?? id}><ArrowLeft size={11}/>{source?.agentName ?? "Saved contribution"}</a>; })}</div>}
      {entry.tools.length > 0 && <details className="db-tool-results"><summary>{entry.tools.length} actual tool result(s)</summary>{entry.tools.map((tool, index) => <pre key={index}>{tool.tool}: {tool.input}{"\n"}{tool.result}</pre>)}</details>}
      <div className="db-contribution-provenance"><span>{entry.preview ? "Protocol preview · no model called" : `${entry.provider} · ${entry.model}`}</span><span>{new Date(entry.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span></div>
      {judgment && <div className="db-judgment-report"><div className="db-judgment-summary"><Scale size={18}/><p>{judgment.summary}</p></div>{judgment.evaluations.map((evaluation) => <div className="db-evaluation" key={evaluation.agentId}><h4>{agents.find((agent) => agent.id === evaluation.agentId)?.name ?? evaluation.agentId}</h4><div><section><span>STRONGEST POINTS</span><ul>{evaluation.strengths.map((item, index) => <li key={index}>{item}</li>)}</ul></section><section><span>WEAKNESSES</span><ul>{evaluation.weaknesses.map((item, index) => <li key={index}>{item}</li>)}</ul></section></div><p><b>Evidence quality:</b> {evaluation.evidence}</p></div>)}<div className="db-judgment-lists">{[{ title: "Common ground", items: judgment.agreements }, { title: "Still disputed", items: judgment.disagreements }, { title: "Evidence still needed", items: judgment.gaps }].map((section) => <section key={section.title}><h4>{section.title}</h4><ul>{section.items.map((item, index) => <li key={index}>{item}</li>)}</ul></section>)}</div><div className="db-verdict"><span>JUDGE’S CONCLUSION</span><p>{judgment.conclusion}</p></div></div>}
    </div>
  </article>;
}
