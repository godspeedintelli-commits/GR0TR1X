"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Compass,
  Database,
  FileSearch,
  Flag,
  History,
  MessageSquare,
  Play,
  Plus,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Users,
} from "lucide-react";
import { api } from "@/lib/client";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { STORY_GENRES } from "@/lib/workspace-constants";
import { setAgentActivity } from "@/lib/agent-events";
import type { NotebookSourceRecord, StoryGenre, StoryRecord } from "@/lib/types";

type StoryWorkspaceProps = {
  module: "absorb" | "brainstorm" | "forge";
  notebookId?: string;
  projectId?: string;
  selectedSources?: NotebookSourceRecord[];
};

type QueryResult = {
  columns: string[];
  rows: Record<string, string | number | boolean>[];
  totalMatched: number;
  newlyDiscoveredClueIds: string[];
  error?: string;
};

export default function StoryWorkspace({
  module,
  notebookId,
  projectId,
  selectedSources = [],
}: StoryWorkspaceProps) {
  const [stories, setStories] = useState<StoryRecord[]>([]);
  const [active, setActive] = useState<StoryRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Creation state
  const [genre, setGenre] = useState<StoryGenre>("mystery");
  const [difficulty, setDifficulty] = useState<"accessible" | "standard" | "rigorous">("standard");
  const [customPrompt, setCustomPrompt] = useState("");

  // Play & board state
  const [boardTab, setBoardTab] = useState<"sql" | "evidence" | "suspects" | "solve">("sql");
  const [turnInput, setTurnInput] = useState("");
  const [sqlInput, setSqlInput] = useState("SHOW TABLES");
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null);
  const [hypInput, setHypInput] = useState("");
  const [hypConfidence, setHypConfidence] = useState<"low" | "medium" | "high">("medium");
  const [boardNotes, setBoardNotes] = useState("");
  const [solveGuess, setSolveGuess] = useState("");
  const [solveWhy, setSolveWhy] = useState("");
  const [citedClues, setCitedClues] = useState<string[]>([]);

  const agentId = module === "absorb" ? "tutor" : module === "forge" ? "engineer" : "thinker";
  const readyCount = selectedSources.filter((s) => s.selected && s.extractionStatus === "ready").length;

  const loadStories = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ stories: StoryRecord[] }>("story", {
        action: "list",
        query: {
          module,
          ...(notebookId ? { notebookId } : {}),
        },
      });
      setStories(res.stories ?? []);
      setActive((prev) => {
        if (prev && res.stories.some((s) => s.id === prev.id)) return res.stories.find((s) => s.id === prev.id) ?? prev;
        return res.stories?.[0] ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Story Mode scenarios.");
    } finally {
      setLoading(false);
    }
  }, [module, notebookId]);

  useEffect(() => {
    void loadStories();
  }, [loadStories]);

  useEffect(() => {
    if (active) {
      setBoardNotes(active.state.boardNotes ?? "");
    }
  }, [active]);

  const startStory = async () => {
    setBusy(true);
    setError("");
    setAgentActivity(agentId, "thinking", { label: "building interactive world" });
    try {
      const res = await api<{ story: StoryRecord }>("story", {
        method: "POST",
        action: "create",
        body: {
          module,
          genre,
          difficulty,
          customPrompt: customPrompt.trim(),
          notebookId,
          projectId,
        },
      });
      setStories((prev) => [res.story, ...prev]);
      setActive(res.story);
      setCustomPrompt("");
      setQueryResult(null);
      setAgentActivity(agentId, "success", { label: "story ready", autoResetMs: 1800 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start story.");
      setAgentActivity(agentId, "error", { label: "story error", autoResetMs: 2200 });
    } finally {
      setBusy(false);
    }
  };

  const sendTurn = async (text: string, actionType: "message" | "choice" | "inspect" | "interview" = "message", targetId?: string) => {
    if (!active || !text.trim()) return;
    setBusy(true);
    setError("");
    setAgentActivity(agentId, "communicating", { label: "advancing scene" });
    try {
      const res = await api<{ story: StoryRecord }>("story", {
        method: "POST",
        action: "turn",
        id: active.id,
        body: { text: text.trim(), actionType, targetId },
      });
      setActive(res.story);
      setStories((prev) => prev.map((s) => (s.id === res.story.id ? res.story : s)));
      setTurnInput("");
      setAgentActivity(agentId, "success", { label: "scene updated", autoResetMs: 1400 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process turn.");
      setAgentActivity(agentId, "error", { label: "turn failed", autoResetMs: 2000 });
    } finally {
      setBusy(false);
    }
  };

  const runSqlQuery = async (sqlOverride?: string) => {
    if (!active) return;
    const sql = (sqlOverride ?? sqlInput).trim();
    if (!sql) return;
    if (sqlOverride) setSqlInput(sqlOverride);
    setBusy(true);
    setError("");
    try {
      const res = await api<{ story: StoryRecord; queryResult: QueryResult }>("story", {
        method: "POST",
        action: "query",
        id: active.id,
        body: { sql },
      });
      setActive(res.story);
      setQueryResult(res.queryResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Query failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleCheckpoint = async (mode: "save" | "restore", checkpointId?: string) => {
    if (!active) return;
    setBusy(true);
    try {
      const res = await api<{ story: StoryRecord }>("story", {
        method: "POST",
        action: "checkpoint",
        id: active.id,
        body: { mode, checkpointId },
      });
      setActive(res.story);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkpoint action failed.");
    } finally {
      setBusy(false);
    }
  };

  const replayStory = async () => {
    if (!active) return;
    setBusy(true);
    try {
      const res = await api<{ story: StoryRecord }>("story", {
        method: "POST",
        action: "replay",
        id: active.id,
      });
      setActive(res.story);
      setQueryResult(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Replay failed.");
    } finally {
      setBusy(false);
    }
  };

  const addHypothesis = async () => {
    if (!active || !hypInput.trim()) return;
    const res = await api<{ story: StoryRecord }>("story", {
      method: "POST",
      action: "hypothesis",
      id: active.id,
      body: { subAction: "add", text: hypInput.trim(), confidence: hypConfidence, supportingClueIds: citedClues },
    });
    setActive(res.story);
    setHypInput("");
  };

  const saveBoardNotes = async () => {
    if (!active) return;
    const res = await api<{ story: StoryRecord }>("story", {
      method: "POST",
      action: "board",
      id: active.id,
      body: { boardNotes },
    });
    setActive(res.story);
  };

  const submitSolve = async () => {
    if (!active || !solveGuess.trim()) return;
    setBusy(true);
    setError("");
    setAgentActivity(agentId, "thinking", { label: "verifying canonical truth" });
    try {
      const res = await api<{ story: StoryRecord; verdict: { solved: boolean; score: number; feedback: string } }>("story", {
        method: "POST",
        action: "solve",
        id: active.id,
        body: {
          accusedOrRootCause: solveGuess.trim(),
          explanation: solveWhy.trim(),
          citedClueIds: citedClues,
        },
      });
      setActive(res.story);
      setStories((prev) => prev.map((s) => (s.id === res.story.id ? res.story : s)));
      setAgentActivity(agentId, res.verdict.solved ? "success" : "idle", {
        label: res.verdict.solved ? "case solved!" : "keep investigating",
        autoResetMs: 2400,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Solve verification failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 12 }}>
      {/* Story Launcher + Saved List */}
      <div className="gx-panel" style={{ padding: "14px 16px" }}>
        <div className="row wrap" style={{ justifyContent: "space-between", marginBottom: 10 }}>
          <div className="row">
            <FileSearch className="h-4 w-4 text-[var(--accent)]" />
            <strong style={{ fontSize: "0.95rem" }}>
              Story Mode ({module.charAt(0).toUpperCase() + module.slice(1)})
            </strong>
            <span className="gx-pill">SQL Investigation + Branching Narrative</span>
            {readyCount > 0 && <span className="gx-pill gx-pill-accent">{readyCount} source(s) grounded</span>}
          </div>
          {stories.length > 0 && (
            <div style={{ width: 260 }}>
              <AnimatedSelect
                value={active?.id ?? ""}
                onValueChange={(nextId) => {
                  const picked = stories.find((s) => s.id === nextId) ?? null;
                  setActive(picked);
                  setQueryResult(null);
                }}
                ariaLabel="Select story session"
                options={stories.map((s) => ({ value: s.id, label: `${s.title} (${s.status})` }))}
              />
            </div>
          )}
        </div>

        <div className="row wrap" style={{ gap: 8 }}>
          <div style={{ width: 196 }}>
            <AnimatedSelect
              value={genre}
              onValueChange={(val) => setGenre(val as StoryGenre)}
              ariaLabel="Story genre"
              options={STORY_GENRES.map((g) => ({ value: g.id, label: g.label }))}
            />
          </div>
          <div style={{ width: 145 }}>
            <AnimatedSelect
              value={difficulty}
              onValueChange={(val) => setDifficulty(val as "accessible" | "standard" | "rigorous")}
              ariaLabel="Story difficulty"
              options={[
                { value: "accessible", label: "Accessible" },
                { value: "standard", label: "Standard" },
                { value: "rigorous", label: "Rigorous" },
              ]}
            />
          </div>
          <input
            className="gx-input"
            style={{ flex: 1, minWidth: 220 }}
            placeholder="Optional custom premise or domain focus (leave blank for ready mystery)..."
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
          />
          <button type="button" className="gx-btn gx-btn-primary" disabled={busy} onClick={startStory}>
            <Play className="h-3.5 w-3.5" /> {busy ? "Preparing…" : "New Story"}
          </button>
        </div>

        {error && <p className="gx-status-err" style={{ marginTop: 8 }}>{error}</p>}
      </div>

      {loading && !active ? (
        <div className="gx-panel">
          <p className="muted">Loading story sessions…</p>
        </div>
      ) : active ? (
        <div className="gx-story-grid">
          {/* Left: Narrative, Chapters & Branching Actions */}
          <div className="gx-panel stack" style={{ gap: 12 }}>
            <div className="row wrap" style={{ justifyContent: "space-between" }}>
              <div>
                <h3 className="gx-panel-title">{active.title}</h3>
                <p className="muted" style={{ fontSize: "0.8rem", marginTop: 2 }}>
                  {active.objective}
                </p>
              </div>
              <div className="row wrap" style={{ gap: 6 }}>
                <span className={`gx-pill ${active.status === "completed" ? "gx-pill-accent" : ""}`}>
                  Turn {active.state.turn} · {active.status}
                </span>
                <button type="button" className="gx-btn gx-btn-secondary" style={{ padding: "5px 9px", fontSize: "0.75rem" }} onClick={() => void handleCheckpoint("save")}>
                  <Save className="h-3.5 w-3.5" /> Checkpoint
                </button>
                {active.state.checkpoints.length > 0 && (
                  <button
                    type="button"
                    className="gx-btn gx-btn-ghost"
                    style={{ padding: "5px 9px", fontSize: "0.75rem" }}
                    onClick={() => void handleCheckpoint("restore")}
                  >
                    <History className="h-3.5 w-3.5" /> Rewind
                  </button>
                )}
                <button type="button" className="gx-btn gx-btn-ghost" style={{ padding: "5px 9px", fontSize: "0.75rem" }} onClick={replayStory}>
                  <RotateCcw className="h-3.5 w-3.5" /> Replay
                </button>
              </div>
            </div>

            {/* Chapter Progress */}
            <div className="row wrap" style={{ gap: 6 }}>
              {active.chapters.map((ch) => (
                <span
                  key={ch.index}
                  className={`gx-pill ${ch.index === active.currentChapter ? "gx-pill-accent" : ""}`}
                  style={{ opacity: ch.unlocked ? 1 : 0.45 }}
                >
                  Ch {ch.index + 1}: {ch.title}
                </span>
              ))}
            </div>

            {active.canonicalReveal && (
              <div className="gx-card" style={{ borderColor: "var(--ok)", padding: "12px 14px" }}>
                <div className="row" style={{ gap: 6, marginBottom: 4 }}>
                  <CheckCircle2 className="h-4 w-4 text-[var(--ok)]" />
                  <strong style={{ color: "var(--ok)" }}>Verified Truth Revealed: {active.canonicalReveal.culpritOrRootCause}</strong>
                </div>
                <p style={{ fontSize: "0.84rem" }}>{active.canonicalReveal.mechanism}</p>
                <p className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>{active.canonicalReveal.summary}</p>
              </div>
            )}

            {/* Narrative Log */}
            <div className="stack" style={{ maxHeight: 360, overflowY: "auto", paddingRight: 4, gap: 8 }}>
              {active.messages.map((m) => (
                <div
                  key={m.id}
                  className="gx-card"
                  style={{
                    padding: "10px 12px",
                    borderColor: m.role === "user" ? "var(--line-strong)" : "var(--line)",
                    background: m.role === "user" ? "var(--surface-3)" : "var(--surface-2)",
                  }}
                >
                  <div className="muted" style={{ fontSize: "0.7rem", marginBottom: 4 }}>
                    {m.role === "user" ? "Investigator" : "Case Narrator"}
                  </div>
                  <div style={{ fontSize: "0.86rem", whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{m.text}</div>
                </div>
              ))}
            </div>

            {/* Branching Choices */}
            {active.state.currentChoices.length > 0 && (
              <div className="row wrap" style={{ gap: 6 }}>
                {active.state.currentChoices.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    disabled={busy}
                    className="gx-btn gx-btn-secondary"
                    style={{ fontSize: "0.78rem", padding: "6px 10px" }}
                    onClick={() => void sendTurn(ch.label, "choice", ch.id)}
                    title={ch.impact}
                  >
                    <Compass className="h-3.5 w-3.5" /> {ch.label}
                  </button>
                ))}
              </div>
            )}

            {/* Player Turn Input */}
            <div className="row" style={{ gap: 8 }}>
              <input
                className="gx-input"
                placeholder="Ask a witness, test an inference, or inspect details..."
                value={turnInput}
                onChange={(e) => setTurnInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendTurn(turnInput, "message");
                  }
                }}
              />
              <button type="button" className="gx-btn gx-btn-primary" disabled={busy || !turnInput.trim()} onClick={() => void sendTurn(turnInput, "message")}>
                <Send className="h-3.5 w-3.5" /> Send
              </button>
            </div>
          </div>

          {/* Right: SQL Console, Evidence Board, Suspects, Solve */}
          <div className="gx-panel stack" style={{ gap: 10 }}>
            <div className="row wrap" style={{ gap: 6 }}>
              <button type="button" className={`gx-btn ${boardTab === "sql" ? "gx-btn-primary" : "gx-btn-ghost"}`} onClick={() => setBoardTab("sql")}>
                <Database className="h-3.5 w-3.5" /> Query SQL
              </button>
              <button type="button" className={`gx-btn ${boardTab === "evidence" ? "gx-btn-primary" : "gx-btn-ghost"}`} onClick={() => setBoardTab("evidence")}>
                <BookOpen className="h-3.5 w-3.5" /> Clues ({active.world.clues.length})
              </button>
              <button type="button" className={`gx-btn ${boardTab === "suspects" ? "gx-btn-primary" : "gx-btn-ghost"}`} onClick={() => setBoardTab("suspects")}>
                <Users className="h-3.5 w-3.5" /> Suspects ({active.world.characters.length})
              </button>
              <button type="button" className={`gx-btn ${boardTab === "solve" ? "gx-btn-primary" : "gx-btn-ghost"}`} onClick={() => setBoardTab("solve")}>
                <ShieldCheck className="h-3.5 w-3.5" /> Solve
              </button>
            </div>

            {boardTab === "sql" && (
              <div className="stack" style={{ gap: 8 }}>
                <div className="row wrap" style={{ gap: 5 }}>
                  <button type="button" className="gx-cite-chip" onClick={() => void runSqlQuery("SHOW TABLES")}>
                    SHOW TABLES
                  </button>
                  {active.world.queryTables.map((t) => (
                    <button key={t.table} type="button" className="gx-cite-chip" onClick={() => void runSqlQuery(`SELECT * FROM ${t.table}`)}>
                      SELECT * FROM {t.table}
                    </button>
                  ))}
                </div>
                <textarea
                  className="gx-textarea"
                  rows={2}
                  style={{ fontFamily: "var(--font-mono)", fontSize: "0.8rem" }}
                  value={sqlInput}
                  onChange={(e) => setSqlInput(e.target.value)}
                  aria-label="Read-only SQL query input"
                />
                <div className="row">
                  <button type="button" className="gx-btn gx-btn-primary" disabled={busy} onClick={() => void runSqlQuery()}>
                    <Database className="h-3.5 w-3.5" /> Run Query
                  </button>
                  <span className="muted" style={{ fontSize: "0.75rem" }}>
                    Read-only SQL investigation console
                  </span>
                </div>

                {queryResult?.error && <p className="gx-status-err">{queryResult.error}</p>}
                {queryResult && !queryResult.error && (
                  <div className="stack" style={{ gap: 6 }}>
                    {queryResult.newlyDiscoveredClueIds.length > 0 && (
                      <div className="gx-status-ok" style={{ fontSize: "0.8rem" }}>
                        Unlocked {queryResult.newlyDiscoveredClueIds.length} new evidence item(s)!
                      </div>
                    )}
                    <div style={{ overflowX: "auto", maxHeight: 240, border: "1px solid var(--line)", borderRadius: 8 }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.76rem" }}>
                        <thead>
                          <tr style={{ background: "var(--surface-3)" }}>
                            {queryResult.columns.map((c) => (
                              <th key={c} style={{ textAlign: "left", padding: "6px 8px", borderBottom: "1px solid var(--line)" }}>
                                {c}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {queryResult.rows.map((row, idx) => (
                            <tr key={idx}>
                              {queryResult.columns.map((c) => (
                                <td key={c} style={{ padding: "6px 8px", borderBottom: "1px solid var(--line)" }}>
                                  {String(row[c] ?? "")}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {boardTab === "evidence" && (
              <div className="stack" style={{ gap: 8, maxHeight: 420, overflowY: "auto" }}>
                <div className="gx-label">Locations to Inspect</div>
                <div className="row wrap" style={{ gap: 6 }}>
                  {active.world.locations.map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      disabled={busy}
                      className={`gx-btn ${loc.inspected ? "gx-btn-ghost" : "gx-btn-secondary"}`}
                      style={{ fontSize: "0.75rem", padding: "5px 9px" }}
                      onClick={() => void sendTurn(`Inspect ${loc.name}`, "inspect", loc.id)}
                    >
                      {loc.inspected ? `✓ ${loc.name}` : `Inspect ${loc.name}`}
                    </button>
                  ))}
                </div>
                <div className="gx-label" style={{ marginTop: 6 }}>Discovered Clues</div>
                {active.world.clues.map((c) => (
                  <div key={c.id} className="gx-card" style={{ padding: "8px 10px" }}>
                    <div className="row" style={{ justifyContent: "space-between" }}>
                      <strong style={{ fontSize: "0.82rem" }}>{c.title}</strong>
                      <span className="gx-pill" style={{ fontSize: "0.68rem" }}>{c.kind}</span>
                    </div>
                    <p className="muted" style={{ fontSize: "0.76rem", marginTop: 4 }}>{c.detail || c.summary}</p>
                  </div>
                ))}
                {active.world.timeline.length > 0 && (
                  <>
                    <div className="gx-label" style={{ marginTop: 6 }}>Revealed Timeline</div>
                    {active.world.timeline.map((t) => (
                      <div key={t.id} className="muted" style={{ fontSize: "0.76rem" }}>
                        <strong>{t.time}</strong> — {t.event}
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}

            {boardTab === "suspects" && (
              <div className="stack" style={{ gap: 8, maxHeight: 420, overflowY: "auto" }}>
                {active.world.characters.map((ch) => (
                  <div key={ch.id} className="gx-card" style={{ padding: "10px 12px" }}>
                    <div className="row" style={{ justifyContent: "space-between" }}>
                      <div>
                        <strong style={{ fontSize: "0.86rem" }}>{ch.name}</strong>
                        <span className="muted" style={{ fontSize: "0.75rem", marginLeft: 6 }}>({ch.role})</span>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        className="gx-btn gx-btn-secondary"
                        style={{ padding: "4px 9px", fontSize: "0.74rem" }}
                        onClick={() => void sendTurn(`Interview ${ch.name}`, "interview", ch.id)}
                      >
                        <MessageSquare className="h-3 w-3" /> {ch.interviewed ? "Follow up" : "Interview"}
                      </button>
                    </div>
                    <p className="muted" style={{ fontSize: "0.76rem", marginTop: 4 }}>
                      Motive: {ch.motive}
                    </p>
                    {ch.lastStatement && (
                      <p style={{ fontSize: "0.78rem", marginTop: 6, color: "var(--text-soft)" }}>
                        “{ch.lastStatement}”
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {boardTab === "solve" && (
              <div className="stack" style={{ gap: 10, maxHeight: 450, overflowY: "auto" }}>
                <div className="gx-label">Hypotheses</div>
                <div className="row" style={{ gap: 6 }}>
                  <input
                    className="gx-input"
                    placeholder="Record a working hypothesis..."
                    value={hypInput}
                    onChange={(e) => setHypInput(e.target.value)}
                  />
                  <div style={{ width: 112 }}>
                    <AnimatedSelect
                      size="sm"
                      value={hypConfidence}
                      onValueChange={(val) => setHypConfidence(val as "low" | "medium" | "high")}
                      ariaLabel="Hypothesis confidence"
                      options={[
                        { value: "low", label: "Low" },
                        { value: "medium", label: "Medium" },
                        { value: "high", label: "High" },
                      ]}
                    />
                  </div>
                  <button type="button" className="gx-btn gx-btn-secondary" onClick={addHypothesis}>
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                {active.state.hypotheses.map((h) => (
                  <div key={h.id} className="gx-card" style={{ padding: "6px 10px", fontSize: "0.78rem" }}>
                    <span className="gx-pill" style={{ marginRight: 6 }}>{h.confidence}</span>
                    {h.text}
                  </div>
                ))}

                <div className="gx-label" style={{ marginTop: 4 }}>Board Notes</div>
                <div className="row" style={{ gap: 6 }}>
                  <textarea
                    className="gx-textarea"
                    rows={2}
                    value={boardNotes}
                    onChange={(e) => setBoardNotes(e.target.value)}
                    placeholder="Scratchpad for alibi contradictions or SQL findings..."
                  />
                  <button type="button" className="gx-btn gx-btn-ghost" onClick={saveBoardNotes}>
                    Save
                  </button>
                </div>

                <div className="gx-label" style={{ marginTop: 6 }}>Submit Final Solution</div>
                <input
                  className="gx-input"
                  placeholder="Culprit name or exact root cause..."
                  value={solveGuess}
                  onChange={(e) => setSolveGuess(e.target.value)}
                />
                <textarea
                  className="gx-textarea"
                  rows={2}
                  placeholder="Explain the mechanism and contradiction that proves it..."
                  value={solveWhy}
                  onChange={(e) => setSolveWhy(e.target.value)}
                />
                <div className="row wrap" style={{ gap: 6 }}>
                  {active.world.clues.map((c) => {
                    const checked = citedClues.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        className={`gx-cite-chip ${checked ? "is-active" : ""}`}
                        onClick={() => setCitedClues((prev) => (checked ? prev.filter((id) => id !== c.id) : [...prev, c.id]))}
                      >
                        {checked ? "✓ " : ""}{c.title.slice(0, 26)}
                      </button>
                    );
                  })}
                </div>
                <button type="button" className="gx-btn gx-btn-primary" disabled={busy || !solveGuess.trim()} onClick={submitSolve}>
                  <Flag className="h-3.5 w-3.5" /> Submit Final Answer
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="gx-panel">
          <p className="muted">Choose a genre above and click New Story to launch your first interactive investigation inside {module}.</p>
        </div>
      )}
    </div>
  );
}
