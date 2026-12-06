"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  BrainCircuit,
  Eye,
  FileSearch,
  FlaskConical,
  GitBranch,
  Hammer,
  LoaderCircle,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Save,
  Send,
  SlidersHorizontal,
  Sparkles,
  Swords,
} from "lucide-react";
import { ChatThread, type CitationEntry } from "@/components/Chat";
import ContextInspector from "@/components/ContextInspector";
import DebateWorkspace from "@/components/DebateWorkspace";
import DiscoveryWorkspace from "@/components/DiscoveryWorkspace";
import ModeSelector, { useModuleMode } from "@/components/ModeSelector";
import SourcePanel from "@/components/SourcePanel";
import StoryWorkspace from "@/components/StoryWorkspace";
import ThinkingCanvas from "@/components/ThinkingCanvas";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { LatticeLoader } from "@/components/reactbits";
import { setAgentActivity } from "@/lib/agent-events";
import { api } from "@/lib/client";
import { hasCustomWorkspaceInstructions } from "@/lib/workspace-instructions";
import type { ModuleId } from "@/lib/modes";
import type {
  AbsorbSessionRecord,
  ChatMessage,
  DiscoveryStep,
  FileNode,
  Finding,
  ForgeVersion,
  NotebookRecord,
  NotebookSourceRecord,
  Notes,
} from "@/lib/types";

type BrainSession = {
  id: string;
  mode: string;
  title: string;
  problem: string;
  status: string;
  currentStep: number;
  steps: DiscoveryStep[];
  messages: ChatMessage[];
  notes: Notes;
  findings: Finding[];
  review: string | null;
  updatedAt: string;
};

type ForgeProject = {
  id: string;
  name: string;
  goal: string;
  mode: "builder" | "learning";
  stack: string;
  files: FileNode[];
  history: ForgeVersion[];
  messages: ChatMessage[];
  updatedAt: string;
};

type ProjectLite = {
  id: string;
  name: string;
  mode: string;
  personality_instructions?: string;
};

type NotebookWorkspaceProps = {
  notebookId: string;
  initialOpenAddModal?: boolean;
  onNotebookChanged?: (notebook: NotebookRecord) => void;
  onOpenInstructions?: () => void;
  onExit: () => void;
};

export default function NotebookWorkspace({
  notebookId,
  initialOpenAddModal = false,
  onNotebookChanged,
  onOpenInstructions,
  onExit,
}: NotebookWorkspaceProps) {
  const [notebook, setNotebook] = useState<NotebookRecord | null>(null);
  const [sources, setSources] = useState<NotebookSourceRecord[]>([]);
  const [projects, setProjects] = useState<ProjectLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Layout state
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [leftWidth, setLeftWidth] = useState(290);
  const [rightWidth, setRightWidth] = useState(320);
  const [inspectSourceId, setInspectSourceId] = useState<string | null>(null);
  const [highlightedChunkId, setHighlightedChunkId] = useState<string | null>(null);
  const [openAddModal, setOpenAddModal] = useState(initialOpenAddModal);

  // Module & sub-views
  const [activeModule, setActiveModule] = useState<ModuleId>("absorb");
  const [subView, setSubView] = useState<"main" | "canvas" | "story" | "debate">("main");

  const [absorbMode, setAbsorbMode] = useModuleMode("absorb");
  const [brainMode, setBrainMode] = useModuleMode("brainstorm");
  const [forgeMode, setForgeMode] = useModuleMode("forge");

  // Module session states
  const [absorbSession, setAbsorbSession] = useState<AbsorbSessionRecord | null>(null);
  const [brainSession, setBrainSession] = useState<BrainSession | null>(null);
  const [forgeProject, setForgeProject] = useState<ForgeProject | null>(null);

  // Composers
  const [absorbTopic, setAbsorbTopic] = useState("");
  const [absorbInput, setAbsorbInput] = useState("");
  const [brainProblem, setBrainProblem] = useState("");
  const [brainInput, setBrainInput] = useState("");
  const [forgeName, setForgeName] = useState("");
  const [forgeGoal, setForgeGoal] = useState("");
  const [forgeStack, setForgeStack] = useState("TypeScript");
  const [forgeInput, setForgeInput] = useState("");
  const [activeFileIdx, setActiveFileIdx] = useState(0);
  const [fileEditorDraft, setFileEditorDraft] = useState("");
  const [showLivePreview, setShowLivePreview] = useState(false);

  const [busy, setBusy] = useState(false);
  const dragSplitRef = useRef<"left" | "right" | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError("");
    setAbsorbSession(null);
    setBrainSession(null);
    setForgeProject(null);
    setInspectSourceId(null);
    setHighlightedChunkId(null);
    setSubView("main");
    setActiveFileIdx(0);
    setFileEditorDraft("");
    try {
      const [nbRes, projRes] = await Promise.all([
        api<{ notebook: NotebookRecord; sources: NotebookSourceRecord[] }>("notebooks", {
          action: "get",
          id: notebookId,
        }),
        api<{ projects: ProjectLite[] }>("projects", { action: "list" }),
      ]);

      setNotebook(nbRes.notebook);
      onNotebookChanged?.(nbRes.notebook);
      setSources(nbRes.sources ?? []);
      setProjects(projRes.projects ?? []);
      const mod = (nbRes.notebook.activeModule === "brainstorm" || nbRes.notebook.activeModule === "forge"
        ? nbRes.notebook.activeModule
        : "absorb") as ModuleId;
      setActiveModule(mod);
      if (nbRes.sources?.length) {
        setInspectSourceId(nbRes.sources[0].id);
      }

      const ids = nbRes.notebook.activeSessionIds ?? {};
      const [aSess, bSess, fSess] = await Promise.all([
        ids.absorb ? api<AbsorbSessionRecord>("absorb", { id: ids.absorb }).catch(() => null) : Promise.resolve(null),
        ids.brainstorm ? api<BrainSession>("brainstorm", { id: ids.brainstorm }).catch(() => null) : Promise.resolve(null),
        ids.forge ? api<ForgeProject>("forge", { id: ids.forge }).catch(() => null) : Promise.resolve(null),
      ]);
      if (aSess) setAbsorbSession(aSess);
      if (bSess) setBrainSession(bSess);
      if (fSess) {
        setForgeProject(fSess);
        setFileEditorDraft(fSess.files[0]?.content ?? "");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load notebook.");
    } finally {
      setLoading(false);
    }
  }, [notebookId, onNotebookChanged]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  // Split drag resize handler
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragSplitRef.current) return;
      if (dragSplitRef.current === "left") {
        setLeftWidth(Math.min(420, Math.max(220, e.clientX - 24)));
      } else {
        setRightWidth(Math.min(440, Math.max(240, window.innerWidth - e.clientX - 24)));
      }
    };
    const onUp = () => {
      dragSplitRef.current = null;
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  const persistNotebookMeta = async (patch: Record<string, unknown>) => {
    if (!notebook) return;
    const res = await api<{ notebook: NotebookRecord }>("notebooks", {
      method: "PATCH",
      action: "update",
      id: notebook.id,
      body: patch,
    });
    if (res.notebook) {
      setNotebook(res.notebook);
      onNotebookChanged?.(res.notebook);
    }
  };

  const switchModule = (mod: ModuleId) => {
    setActiveModule(mod);
    setSubView("main");
    void persistNotebookMeta({ activeModule: mod });
  };

  const handleCitationClick = (cite: CitationEntry) => {
    setRightOpen(true);
    setInspectSourceId(cite.sourceId);
    setHighlightedChunkId(cite.chunkId);
  };

  const selectedReadyCount = useMemo(
    () => sources.filter((s) => s.selected && s.extractionStatus === "ready").length,
    [sources],
  );

  // Module start/send handlers
  const startAbsorb = async () => {
    const topic = absorbTopic.trim() || notebook?.title || "Study active sources";
    setBusy(true);
    setError("");
    setAgentActivity("tutor", "working", { label: "creating study session" });
    try {
      const sess = await api<AbsorbSessionRecord>("absorb", {
        method: "POST",
        action: "create",
        body: {
          topic,
          mode: absorbMode,
          notebookId,
          projectId: notebook?.activeProjectId ?? undefined,
        },
      });
      setAbsorbSession(sess);
      setAbsorbTopic("");
      await persistNotebookMeta({ activeSessionIds: { absorb: sess.id } });
      setAgentActivity("tutor", "success", { label: "ready", autoResetMs: 1600 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed starting Absorb.");
    } finally {
      setBusy(false);
    }
  };

  const sendAbsorb = async () => {
    if (!absorbSession || !absorbInput.trim()) return;
    setBusy(true);
    setAgentActivity("tutor", "thinking", { label: "evaluating with sources" });
    try {
      const updated = await api<AbsorbSessionRecord>("absorb", {
        method: "POST",
        action: "respond",
        id: absorbSession.id,
        body: {
          text: absorbInput.trim(),
          notebookId,
          projectId: notebook?.activeProjectId ?? undefined,
        },
      });
      setAbsorbSession(updated);
      setAbsorbInput("");
      setAgentActivity("tutor", "success", { label: "grounded reply", autoResetMs: 1600 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Absorb respond failed.");
    } finally {
      setBusy(false);
    }
  };

  const startBrainstorm = async () => {
    const problem = brainProblem.trim() || `Think through ${notebook?.title ?? "active sources"}`;
    setBusy(true);
    setError("");
    setAgentActivity("thinker", "working", { label: "framing question" });
    try {
      const sess = await api<BrainSession>("brainstorm", {
        method: "POST",
        action: "create",
        body: {
          mode: brainMode,
          problem,
          notebookId,
          projectId: notebook?.activeProjectId ?? undefined,
        },
      });
      setBrainSession(sess);
      setBrainProblem("");
      await persistNotebookMeta({ activeSessionIds: { brainstorm: sess.id } });
      setAgentActivity("thinker", "success", { label: "ready", autoResetMs: 1600 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed starting Brainstorm.");
    } finally {
      setBusy(false);
    }
  };

  const sendBrainstorm = async () => {
    if (!brainSession || !brainInput.trim()) return;
    setBusy(true);
    setAgentActivity("thinker", "thinking", { label: "synthesizing response" });
    try {
      const updated = await api<BrainSession>("brainstorm", {
        method: "POST",
        action: "respond",
        id: brainSession.id,
        body: {
          text: brainInput.trim(),
          notebookId,
          projectId: notebook?.activeProjectId ?? undefined,
        },
      });
      setBrainSession(updated);
      setBrainInput("");
      setAgentActivity("thinker", "success", { label: "updated", autoResetMs: 1600 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Brainstorm respond failed.");
    } finally {
      setBusy(false);
    }
  };

  const startForge = async () => {
    const name = forgeName.trim() || `${notebook?.title ?? "Notebook"} Build`;
    const goal = forgeGoal.trim() || "Build a working implementation grounded in selected notebook sources.";
    setBusy(true);
    setError("");
    setAgentActivity("engineer", "working", { label: "scaffolding project" });
    try {
      const proj = await api<ForgeProject>("forge", {
        method: "POST",
        action: "create",
        body: {
          name,
          goal,
          mode: forgeMode,
          stack: forgeStack,
          notebookId,
          projectId: notebook?.activeProjectId ?? undefined,
        },
      });
      setForgeProject(proj);
      setFileEditorDraft(proj.files[0]?.content ?? "");
      setForgeName("");
      setForgeGoal("");
      await persistNotebookMeta({ activeSessionIds: { forge: proj.id } });
      setAgentActivity("engineer", "success", { label: "scaffolded", autoResetMs: 1600 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed starting Forge.");
    } finally {
      setBusy(false);
    }
  };

  const sendForge = async () => {
    if (!forgeProject || !forgeInput.trim()) return;
    setBusy(true);
    setAgentActivity("engineer", "working", { label: "generating changes" });
    try {
      const updated = await api<ForgeProject>("forge", {
        method: "POST",
        action: "respond",
        id: forgeProject.id,
        body: {
          text: forgeInput.trim(),
          notebookId,
          projectId: notebook?.activeProjectId ?? undefined,
        },
      });
      setForgeProject(updated);
      if (updated.files[activeFileIdx]) setFileEditorDraft(updated.files[activeFileIdx].content);
      setForgeInput("");
      setAgentActivity("engineer", "success", { label: "updated", autoResetMs: 1600 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Forge respond failed.");
    } finally {
      setBusy(false);
    }
  };

  const saveForgeFile = async () => {
    if (!forgeProject) return;
    const currentFile = forgeProject.files[activeFileIdx];
    if (!currentFile) return;
    setBusy(true);
    try {
      const updated = await api<ForgeProject>("forge", {
        method: "POST",
        action: "save-file",
        id: forgeProject.id,
        body: {
          path: currentFile.path,
          language: currentFile.language,
          content: fileEditorDraft,
        },
      });
      setForgeProject(updated);
    } finally {
      setBusy(false);
    }
  };

  // Build sandboxed live HTML preview if HTML/JS/CSS files exist
  const previewHtml = useMemo(() => {
    if (!forgeProject?.files.length) return "";
    const htmlFile = forgeProject.files.find((f) => f.path.endsWith(".html"));
    const cssFiles = forgeProject.files.filter((f) => f.path.endsWith(".css")).map((f) => f.content).join("\n");
    const jsFiles = forgeProject.files.filter((f) => f.path.endsWith(".js")).map((f) => f.content).join("\n");
    if (!htmlFile && !cssFiles && !jsFiles) return "";
    const bodyContent = htmlFile ? htmlFile.content : `<div id="app"></div>`;
    return `<!doctype html><html><head><style>${cssFiles}</style></head><body>${bodyContent}<script>${jsFiles}</script></body></html>`;
  }, [forgeProject]);

  if (loading) {
    return (
      <div className="gx-panel">
        <LatticeLoader label="Loading workspace…" />
      </div>
    );
  }

  if (!notebook) {
    return (
      <div className="gx-panel">
        <p className="gx-status-err">{error || "Notebook not found."}</p>
        <button type="button" className="gx-btn gx-btn-secondary mt-3" onClick={onExit}>
          Back to Workspaces
        </button>
      </div>
    );
  }

  const inspectedSource = sources.find((s) => s.id === inspectSourceId) ?? null;
  const hasCustomInst = hasCustomWorkspaceInstructions(notebook.instructions);

  return (
    <div className="stack" style={{ gap: 12 }}>
      {/* Top Persistent Notebook Bar */}
      <div className="gx-panel gx-notebook-bar" style={{ padding: "10px 14px" }}>
        <div className="row wrap" style={{ gap: 8 }}>
          <button type="button" className="gx-btn gx-btn-ghost" onClick={onExit}>
            <ArrowLeft className="h-4 w-4" /> Workspaces
          </button>

          <input
            className="gx-input"
            style={{ width: 210, fontWeight: 600 }}
            value={notebook.title}
            onChange={(e) => setNotebook({ ...notebook, title: e.target.value })}
            onBlur={() => void persistNotebookMeta({ title: notebook.title })}
            aria-label="Workspace title"
          />

          <span className="gx-pill gx-pill-accent">{selectedReadyCount} active source(s)</span>

          {onOpenInstructions && (
            <button
              type="button"
              className="gx-btn gx-btn-secondary gx-btn-sm"
              onClick={onOpenInstructions}
              title="Configure Workspace Instructions & AI Guidance"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Instructions
              {hasCustomInst && <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-2)]" aria-hidden="true" />}
            </button>
          )}

          <span className="spacer" />

          {/* Exact 3 Primary Modules Switcher */}
          <div className="gx-module-pills" role="tablist" aria-label="Primary modules">
            <button
              type="button"
              role="tab"
              aria-selected={activeModule === "absorb"}
              className={`gx-btn ${activeModule === "absorb" ? "gx-btn-primary" : "gx-btn-ghost"}`}
              onClick={() => switchModule("absorb")}
            >
              <BookOpen className="h-4 w-4" /> Absorb
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeModule === "brainstorm"}
              className={`gx-btn ${activeModule === "brainstorm" ? "gx-btn-primary" : "gx-btn-ghost"}`}
              onClick={() => switchModule("brainstorm")}
            >
              <BrainCircuit className="h-4 w-4" /> Brainstorm
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeModule === "forge"}
              className={`gx-btn ${activeModule === "forge" ? "gx-btn-primary" : "gx-btn-ghost"}`}
              onClick={() => switchModule("forge")}
            >
              <Hammer className="h-4 w-4" /> Forge
            </button>
          </div>

          <button type="button" className="gx-icon-btn" onClick={() => setLeftOpen((v) => !v)} title="Toggle Sources Panel" aria-label="Toggle sources panel">
            {leftOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>
          <button type="button" className="gx-icon-btn" onClick={() => setRightOpen((v) => !v)} title="Toggle Context Inspector" aria-label="Toggle context inspector">
            {rightOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {error && <p className="gx-status-err">{error}</p>}

      {/* Collapsible & Resizable 3-Pane Workspace */}
      <div className="gx-3pane">
        {leftOpen && (
          <>
            <aside className="gx-panel gx-pane-left" style={{ width: leftWidth }}>
              <SourcePanel
                notebookId={notebookId}
                sources={sources}
                activeSourceId={inspectSourceId}
                onSelectInspect={(id) => {
                  setInspectSourceId(id);
                  setHighlightedChunkId(null);
                  setRightOpen(true);
                }}
                onSourcesChange={setSources}
                openAddModal={openAddModal}
                onCloseAddModal={() => setOpenAddModal(false)}
              />
            </aside>
            <div
              className="gx-split-handle"
              onMouseDown={() => {
                dragSplitRef.current = "left";
              }}
              title="Drag to resize sources pane"
            />
          </>
        )}

        {/* Center Active Module Workspace */}
        <main className="gx-pane-center stack" style={{ gap: 12 }}>
          {/* Sub-experience switch inside current module */}
          <div className="gx-panel" style={{ padding: "8px 12px" }}>
            <div className="row wrap" style={{ gap: 6 }}>
              <button type="button" className={`gx-btn ${subView === "main" ? "gx-btn-primary" : "gx-btn-ghost"}`} onClick={() => setSubView("main")}>
                {activeModule === "absorb" ? "Learn Dialogue" : activeModule === "brainstorm" ? "Dialogue" : "Build & Code"}
              </button>
              {activeModule === "brainstorm" && (
                <button type="button" className={`gx-btn ${subView === "canvas" ? "gx-btn-primary" : "gx-btn-ghost"}`} onClick={() => setSubView("canvas")}>
                  <GitBranch className="h-3.5 w-3.5" /> Thinking Canvas
                </button>
              )}
              <button type="button" className={`gx-btn ${subView === "story" ? "gx-btn-primary" : "gx-btn-ghost"}`} onClick={() => setSubView("story")}>
                <FileSearch className="h-3.5 w-3.5" /> Story Mode
              </button>
              <button type="button" className={`gx-btn ${subView === "debate" ? "gx-btn-primary" : "gx-btn-ghost"}`} onClick={() => setSubView("debate")}>
                <Swords className="h-3.5 w-3.5" /> Agent Debate
              </button>
              {activeModule === "absorb" && (
                <Link href={`/sim?notebookId=${encodeURIComponent(notebookId)}`} className="gx-btn gx-btn-ghost" style={{ marginLeft: "auto" }}>
                  <FlaskConical className="h-3.5 w-3.5" /> Simulation Studio
                </Link>
              )}
            </div>
          </div>

          {subView === "canvas" && activeModule === "brainstorm" && (
            <ThinkingCanvas
              notebookId={notebookId}
              title={notebook.title}
              selectedSources={sources}
              onOpenCitation={(srcId, chunkId) => {
                setRightOpen(true);
                setInspectSourceId(srcId);
                setHighlightedChunkId(chunkId ?? null);
              }}
            />
          )}

          {subView === "story" && (
            <StoryWorkspace
              module={activeModule}
              notebookId={notebookId}
              projectId={notebook.activeProjectId ?? undefined}
              selectedSources={sources}
            />
          )}

          {subView === "debate" && (
            <DebateWorkspace module={activeModule} notebookId={notebookId} initialTopic={notebook.title} />
          )}

          {subView === "main" && activeModule === "absorb" && (
            <div className="stack" style={{ gap: 12 }}>
              <ModeSelector module="absorb" value={absorbMode} onChange={setAbsorbMode} />
              <div className="gx-panel stack" style={{ gap: 10 }}>
                <div className="row wrap" style={{ gap: 8 }}>
                  <input
                    className="gx-input"
                    style={{ flex: 1 }}
                    placeholder="Topic or question to learn from selected sources…"
                    value={absorbTopic}
                    onChange={(e) => setAbsorbTopic(e.target.value)}
                  />
                  <button type="button" className="gx-btn gx-btn-primary" disabled={busy} onClick={startAbsorb}>
                    <Sparkles className="h-3.5 w-3.5" /> {absorbSession ? "New Absorb Session" : "Start Absorb"}
                  </button>
                </div>
                {absorbSession && absorbSession.mode === "intuitive" ? (
                  <DiscoveryWorkspace
                    session={absorbSession}
                    onSession={(next) => setAbsorbSession(next)}
                  />
                ) : absorbSession ? (
                  <>
                    <ChatThread
                      messages={absorbSession.messages}
                      thinking={busy}
                      agentLabel="Tutor"
                      onCiteClick={handleCitationClick}
                    />
                    <div className="row" style={{ gap: 8 }}>
                      <input
                        className="gx-input"
                        placeholder="Answer the tutor's check or ask a follow-up grounded in sources…"
                        value={absorbInput}
                        onChange={(e) => setAbsorbInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            void sendAbsorb();
                          }
                        }}
                      />
                      <button type="button" className="gx-btn gx-btn-primary" disabled={busy || !absorbInput.trim()} onClick={sendAbsorb}>
                        <Send className="h-3.5 w-3.5" /> Send
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="muted" style={{ fontSize: "0.84rem" }}>
                    {selectedReadyCount > 0
                      ? `${selectedReadyCount} selected source(s) ready. Click Start Absorb to teach with inline source citations.`
                      : "Start blank or select sources on the left, then launch your Guided or Learn Intuitively session."}
                  </p>
                )}
              </div>
            </div>
          )}

          {subView === "main" && activeModule === "brainstorm" && (
            <div className="stack" style={{ gap: 12 }}>
              <ModeSelector module="brainstorm" value={brainMode} onChange={setBrainMode} />
              <div className="gx-panel stack" style={{ gap: 10 }}>
                <div className="row wrap" style={{ gap: 8 }}>
                  <input
                    className="gx-input"
                    style={{ flex: 1 }}
                    placeholder="Frame a problem, thesis, or strategic question…"
                    value={brainProblem}
                    onChange={(e) => setBrainProblem(e.target.value)}
                  />
                  <button type="button" className="gx-btn gx-btn-primary" disabled={busy} onClick={startBrainstorm}>
                    <Sparkles className="h-3.5 w-3.5" /> {brainSession ? "New Session" : "Start Brainstorm"}
                  </button>
                </div>
                {brainSession ? (
                  <>
                    <ChatThread
                      messages={brainSession.messages}
                      thinking={busy}
                      agentLabel="Thinker"
                      onCiteClick={handleCitationClick}
                    />
                    <div className="row" style={{ gap: 8 }}>
                      <input
                        className="gx-input"
                        placeholder="Think out loud with your active sources…"
                        value={brainInput}
                        onChange={(e) => setBrainInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            void sendBrainstorm();
                          }
                        }}
                      />
                      <button type="button" className="gx-btn gx-btn-primary" disabled={busy || !brainInput.trim()} onClick={sendBrainstorm}>
                        <Send className="h-3.5 w-3.5" /> Send
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="muted" style={{ fontSize: "0.84rem" }}>
                    Switch cleanly between Dialogue and Thinking Canvas without losing your notebook sources.
                  </p>
                )}
              </div>
            </div>
          )}

          {subView === "main" && activeModule === "forge" && (
            <div className="stack" style={{ gap: 12 }}>
              <ModeSelector module="forge" value={forgeMode} onChange={setForgeMode} />
              <div className="gx-panel stack" style={{ gap: 10 }}>
                <div className="row wrap" style={{ gap: 8 }}>
                  <input className="gx-input" style={{ width: 170 }} placeholder="Project name" value={forgeName} onChange={(e) => setForgeName(e.target.value)} />
                  <input className="gx-input" style={{ flex: 1, minWidth: 180 }} placeholder="What should we build from these sources?" value={forgeGoal} onChange={(e) => setForgeGoal(e.target.value)} />
                  <div style={{ width: 138 }}>
                    <AnimatedSelect
                      value={forgeStack}
                      onValueChange={setForgeStack}
                      ariaLabel="Forge tech stack"
                      options={[
                        { value: "TypeScript", label: "TypeScript" },
                        { value: "HTML/JS", label: "HTML / JS" },
                        { value: "Python", label: "Python" },
                        { value: "React", label: "React" },
                      ]}
                    />
                  </div>
                  <button type="button" className="gx-btn gx-btn-primary" disabled={busy} onClick={startForge}>
                    <Hammer className="h-3.5 w-3.5" /> {forgeProject ? "New Build" : "Start Forge"}
                  </button>
                </div>

                {forgeProject && (
                  <>
                    {forgeProject.files.length > 0 && (
                      <div className="stack" style={{ gap: 8 }}>
                        <div className="row wrap" style={{ justifyContent: "space-between", gap: 6 }}>
                          <div className="row wrap" style={{ gap: 6 }}>
                            {forgeProject.files.map((f, idx) => (
                              <button
                                key={f.path}
                                type="button"
                                className={`gx-cite-chip ${idx === activeFileIdx ? "is-active" : ""}`}
                                onClick={() => {
                                  setActiveFileIdx(idx);
                                  setFileEditorDraft(f.content);
                                }}
                              >
                                {f.path}
                              </button>
                            ))}
                          </div>
                          <div className="row" style={{ gap: 6 }}>
                            <button type="button" className="gx-btn gx-btn-secondary" style={{ padding: "4px 10px", fontSize: "0.75rem" }} onClick={saveForgeFile}>
                              <Save className="h-3.5 w-3.5" /> Save File
                            </button>
                            {previewHtml && (
                              <button type="button" className="gx-btn gx-btn-secondary" style={{ padding: "4px 10px", fontSize: "0.75rem" }} onClick={() => setShowLivePreview((v) => !v)}>
                                <Eye className="h-3.5 w-3.5" /> {showLivePreview ? "Hide Preview" : "Live Preview"}
                              </button>
                            )}
                          </div>
                        </div>

                        <textarea
                          className="gx-textarea"
                          data-no-cursor-fx="true"
                          rows={8}
                          style={{ fontFamily: "var(--font-mono)", fontSize: "0.8rem" }}
                          value={fileEditorDraft}
                          onChange={(e) => setFileEditorDraft(e.target.value)}
                        />

                        {showLivePreview && previewHtml && (
                          <iframe
                            title="Forge Live Preview"
                            sandbox="allow-scripts"
                            srcDoc={previewHtml}
                            style={{ width: "100%", height: 240, borderRadius: 10, border: "1px solid var(--line)", background: "#fff" }}
                          />
                        )}
                      </div>
                    )}

                    <ChatThread
                      messages={forgeProject.messages}
                      thinking={busy}
                      agentLabel={forgeMode === "builder" ? "Engineer" : "Tutor"}
                      onCiteClick={handleCitationClick}
                    />

                    <div className="row" style={{ gap: 8 }}>
                      <input
                        className="gx-input"
                        placeholder="Request code changes, refactors, or ask questions…"
                        value={forgeInput}
                        onChange={(e) => setForgeInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            void sendForge();
                          }
                        }}
                      />
                      <button type="button" className="gx-btn gx-btn-primary" disabled={busy || !forgeInput.trim()} onClick={sendForge}>
                        <Send className="h-3.5 w-3.5" /> Send
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </main>

        {rightOpen && (
          <>
            <div
              className="gx-split-handle"
              onMouseDown={() => {
                dragSplitRef.current = "right";
              }}
              title="Drag to resize inspector pane"
            />
            <aside className="gx-panel gx-pane-right" style={{ width: rightWidth }}>
              <ContextInspector
                notebookId={notebookId}
                activeModule={activeModule}
                source={inspectedSource}
                highlightedChunkId={highlightedChunkId}
                projects={projects}
                activeProjectId={notebook.activeProjectId}
                onChangeProject={(pid) => void persistNotebookMeta({ activeProjectId: pid })}
                onSourceUpdated={(updated) => setSources((prev) => prev.map((s) => (s.id === updated.id ? updated : s)))}
              />
            </aside>
          </>
        )}
      </div>
    </div>
  );
}
