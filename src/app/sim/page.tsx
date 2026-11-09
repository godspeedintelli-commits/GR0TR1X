"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Cpu,
  FlaskConical,
  History,
  LoaderCircle,
  MessageSquare,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import Shell from "@/components/Shell";
import PremiumGate from "@/components/PremiumGate";
import ImportPicker from "@/components/ImportPicker";
import type { MemoryRef } from "@/lib/types";
import SimVisuals, { type SimVisualRun } from "@/components/SimVisuals";
import { Badge, Button, EmptyState, Field, Note, Panel } from "@/components/ui";
import { api, relative } from "@/lib/client";
import type { ParameterSensitivity } from "@/lib/gen-sim";
import type {
  GeneratedSimulationRecord,
  SimAgentTrace,
  SimLearningMessage,
  SimVerificationReport,
} from "@/lib/types";

type GenerateResponse = {
  status: "created" | "needs-relationships" | "unsupported" | "verification-failed" | "regenerated";
  simulation?: GeneratedSimulationRecord;
  run?: SimVisualRun;
  sensitivity?: ParameterSensitivity[];
  verification?: SimVerificationReport | null;
  collaboration?: SimAgentTrace | null;
  message?: string;
  provider?: string;
  fallback?: boolean;
};

function SimulationStudioBody() {
  const [request, setRequest] = useState("");
  const [importRefs, setImportRefs] = useState<MemoryRef[]>([]);
  const [attachRefs, setAttachRefs] = useState<MemoryRef[]>([]);
  const [library, setLibrary] = useState<GeneratedSimulationRecord[]>([]);
  const [active, setActive] = useState<GeneratedSimulationRecord | null>(null);
  const [run, setRun] = useState<SimVisualRun | null>(null);
  const [sensitivity, setSensitivity] = useState<ParameterSensitivity[]>([]);
  const [params, setParams] = useState<Record<string, number>>({});
  const [prediction, setPrediction] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [blocked, setBlocked] = useState("");
  const [blockedTrace, setBlockedTrace] = useState<SimAgentTrace | null>(null);
  const [editing, setEditing] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [showChecks, setShowChecks] = useState(false);
  const [showTrace, setShowTrace] = useState(true);
  const [equationDraft, setEquationDraft] = useState("");
  const [assumptionsDraft, setAssumptionsDraft] = useState("");
  const [question, setQuestion] = useState("");
  const [askMode, setAskMode] = useState<"question" | "modify">("question");
  const [asking, setAsking] = useState(false);

  const loadLibrary = useCallback(async (query = "") => {
    try {
      const data = await api<{ library: GeneratedSimulationRecord[] }>("sim", { query: query ? { q: query } : {} });
      setLibrary(data.library);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  const syncDrafts = useCallback((simulation: GeneratedSimulationRecord) => {
    setParams(Object.fromEntries(simulation.spec.parameters.map((param) => [param.key, param.default])));
    setEquationDraft(
      simulation.spec.series
        .map((series) =>
          simulation.spec.kind === "ode"
            ? `${series.key ?? series.label}' = ${series.expression}`
            : `${series.label}(${simulation.spec.axis.label}) = ${series.expression}`,
        )
        .join("\n"),
    );
    setAssumptionsDraft(simulation.spec.assumptions.join("\n"));
  }, []);

  const openSimulation = useCallback(
    async (simulation: GeneratedSimulationRecord) => {
      setActive(simulation);
      setEditing(false);
      setShowVersions(false);
      setBlocked("");
      setBlockedTrace(null);
      setNotice("");
      setPrediction("");
      syncDrafts(simulation);
      setBusy(true);
      try {
        // Reopening loads the saved artifact and computes deterministically — zero AI regeneration calls.
        const defaults = Object.fromEntries(simulation.spec.parameters.map((param) => [param.key, param.default]));
        const data = await api<{ simulation: GeneratedSimulationRecord; run: SimVisualRun; sensitivity: ParameterSensitivity[] }>("sim", {
          method: "POST",
          action: "run",
          id: simulation.id,
          body: { params: defaults },
        });
        setActive(data.simulation);
        setRun(data.run);
        setSensitivity(data.sensitivity ?? []);
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setBusy(false);
      }
    },
    [syncDrafts],
  );

  async function generate() {
    if (request.trim().length < 8) {
      setError("Describe what you want to simulate — the system, variables and behaviour to explore.");
      return;
    }
    setBusy(true);
    setError("");
    setBlocked("");
    setBlockedTrace(null);
    setNotice("");
    try {
      const data = await api<GenerateResponse>("sim", {
        method: "POST",
        action: "generate",
        body: { request: request.trim(), importRefs },
      });
      if (data.status !== "created" || !data.simulation) {
        setBlocked(data.message ?? "The simulation could not be verified for release.");
        setBlockedTrace(data.collaboration ?? null);
        return;
      }
      const traceCount = data.simulation.collaboration?.assignedAgents.length ?? 0;
      setNotice(
        `Coordinated ${traceCount} simulation agents, passed independent verification (${data.simulation.verification?.status ?? "verified"}), and saved to your library.`,
      );
      setRequest("");
      setImportRefs([]);
      await loadLibrary();
      setActive(data.simulation);
      syncDrafts(data.simulation);
      if (data.run) setRun(data.run);
      if (data.sensitivity) setSensitivity(data.sensitivity);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function updateMemory(body: Record<string, unknown>) {
    if (!active) return;
    setBusy(true);
    setError("");
    try {
      const data = await api<{ simulation: GeneratedSimulationRecord }>("sim", { method: "POST", action: "memory", id: active.id, body });
      setActive(data.simulation);
      setAttachRefs([]);
      await loadLibrary(search);
      setNotice("Shared memory updated. The agents will use it when explaining, modifying or regenerating this simulation.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function rerun(nextParams = params) {
    if (!active) return;
    setBusy(true);
    setError("");
    try {
      const data = await api<{ run: SimVisualRun; sensitivity: ParameterSensitivity[] }>("sim", {
        method: "POST",
        action: "run",
        id: active.id,
        body: { params: nextParams },
      });
      setRun(data.run);
      if (data.sensitivity) setSensitivity(data.sensitivity);
      setParams(nextParams);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function act(action: "regenerate" | "duplicate" | "delete" | "save-experiment", body: Record<string, unknown> = {}) {
    if (!active) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await api<GenerateResponse & { status: string }>("sim", { method: "POST", action, id: active.id, body });
      if (data.message && data.status !== "regenerated") {
        setBlocked(data.message);
        setBlockedTrace(data.collaboration ?? null);
      }
      if (action === "delete") {
        setActive(null);
        setRun(null);
        setSensitivity([]);
        await loadLibrary(search);
      } else if (data.simulation) {
        await loadLibrary(search);
        if (action === "regenerate") {
          setActive(data.simulation);
          syncDrafts(data.simulation);
          if (data.run) setRun(data.run);
          if (data.sensitivity) setSensitivity(data.sensitivity);
          setNotice(`Regenerated v${data.simulation.version} (previous version archived in history).`);
        } else {
          setActive(data.simulation);
        }
      }
      if (action === "save-experiment") setNotice("Experiment snapshot saved.");
      if (action === "duplicate") setNotice("Simulation duplicated into your library.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function rename(title: string) {
    if (!active || !title.trim()) return;
    try {
      const data = await api<{ simulation: GeneratedSimulationRecord }>("sim", {
        method: "PATCH",
        action: "update",
        id: active.id,
        body: { title: title.trim() },
      });
      setActive(data.simulation);
      await loadLibrary(search);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function saveModelEdit() {
    if (!active) return;
    const lines = equationDraft
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const series = lines.map((line, idx) => {
      const [left, right] = line.split("=");
      const cleanLabel = (left ?? "")
        .replace(/['’]|d[a-zA-Z0-9_]*\/d[a-zA-Z0-9_]*|\([^)]*\)/g, "")
        .trim() || active.spec.series[idx]?.label || `y${idx + 1}`;
      return {
        key: active.spec.series[idx]?.key ?? cleanLabel.toLowerCase(),
        label: cleanLabel,
        expression: (right ?? "").trim(),
      };
    });
    if (!series.length || series.some((entry) => !entry.expression)) {
      setError("Write one equation per line, for example: N' = r*N*(1 - N/K)");
      return;
    }
    const assumptions = assumptionsDraft
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    setBusy(true);
    setError("");
    try {
      const data = await api<{ simulation: GeneratedSimulationRecord; run: SimVisualRun; sensitivity: ParameterSensitivity[] }>("sim", {
        method: "PATCH",
        action: "update",
        id: active.id,
        body: {
          note: "Manual equation & assumption edit",
          spec: { ...active.spec, series, assumptions },
        },
      });
      setEditing(false);
      setActive(data.simulation);
      syncDrafts(data.simulation);
      setRun(data.run);
      setSensitivity(data.sensitivity ?? []);
      await loadLibrary(search);
      setNotice(`Saved v${data.simulation.version} after passing Verification Agent checks.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function restoreVersion(targetVersion: number) {
    if (!active) return;
    setBusy(true);
    setError("");
    try {
      const data = await api<{ simulation: GeneratedSimulationRecord; run: SimVisualRun; sensitivity: ParameterSensitivity[] }>("sim", {
        method: "POST",
        action: "restore-version",
        id: active.id,
        body: { targetVersion },
      });
      setActive(data.simulation);
      syncDrafts(data.simulation);
      setRun(data.run);
      setSensitivity(data.sensitivity ?? []);
      setShowVersions(false);
      await loadLibrary(search);
      setNotice(`Restored v${targetVersion} as v${data.simulation.version}.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submitLearningInteraction() {
    if (!active || question.trim().length < 3) return;
    setAsking(true);
    setError("");
    try {
      const data = await api<{
        status: string;
        simulation: GeneratedSimulationRecord;
        run?: SimVisualRun;
        sensitivity?: ParameterSensitivity[];
        reply?: SimLearningMessage;
        message?: string;
      }>("sim", {
        method: "POST",
        action: "ask",
        id: active.id,
        body: { question: question.trim(), intent: askMode, params },
      });
      setActive(data.simulation);
      if (data.status === "modified") {
        syncDrafts(data.simulation);
        if (data.run) setRun(data.run);
        if (data.sensitivity) setSensitivity(data.sensitivity);
        await loadLibrary(search);
        setNotice(`Agents updated model to v${data.simulation.version} and verified all constraints.`);
      } else if (data.run) {
        setRun(data.run);
      }
      setQuestion("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAsking(false);
    }
  }

  const verification = active?.verification;
  const collaboration = active?.collaboration;

  return (
    <Shell env="sim" title="Simulation Studio">
      <div className="gx-page">
        <header className="gx-hero gx-hero-compact">
          <div>
            <span className="gx-eyebrow">
              <FlaskConical size={14} /> AGENT-POWERED SIMULATION STUDIO
            </span>
            <h1>
              Describe it. <em>Specialists model &amp; verify it.</em>
            </h1>
            <p>
              The Simulation Director coordinates Domain Expert, Model Architect, Simulation Engineer, Visualization
              Designer and an independent Verification Agent. Numerical results are always computed deterministically —
              never invented by AI.
            </p>
          </div>
          <Link href="/agents" className="gx-btn gx-btn-ghost">
            <Cpu size={15} /> View in Agent Universe
          </Link>
        </header>

        {error && <div className="gx-error">{error}</div>}
        {notice && <Note tone="good">{notice}</Note>}

        <Panel
          title="Generate a simulation"
          subtitle="Simple equations get a fast, lean specialist team; complex systems engage the full 6-agent workflow"
        >
          <Field label="What do you want to simulate?">
            <textarea
              className="gx-textarea"
              value={request}
              onChange={(event) => setRequest(event.target.value)}
              placeholder="e.g. Simulate predator-prey dynamics dx/dt = a*x - b*x*y; dy/dt = d*x*y - g*y with x(0)=15, y(0)=6, a=1.1, b=0.1, d=0.05, g=0.4 and x >= 0, y >= 0"
              rows={3}
              maxLength={1200}
            />
          </Field>
          <ImportPicker
            value={importRefs}
            onChange={setImportRefs}
            onEquation={(equation) => setRequest((current) => (current.trim() ? `${current.trim()}; ${equation}` : equation).slice(0, 1200))}
            title="Build from your lessons & sessions"
            hint="Turn something you already learned, thought through or built into a simulation. The agents read it as your own earlier work and use your stated equations and assumptions."
          />
          <div className="gx-submit-row">
            <span>Every model must pass independent Verification Agent checks before release.</span>
            <Button variant="primary" onClick={() => void generate()} disabled={busy}>
              {busy ? <LoaderCircle size={15} className="gx-spin" /> : <Wand2 size={15} />} Coordinate agents &amp; build
            </Button>
          </div>

          {blocked && (
            <div className="gx-sim-blocked">
              <Note tone="warn">
                <AlertTriangle size={15} /> <span>{blocked}</span>
              </Note>
              {blockedTrace && <AgentTraceView trace={blockedTrace} />}
            </div>
          )}
        </Panel>

        <div className="gx-columns">
          <div className="gx-col-main">
            {active ? (
              <>
                <Panel
                  title={active.title}
                  subtitle={`${active.spec.domain} · v${active.version}`}
                  action={
                    <div className="gx-sim-actions">
                      {verification ? (
                        <button
                          type="button"
                          className="gx-ver-pill"
                          onClick={() => setShowChecks((v) => !v)}
                          title="Inspect independent verification checks"
                        >
                          {verification.scientificAccuracyVerified ? (
                            <Badge tone="good">
                              <ShieldCheck size={12} /> Verified (Domain + Math)
                            </Badge>
                          ) : verification.approved ? (
                            <Badge tone="warn">
                              <CheckCircle2 size={12} /> Mathematically Verified · Local
                            </Badge>
                          ) : (
                            <Badge tone="bad">
                              <ShieldAlert size={12} /> Unverified
                            </Badge>
                          )}
                        </button>
                      ) : null}
                      <Badge tone="accent">{active.spec.kind === "ode" ? "ODE (RK4)" : "Function"}</Badge>
                    </div>
                  }
                >
                  <p className="gx-muted">{active.spec.summary}</p>

                  {verification && (
                    <div className="gx-ver-banner">
                      <div className="gx-ver-summary">
                        <span>{verification.accuracyStatement}</span>
                        <button type="button" onClick={() => setShowChecks((v) => !v)}>
                          {showChecks ? "Hide checks" : `Inspect ${verification.checks.length} verification checks`}
                        </button>
                      </div>
                      {showChecks && (
                        <ul className="gx-ver-checks">
                          {verification.checks.map((chk) => (
                            <li key={chk.name} className={chk.passed ? "pass" : "fail"}>
                              <b>{chk.passed ? "✓" : "✕"} {chk.name}:</b> <span>{chk.detail}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  <div className="gx-sim-toolbar">
                    <Button
                      variant="ghost"
                      onClick={() =>
                        void act("save-experiment", {
                          label: prompt("Name this experiment snapshot", `Snapshot ${active.experiments.length + 1}`) ?? "",
                          params,
                        })
                      }
                      disabled={busy}
                    >
                      <Copy size={14} /> Save snapshot
                    </Button>
                    <Button variant="ghost" onClick={() => void rename(prompt("Rename simulation", active.title) ?? active.title)} disabled={busy}>
                      <Pencil size={14} /> Rename
                    </Button>
                    <Button variant="ghost" onClick={() => void act("duplicate")} disabled={busy}>
                      <Copy size={14} /> Duplicate
                    </Button>
                    <Button variant="ghost" onClick={() => void act("regenerate")} disabled={busy} title="Re-runs the multi-agent workflow and archives the current version">
                      <RefreshCw size={14} /> Regenerate
                    </Button>
                    <Button variant="ghost" onClick={() => setEditing((v) => !v)} disabled={busy}>
                      <Pencil size={14} /> Edit model &amp; assumptions
                    </Button>
                    <Button variant="ghost" onClick={() => setShowVersions((v) => !v)} disabled={busy}>
                      <History size={14} /> Versions ({(active.versions ?? []).length + 1})
                    </Button>
                    <Button variant="danger" onClick={() => void act("delete")} disabled={busy}>
                      <Trash2 size={14} /> Delete
                    </Button>
                  </div>

                  {showVersions && (
                    <div className="gx-sim-versions">
                      <h4>Version history</h4>
                      <ul>
                        <li className="current">
                          <div>
                            <b>v{active.version} · {active.title} (current)</b>
                            <small>Active verified artifact · updated {relative(active.updatedAt)}</small>
                          </div>
                          <Badge tone="good">active</Badge>
                        </li>
                        {[...(active.versions ?? [])].reverse().map((ver) => (
                          <li key={`${ver.version}-${ver.createdAt}`}>
                            <div>
                              <b>v{ver.version} · {ver.title}</b>
                              <small>{ver.note} · {relative(ver.createdAt)}</small>
                            </div>
                            <Button variant="ghost" onClick={() => void restoreVersion(ver.version)} disabled={busy}>
                              <RotateCcw size={13} /> Restore
                            </Button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {editing && (
                    <div className="gx-sim-editor">
                      <Field
                        label="Governing equations"
                        hint="One per line. ODE form: x' = a*x - b*x*y. Function form: y(x) = sin(x) * exp(-x/10). Verified before saving."
                      >
                        <textarea className="gx-textarea gx-textarea-sm" value={equationDraft} onChange={(e) => setEquationDraft(e.target.value)} rows={4} />
                      </Field>
                      <Field label="Explicit assumptions (one per line)">
                        <textarea className="gx-textarea gx-textarea-sm" value={assumptionsDraft} onChange={(e) => setAssumptionsDraft(e.target.value)} rows={3} />
                      </Field>
                      <div className="gx-submit-row">
                        <span>Verification Agent will stress-test your edits before creating v{active.version + 1}.</span>
                        <Button variant="primary" onClick={() => void saveModelEdit()} disabled={busy}>
                          Verify &amp; save new version
                        </Button>
                      </div>
                    </div>
                  )}

                  {active.viz?.presets && active.viz.presets.length > 0 && (
                    <div className="gx-sim-presets">
                      <span>Regime presets:</span>
                      {active.viz.presets.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          className="gx-preset-chip"
                          title={preset.description}
                          onClick={() => void rerun(preset.params)}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {run ? (
                    <SimVisuals run={run} viz={active.viz} sensitivity={sensitivity} />
                  ) : busy ? (
                    <div className="gx-boot">
                      <LoaderCircle size={16} className="gx-spin" /> Computing deterministic trajectory…
                    </div>
                  ) : null}

                  {active.spec.parameters.length > 0 && (
                    <div className="gx-sim-controls">
                      {active.spec.parameters.map((param) => (
                        <label className="gx-sim-param" key={param.key}>
                          <span>
                            {param.label}
                            {param.unit ? ` (${param.unit})` : ""}
                            <b>{params[param.key] ?? param.default}</b>
                          </span>
                          <input
                            type="range"
                            min={param.min}
                            max={param.max}
                            step={param.step}
                            value={params[param.key] ?? param.default}
                            onChange={(event) => {
                              const next = { ...params, [param.key]: Number(event.target.value) };
                              setParams(next);
                              void rerun(next);
                            }}
                          />
                        </label>
                      ))}
                    </div>
                  )}

                  <div className="gx-sim-predict">
                    <input
                      className="gx-input"
                      value={prediction}
                      onChange={(event) => setPrediction(event.target.value)}
                      placeholder="Make a prediction before changing conditions: what should happen, and why?"
                      maxLength={400}
                    />
                    <Button variant="ghost" onClick={() => void rerun()} disabled={busy}>
                      {busy ? <LoaderCircle size={14} className="gx-spin" /> : <Play size={14} />} Recompute
                    </Button>
                  </div>

                  {run && (
                    <>
                      {run.warnings.length > 0 && <Note tone="warn">{run.warnings.join(" ")}</Note>}
                      <div className="gx-sim-metrics">
                        {run.metrics.map((metric) => (
                          <div key={metric.label}>
                            <span>{metric.label}</span>
                            <b>{metric.value}</b>
                          </div>
                        ))}
                      </div>
                    </>
                  )}

                  <div className="gx-sim-explain">
                    <h4>Mathematical model &amp; mechanism</h4>
                    <p>{active.spec.explanation}</p>
                    <div className="gx-sim-models">
                      {active.spec.series.map((series) => (
                        <code key={series.key ?? series.label}>
                          {active.spec.kind === "ode"
                            ? `d(${series.label})/d${active.spec.axis.label} = `
                            : `${series.label}(${active.spec.axis.label}) = `}
                          {series.expression}
                        </code>
                      ))}
                    </div>
                    <div className="gx-sim-notes">
                      {active.spec.assumptions.length > 0 && (
                        <div>
                          <h5>Assumptions</h5>
                          <ul>
                            {active.spec.assumptions.map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {active.spec.limitations.length > 0 && (
                        <div>
                          <h5>Limitations</h5>
                          <ul>
                            {active.spec.limitations.map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                    <p className="gx-sim-provenance">
                      Original request: “{active.request}” · source: {active.modelSource} · saved {relative(active.updatedAt)}
                    </p>
                  </div>

                  {active.experiments.length > 0 && (
                    <div className="gx-sim-saved">
                      <h4>Experiment snapshots</h4>
                      <ul>
                        {active.experiments.map((experiment) => (
                          <li key={experiment.id}>
                            <div>
                              <b>{experiment.label}</b>
                              <small>
                                {Object.entries(experiment.params)
                                  .map(([key, value]) => `${key}=${value}`)
                                  .join(" · ")}
                              </small>
                            </div>
                            <Button variant="ghost" onClick={() => void rerun(experiment.params)}>
                              <Play size={13} /> Load
                            </Button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </Panel>

                <Panel
                  title="Shared memory"
                  subtitle="Sessions these agents can draw on when explaining, modifying or regenerating this simulation"
                >
                  {(active.imports ?? []).length ? (
                    <ul className="gx-sim-memory">
                      {(active.imports ?? []).map((entry) => (
                        <li key={`${entry.kind}:${entry.id}`}>
                          <div>
                            <b>{entry.title}</b>
                            <small>{entry.subtitle} · shared {relative(entry.importedAt)}</small>
                          </div>
                          <Button variant="ghost" onClick={() => void updateMemory({ remove: `${entry.kind}:${entry.id}` })} disabled={busy}>
                            Remove
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="gx-muted">Nothing imported. This simulation was built from your request alone.</p>
                  )}
                  <ImportPicker
                    value={attachRefs}
                    onChange={setAttachRefs}
                    excludeId={active.id}
                    title="Add sessions to this simulation"
                    hint="Attach a lesson, thinking session, project or note. It becomes part of this simulation's memory without changing the verified model."
                  />
                  {attachRefs.length > 0 && (
                    <Button variant="primary" onClick={() => void updateMemory({ importRefs: attachRefs })} disabled={busy}>
                      Attach {attachRefs.length} to this simulation
                    </Button>
                  )}
                </Panel>

                {/* Learning interaction with simulation specialists */}
                <Panel
                  title="Ask the Simulation Agents"
                  subtitle="Ask why outputs behave this way, test edge cases (@sim_verifier, @domain_expert, @model_architect), or modify assumptions"
                >
                  <div className="gx-sim-ask-modes">
                    <button
                      type="button"
                      className={`gx-viz-tab ${askMode === "question" ? "active" : ""}`}
                      onClick={() => setAskMode("question")}
                    >
                      <MessageSquare size={13} /> Explain &amp; explore behaviour
                    </button>
                    <button
                      type="button"
                      className={`gx-viz-tab ${askMode === "modify" ? "active" : ""}`}
                      onClick={() => setAskMode("modify")}
                    >
                      <Wand2 size={13} /> Modify assumptions / equations
                    </button>
                  </div>

                  {(active.chat ?? []).length > 0 && (
                    <div className="gx-sim-chat">
                      {(active.chat ?? []).map((msg) => (
                        <div key={msg.id} className={`gx-sim-msg gx-sim-msg-${msg.role}`}>
                          <div className="gx-sim-msg-head">
                            <b>{msg.role === "user" ? "You" : msg.agentName ?? "Simulation Specialist"}</b>
                            {msg.kind && <Badge tone={msg.kind === "modification" ? "accent" : "neutral"}>{msg.kind}</Badge>}
                            <small>{relative(msg.createdAt)}</small>
                          </div>
                          <p>{msg.text}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="gx-sim-ask-box">
                    <textarea
                      className="gx-textarea gx-textarea-sm"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder={
                        askMode === "question"
                          ? "e.g. Why does the peak change when I raise the rate parameter? Or @sim_verifier what are the edge-case limits?"
                          : "e.g. Modify model to include harvesting: dN/dt = r*N*(1 - N/K) - h*N with h = 0.2"
                      }
                      rows={2}
                      maxLength={1500}
                    />
                    <div className="gx-submit-row">
                      <span>
                        {askMode === "question"
                          ? "Agents explain using your live deterministic metrics — never invented numbers."
                          : "Modifications run through Model Architect, Engineer and Verification Agent before updating."}
                      </span>
                      <Button variant="primary" onClick={() => void submitLearningInteraction()} disabled={asking || question.trim().length < 3}>
                        {asking ? <LoaderCircle size={14} className="gx-spin" /> : <Send size={14} />}
                        {askMode === "question" ? "Ask specialist" : "Apply & verify"}
                      </Button>
                    </div>
                  </div>
                </Panel>

                {/* Multi-agent collaboration trace */}
                {collaboration && (
                  <Panel
                    title="Agent collaboration record"
                    subtitle={`${collaboration.complexity.toUpperCase()} complexity · ${collaboration.assignedAgents.length} specialists assigned · ${collaboration.revisionRounds} verification revision round(s)`}
                    action={
                      <Button variant="ghost" onClick={() => setShowTrace((v) => !v)}>
                        {showTrace ? "Collapse" : "Expand"}
                      </Button>
                    }
                  >
                    {showTrace && <AgentTraceView trace={collaboration} />}
                  </Panel>
                )}
              </>
            ) : (
              <Panel>
                <EmptyState
                  icon={<FlaskConical size={24} />}
                  title="No simulation open"
                  body="Describe any system above to engage the simulation agents, or reopen a verified artifact from your library without regenerating it."
                />
              </Panel>
            )}
          </div>

          <div className="gx-col-side">
            <Panel title="Saved simulation library" subtitle="Reopened locally without re-calling AI agents">
              <div className="gx-search">
                <Search size={15} />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void loadLibrary(search);
                  }}
                  placeholder="Search titles, requests, domains…"
                />
                <button onClick={() => void loadLibrary(search)}>Find</button>
              </div>
              {library.length ? (
                <ul className="gx-sim-library">
                  {library.map((entry) => (
                    <li key={entry.id}>
                      <button className={active?.id === entry.id ? "active" : ""} onClick={() => void openSimulation(entry)}>
                        <b>{entry.title}</b>
                        <small>
                          {entry.spec.domain} · v{entry.version} · {entry.verification?.scientificAccuracyVerified ? "verified" : "math-verified"} · {relative(entry.updatedAt)}
                        </small>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="gx-muted">Nothing generated yet.</p>
              )}
            </Panel>

            <Panel title="Simulation specialist team">
              <ol className="gx-bullets gx-numbered">
                <li><b>Simulation Director</b> — assesses complexity and assigns only the needed specialists.</li>
                <li><b>Domain Expert</b> — checks foundational laws, constraints and edge regimes.</li>
                <li><b>Model Architect</b> — formulates equations, state variables, bounds and assumptions.</li>
                <li><b>Simulation Engineer</b> — compiles into the safe expression grammar and runs RK4.</li>
                <li><b>Visualization Designer</b> — configures curves, phase space, system diagrams and presets.</li>
                <li><b>Verification Agent</b> — stress-tests extremes and constraints, sending flaws back before release.</li>
              </ol>
              <Note tone="info">
                <Sparkles size={14} /> Unverified simulations are never released as scientifically accurate.
              </Note>
            </Panel>
          </div>
        </div>
      </div>
    </Shell>
  );
}

function AgentTraceView({ trace }: { trace: SimAgentTrace }) {
  return (
    <div className="gx-sim-trace">
      {trace.skippedAgents.length > 0 && (
        <div className="gx-trace-skipped">
          <b>Dynamic triage — skipped for efficiency:</b>{" "}
          {trace.skippedAgents.map((s) => `${s.agent} (${s.reason})`).join(" · ")}
        </div>
      )}
      <ol className="gx-trace-steps">
        {trace.steps.map((step) => (
          <li key={`${step.step}-${step.agent}-${step.round}`} className={`gx-trace-step status-${step.status}`}>
            <div className="gx-trace-head">
              <span className="gx-trace-num">{String(step.step).padStart(2, "0")}</span>
              <b>{step.agentName}</b>
              <span className="gx-trace-role">{step.role}</span>
              <Badge
                tone={
                  step.status === "completed"
                    ? "good"
                    : step.status === "sent-back"
                      ? "warn"
                      : step.status === "rejected"
                        ? "bad"
                        : "neutral"
                }
              >
                {step.status}
              </Badge>
              {step.round > 1 && <Badge tone="accent">round {step.round}</Badge>}
            </div>
            <p>{step.summary}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function SimulationStudioPage() {
  return (
    <PremiumGate feature="simulationStudio">
      <SimulationStudioBody />
    </PremiumGate>
  );
}
