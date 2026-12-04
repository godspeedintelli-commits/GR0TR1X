"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Download,
  GitBranch,
  Layers,
  Link2,
  Maximize2,
  Plus,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { api } from "@/lib/client";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { CANVAS_CATEGORIES } from "@/lib/workspace-constants";
import { setAgentActivity } from "@/lib/agent-events";
import type {
  CanvasCluster,
  CanvasEdge,
  CanvasNode,
  CanvasNodeCategory,
  CanvasSourceRef,
  NotebookSourceRecord,
  ThinkingCanvasRecord,
} from "@/lib/types";

type ThinkingCanvasProps = {
  notebookId?: string;
  sessionId?: string;
  title?: string;
  selectedSources?: NotebookSourceRecord[];
  onOpenCitation?: (sourceId: string, chunkId?: string) => void;
};

const EDGE_LABELS = ["supports", "contradicts", "assumes", "raises", "explains", "tests", "leads to"];

export default function ThinkingCanvas({
  notebookId,
  sessionId,
  title = "Thinking Canvas",
  selectedSources = [],
  onOpenCitation,
}: ThinkingCanvasProps) {
  const [canvas, setCanvas] = useState<ThinkingCanvasRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [connectMode, setConnectMode] = useState(false);
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [edgeLabelDraft, setEdgeLabelDraft] = useState("supports");
  const [newCategory, setNewCategory] = useState<CanvasNodeCategory>("main_idea");

  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragNodeRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const readySelectedSources = useMemo(
    () => selectedSources.filter((s) => s.selected && s.extractionStatus === "ready"),
    [selectedSources],
  );

  const loadCanvas = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ canvas: ThinkingCanvasRecord }>("canvas", {
        action: "get",
        query: {
          ...(notebookId ? { notebookId } : {}),
          ...(sessionId ? { sessionId } : {}),
          title,
        },
      });
      if (res.canvas) {
        setCanvas(res.canvas);
        setPan({ x: res.canvas.viewport?.x ?? 0, y: res.canvas.viewport?.y ?? 0 });
        setZoom(res.canvas.viewport?.zoom ?? 1);
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not load Thinking Canvas.");
    } finally {
      setLoading(false);
    }
  }, [notebookId, sessionId, title]);

  useEffect(() => {
    void loadCanvas();
  }, [loadCanvas]);

  const persistCanvas = useCallback(async (next: ThinkingCanvasRecord, summary = "Updated canvas") => {
    setSaving(true);
    try {
      const res = await api<{ canvas: ThinkingCanvasRecord }>("canvas", {
        method: "POST",
        action: "save",
        id: next.id,
        body: {
          title: next.title,
          nodes: next.nodes,
          edges: next.edges,
          clusters: next.clusters,
          viewport: { x: pan.x, y: pan.y, zoom },
          summary,
        },
      });
      if (res.canvas) {
        setCanvas(res.canvas);
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }, [pan.x, pan.y, zoom]);

  const queueAutosave = useCallback(
    (next: ThinkingCanvasRecord, summary = "Autosaved canvas") => {
      setCanvas(next);
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        void persistCanvas(next, summary);
      }, 650);
    },
    [persistCanvas],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const addNode = (category: CanvasNodeCategory) => {
    if (!canvas) return;
    const catMeta = CANVAS_CATEGORIES.find((c) => c.id === category);
    const id = `node-${crypto.randomUUID().slice(0, 8)}`;
    const count = canvas.nodes.length;
    const x = Math.round((-pan.x + 120 + (count % 4) * 58) / zoom);
    const y = Math.round((-pan.y + 90 + (count % 5) * 48) / zoom);
    const created: CanvasNode = {
      id,
      category,
      title: `New ${catMeta?.label ?? "Node"}`,
      body: "",
      x: Math.max(24, x),
      y: Math.max(24, y),
      width: 244,
      sourceRefs: [],
      status: "accepted",
      author: "user",
      createdAt: new Date().toISOString(),
    };
    const next: ThinkingCanvasRecord = { ...canvas, nodes: [...canvas.nodes, created] };
    setSelectedNodeId(id);
    setSelectedEdgeId(null);
    queueAutosave(next, `Added ${catMeta?.label ?? category}`);
  };

  const addCluster = () => {
    if (!canvas) return;
    const cluster: CanvasCluster = {
      id: `cluster-${crypto.randomUUID().slice(0, 8)}`,
      label: `Cluster ${canvas.clusters.length + 1}`,
      color: "#2dd4bf",
      x: Math.max(20, Math.round((-pan.x + 80) / zoom)),
      y: Math.max(20, Math.round((-pan.y + 60) / zoom)),
      width: 520,
      height: 300,
    };
    const next = { ...canvas, clusters: [...canvas.clusters, cluster] };
    queueAutosave(next, "Added cluster group");
  };

  const updateSelectedNode = (patch: Partial<CanvasNode>) => {
    if (!canvas || !selectedNodeId) return;
    const next: ThinkingCanvasRecord = {
      ...canvas,
      nodes: canvas.nodes.map((n) => (n.id === selectedNodeId ? { ...n, ...patch } : n)),
    };
    queueAutosave(next, "Edited node");
  };

  const deleteSelectedNode = () => {
    if (!canvas || !selectedNodeId) return;
    const next: ThinkingCanvasRecord = {
      ...canvas,
      nodes: canvas.nodes.filter((n) => n.id !== selectedNodeId),
      edges: canvas.edges.filter((e) => e.fromId !== selectedNodeId && e.toId !== selectedNodeId),
    };
    setSelectedNodeId(null);
    queueAutosave(next, "Deleted node");
  };

  const attachSourceCitation = (src: NotebookSourceRecord) => {
    if (!canvas || !selectedNodeId) return;
    const node = canvas.nodes.find((n) => n.id === selectedNodeId);
    if (!node) return;
    const firstChunk = src.chunks[0];
    const ref: CanvasSourceRef = {
      sourceId: src.id,
      sourceName: src.displayName,
      chunkId: firstChunk?.id,
      location: firstChunk?.location ?? "Excerpt",
      excerpt: (firstChunk?.excerpt ?? src.content).slice(0, 240),
    };
    if (node.sourceRefs.some((r) => r.sourceId === src.id)) return;
    updateSelectedNode({ sourceRefs: [...node.sourceRefs, ref] });
  };

  const runAiCoThink = async () => {
    if (!canvas) return;
    setAiBusy(true);
    setStatusMsg("");
    setAgentActivity("thinker", "thinking", { label: "analyzing thinking canvas" });
    try {
      // Save any pending local edits before AI analyzes
      await persistCanvas(canvas, "Pre-analysis sync");
      const res = await api<{ canvas: ThinkingCanvasRecord; summary: string; proposedCount: number }>("canvas", {
        method: "POST",
        action: "ai-analyze",
        id: canvas.id,
        body: {
          notebookId,
          prompt: aiPrompt.trim() || undefined,
        },
      });
      if (res.canvas) setCanvas(res.canvas);
      setStatusMsg(res.summary || `Proposed ${res.proposedCount} items for your review.`);
      setAiPrompt("");
      setAgentActivity("thinker", "success", { label: "proposals ready", autoResetMs: 1800 });
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Co-think analysis failed.");
      setAgentActivity("thinker", "error", { label: "analysis error", autoResetMs: 2200 });
    } finally {
      setAiBusy(false);
    }
  };

  const resolveProposal = async (itemType: "node" | "edge", itemId: string, decision: "approve" | "dismiss") => {
    if (!canvas) return;
    try {
      const res = await api<{ canvas: ThinkingCanvasRecord }>("canvas", {
        method: "POST",
        action: "resolve-proposal",
        id: canvas.id,
        body: { itemType, itemId, decision },
      });
      if (res.canvas) setCanvas(res.canvas);
      setStatusMsg(decision === "approve" ? "Accepted AI proposal onto canvas." : "Dismissed AI proposal.");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to resolve proposal.");
    }
  };

  const exportMarkdown = () => {
    if (!canvas) return;
    const lines = [
      `# ${canvas.title} (v${canvas.version})`,
      "",
      "## Nodes",
      ...canvas.nodes.map((n) => {
        const refs = n.sourceRefs.map((r) => r.sourceName).join(", ");
        return `- **[${n.category}] ${n.title}** (${n.status})${refs ? ` — Sources: ${refs}` : ""}\n  ${n.body}`;
      }),
      "",
      "## Relationships",
      ...canvas.edges.map((e) => {
        const from = canvas.nodes.find((n) => n.id === e.fromId)?.title ?? e.fromId;
        const to = canvas.nodes.find((n) => n.id === e.toId)?.title ?? e.toId;
        return `- ${from} —[${e.label}]→ ${to}`;
      }),
    ].join("\n");
    const blob = new Blob([lines], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${canvas.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "thinking-canvas"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleStageMouseMove = (e: React.MouseEvent) => {
    if (dragNodeRef.current && canvas) {
      const { id, startX, startY, origX, origY } = dragNodeRef.current;
      const dx = (e.clientX - startX) / zoom;
      const dy = (e.clientY - startY) / zoom;
      const nextNodes = canvas.nodes.map((n) =>
        n.id === id ? { ...n, x: Math.max(16, Math.round(origX + dx)), y: Math.max(16, Math.round(origY + dy)) } : n,
      );
      setCanvas({ ...canvas, nodes: nextNodes });
    } else if (panDragRef.current) {
      const { startX, startY, origX, origY } = panDragRef.current;
      setPan({ x: Math.round(origX + (e.clientX - startX)), y: Math.round(origY + (e.clientY - startY)) });
    }
  };

  const handleStageMouseUp = () => {
    if (dragNodeRef.current && canvas) {
      dragNodeRef.current = null;
      void persistCanvas(canvas, "Moved node");
    }
    panDragRef.current = null;
  };

  const onNodeClick = (node: CanvasNode) => {
    if (connectMode) {
      if (!connectFromId) {
        setConnectFromId(node.id);
        setStatusMsg(`Connecting from "${node.title}". Click target node.`);
      } else if (connectFromId !== node.id && canvas) {
        const edge: CanvasEdge = {
          id: `edge-${crypto.randomUUID().slice(0, 8)}`,
          fromId: connectFromId,
          toId: node.id,
          label: edgeLabelDraft.trim() || "relates to",
          status: "accepted",
          author: "user",
        };
        const next: ThinkingCanvasRecord = { ...canvas, edges: [...canvas.edges, edge] };
        setConnectFromId(null);
        setConnectMode(false);
        setStatusMsg("");
        queueAutosave(next, `Connected "${edge.label}"`);
      }
      return;
    }
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
  };

  if (loading) {
    return (
      <div className="gx-panel">
        <p className="muted">Initializing Thinking Canvas…</p>
      </div>
    );
  }

  if (!canvas) {
    return (
      <div className="gx-panel">
        <p className="gx-status-err">{statusMsg || "Unable to load canvas."}</p>
      </div>
    );
  }

  const proposedNodes = canvas.nodes.filter((n) => n.status === "ai-proposed");
  const proposedEdges = canvas.edges.filter((e) => e.status === "ai-proposed");
  const selectedNode = canvas.nodes.find((n) => n.id === selectedNodeId) ?? null;
  const selectedEdge = canvas.edges.find((e) => e.id === selectedEdgeId) ?? null;

  return (
    <div className="stack" style={{ gap: 12 }}>
      {/* Toolbar */}
      <div className="gx-panel" style={{ padding: "12px 14px" }}>
        <div className="row wrap" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 6 }}>
            <GitBranch className="h-4 w-4 text-[var(--accent)]" />
            <input
              className="gx-input"
              style={{ width: 210, padding: "6px 10px" }}
              value={canvas.title}
              onChange={(e) => queueAutosave({ ...canvas, title: e.target.value }, "Renamed canvas")}
              aria-label="Canvas title"
            />
            <span className="gx-pill">v{canvas.version}</span>
            {saving && <span className="muted" style={{ fontSize: "0.75rem" }}>Saving…</span>}
          </div>

          <span className="spacer" />

          <div className="row wrap" style={{ gap: 6 }}>
            <div style={{ width: 164 }}>
              <AnimatedSelect
                size="sm"
                value={newCategory}
                onValueChange={(val) => setNewCategory(val as CanvasNodeCategory)}
                ariaLabel="Node category"
                options={CANVAS_CATEGORIES.map((c) => ({ value: c.id, label: c.label }))}
              />
            </div>
            <button type="button" className="gx-btn gx-btn-primary" onClick={() => addNode(newCategory)}>
              <Plus className="h-3.5 w-3.5" /> Add Node
            </button>
            <button
              type="button"
              className={`gx-btn ${connectMode ? "gx-btn-primary" : "gx-btn-secondary"}`}
              onClick={() => {
                setConnectMode((v) => !v);
                setConnectFromId(null);
              }}
            >
              <Link2 className="h-3.5 w-3.5" /> {connectMode ? "Connecting…" : "Connect"}
            </button>
            <button type="button" className="gx-btn gx-btn-secondary" onClick={addCluster}>
              <Layers className="h-3.5 w-3.5" /> Cluster
            </button>
            <button type="button" className="gx-btn gx-btn-ghost" onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.1).toFixed(2))))} aria-label="Zoom out">
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button type="button" className="gx-btn gx-btn-ghost" onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))} aria-label="Zoom in">
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button type="button" className="gx-btn gx-btn-ghost" onClick={() => { setPan({ x: 0, y: 0 }); setZoom(1); }} aria-label="Reset view">
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <button type="button" className="gx-btn gx-btn-ghost" onClick={exportMarkdown}>
              <Download className="h-3.5 w-3.5" /> Export
            </button>
          </div>
        </div>

        {/* AI Co-Think Bar */}
        <div className="row wrap" style={{ marginTop: 10, gap: 8 }}>
          <input
            className="gx-input"
            style={{ flex: 1, minWidth: 220 }}
            placeholder="Ask AI Co-Think to surface hidden assumptions, counterarguments, or source evidence…"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
          />
          <button type="button" className="gx-btn gx-btn-secondary" disabled={aiBusy} onClick={runAiCoThink}>
            <Sparkles className="h-3.5 w-3.5" /> {aiBusy ? "Analyzing…" : "AI Co-Think"}
          </button>
        </div>

        {statusMsg && (
          <p className="muted" style={{ marginTop: 8, fontSize: "0.8rem" }}>
            {statusMsg}
          </p>
        )}
      </div>

      {/* Pending AI Proposals Review Banner */}
      {(proposedNodes.length > 0 || proposedEdges.length > 0) && (
        <div className="gx-panel" style={{ borderColor: "var(--accent)", padding: "12px 14px" }}>
          <div className="row wrap" style={{ marginBottom: 8 }}>
            <strong style={{ fontSize: "0.88rem" }}>
              AI Co-Think Proposals ({proposedNodes.length} nodes · {proposedEdges.length} links)
            </strong>
            <span className="muted" style={{ fontSize: "0.78rem" }}>
              Review and explicitly Approve or Dismiss — user nodes are never altered.
            </span>
          </div>
          <div className="gx-grid gx-grid-2" style={{ gap: 8 }}>
            {proposedNodes.map((n) => (
              <div key={n.id} className="gx-card" style={{ borderStyle: "dashed", padding: "10px 12px" }}>
                <div className="row wrap" style={{ justifyContent: "space-between", marginBottom: 4 }}>
                  <span className="gx-pill gx-pill-accent">{n.category}</span>
                  <div className="row" style={{ gap: 6 }}>
                    <button type="button" className="gx-btn gx-btn-primary" style={{ padding: "4px 9px", fontSize: "0.75rem" }} onClick={() => resolveProposal("node", n.id, "approve")}>
                      <Check className="h-3 w-3" /> Approve
                    </button>
                    <button type="button" className="gx-btn gx-btn-ghost" style={{ padding: "4px 9px", fontSize: "0.75rem" }} onClick={() => resolveProposal("node", n.id, "dismiss")}>
                      <X className="h-3 w-3" /> Dismiss
                    </button>
                  </div>
                </div>
                <div style={{ fontWeight: 600, fontSize: "0.86rem" }}>{n.title}</div>
                {n.body && <p className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>{n.body}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Stage + Inspector */}
      <div className="gx-canvas-shell">
        <div
          ref={stageRef}
          data-no-cursor-fx="true"
          className="gx-canvas-stage"
          onMouseDown={(e) => {
            if (e.target === stageRef.current || (e.target as HTMLElement).dataset.canvasBg === "true") {
              panDragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
              setSelectedNodeId(null);
              setSelectedEdgeId(null);
            }
          }}
          onMouseMove={handleStageMouseMove}
          onMouseUp={handleStageMouseUp}
          onMouseLeave={handleStageMouseUp}
        >
          <div
            data-canvas-bg="true"
            style={{
              position: "absolute",
              inset: 0,
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: "0 0",
            }}
          >
            {/* Clusters */}
            {canvas.clusters.map((c) => (
              <div
                key={c.id}
                className="gx-canvas-cluster"
                style={{ left: c.x, top: c.y, width: c.width, height: c.height, borderColor: c.color }}
              >
                <span className="gx-canvas-cluster-label">{c.label}</span>
              </div>
            ))}

            {/* Directional Edges SVG */}
            <svg
              style={{ position: "absolute", inset: 0, width: 2800, height: 1800, pointerEvents: "none", overflow: "visible" }}
            >
              <defs>
                <marker id="gx-arrow" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
                  <polygon points="0 0, 9 3.5, 0 7" fill="#38bdf8" />
                </marker>
                <marker id="gx-arrow-ai" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
                  <polygon points="0 0, 9 3.5, 0 7" fill="#a78bfa" />
                </marker>
              </defs>
              {canvas.edges.map((edge) => {
                const from = canvas.nodes.find((n) => n.id === edge.fromId);
                const to = canvas.nodes.find((n) => n.id === edge.toId);
                if (!from || !to) return null;
                const x1 = from.x + (from.width || 244) / 2;
                const y1 = from.y + 52;
                const x2 = to.x + (to.width || 244) / 2;
                const y2 = to.y + 52;
                const mx = (x1 + x2) / 2;
                const my = (y1 + y2) / 2;
                const isAi = edge.status === "ai-proposed";
                return (
                  <g key={edge.id} style={{ pointerEvents: "auto", cursor: "pointer" }} onClick={() => { setSelectedEdgeId(edge.id); setSelectedNodeId(null); }}>
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke={selectedEdgeId === edge.id ? "#2dd4bf" : isAi ? "#a78bfa" : "#38bdf8"}
                      strokeWidth={selectedEdgeId === edge.id ? 2.5 : 1.75}
                      strokeDasharray={isAi ? "6 4" : undefined}
                      markerEnd={isAi ? "url(#gx-arrow-ai)" : "url(#gx-arrow)"}
                    />
                    <rect x={mx - 44} y={my - 11} width={88} height={20} rx={6} fill="#0e1117" stroke="#252d38" />
                    <text x={mx} y={my + 3} textAnchor="middle" fill="#a0a8b3" fontSize={11}>
                      {edge.label.slice(0, 14)}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Nodes */}
            {canvas.nodes.map((node) => {
              const cat = CANVAS_CATEGORIES.find((c) => c.id === node.category) ?? CANVAS_CATEGORIES[0];
              const isSelected = selectedNodeId === node.id || connectFromId === node.id;
              const isAi = node.status === "ai-proposed";
              return (
                <div
                  key={node.id}
                  className={`gx-canvas-node ${isSelected ? "is-selected" : ""} ${isAi ? "is-ai-proposed" : ""}`}
                  style={{ left: node.x, top: node.y, width: node.width || 244, borderTop: `3px solid ${cat.accent}` }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    if (!connectMode) {
                      dragNodeRef.current = {
                        id: node.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: node.x,
                        origY: node.y,
                      };
                    }
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onNodeClick(node);
                  }}
                >
                  <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                    <span style={{ fontSize: "0.68rem", fontWeight: 700, textTransform: "uppercase", color: cat.accent }}>
                      {cat.label}
                    </span>
                    {isAi && <span className="gx-pill" style={{ fontSize: "0.65rem" }}>AI Proposed</span>}
                  </div>
                  <div style={{ fontWeight: 600, fontSize: "0.86rem", lineHeight: 1.3 }}>{node.title}</div>
                  {node.body && (
                    <p className="muted" style={{ fontSize: "0.76rem", marginTop: 5, lineHeight: 1.4 }}>
                      {node.body.slice(0, 140)}
                    </p>
                  )}
                  {node.sourceRefs.length > 0 && (
                    <div className="row wrap" style={{ marginTop: 6, gap: 4 }}>
                      {node.sourceRefs.map((r, i) => (
                        <button
                          key={`${r.sourceId}-${i}`}
                          type="button"
                          className="gx-cite-chip"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenCitation?.(r.sourceId, r.chunkId);
                          }}
                        >
                          {r.sourceName.slice(0, 18)}
                        </button>
                      ))}
                    </div>
                  )}
                  {isAi && (
                    <div className="row" style={{ marginTop: 8, gap: 6 }}>
                      <button
                        type="button"
                        className="gx-btn gx-btn-primary"
                        style={{ padding: "3px 8px", fontSize: "0.72rem" }}
                        onClick={(e) => {
                          e.stopPropagation();
                          void resolveProposal("node", node.id, "approve");
                        }}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="gx-btn gx-btn-ghost"
                        style={{ padding: "3px 8px", fontSize: "0.72rem" }}
                        onClick={(e) => {
                          e.stopPropagation();
                          void resolveProposal("node", node.id, "dismiss");
                        }}
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Side Node / Edge Inspector */}
        <div className="gx-panel gx-canvas-inspector">
          {selectedNode ? (
            <div className="stack">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <strong style={{ fontSize: "0.9rem" }}>Edit Node</strong>
                <button type="button" className="gx-btn gx-btn-ghost" style={{ padding: "4px 8px" }} onClick={deleteSelectedNode} aria-label="Delete node">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <label className="gx-label">Category</label>
              <AnimatedSelect
                value={selectedNode.category}
                onValueChange={(val) => updateSelectedNode({ category: val as CanvasNodeCategory })}
                ariaLabel="Selected node category"
                options={CANVAS_CATEGORIES.map((c) => ({ value: c.id, label: c.label }))}
              />
              <label className="gx-label">Title</label>
              <input
                className="gx-input"
                value={selectedNode.title}
                onChange={(e) => updateSelectedNode({ title: e.target.value })}
              />
              <label className="gx-label">Detail / Reasoning</label>
              <textarea
                className="gx-textarea"
                rows={4}
                value={selectedNode.body}
                onChange={(e) => updateSelectedNode({ body: e.target.value })}
              />
              <div>
                <div className="gx-label" style={{ marginBottom: 6 }}>
                  Attach Selected Source Citation
                </div>
                {readySelectedSources.length === 0 ? (
                  <p className="muted" style={{ fontSize: "0.76rem" }}>
                    Select a ready source in the notebook panel to attach evidence.
                  </p>
                ) : (
                  <div className="row wrap" style={{ gap: 6 }}>
                    {readySelectedSources.slice(0, 6).map((s) => (
                      <button key={s.id} type="button" className="gx-btn gx-btn-secondary" style={{ fontSize: "0.72rem", padding: "4px 8px" }} onClick={() => attachSourceCitation(s)}>
                        + {s.displayName.slice(0, 20)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : selectedEdge ? (
            <div className="stack">
              <strong style={{ fontSize: "0.9rem" }}>Edit Relationship</strong>
              <label className="gx-label">Edge Label</label>
              <input
                className="gx-input"
                value={selectedEdge.label}
                onChange={(e) => {
                  const next = {
                    ...canvas,
                    edges: canvas.edges.map((ed) => (ed.id === selectedEdge.id ? { ...ed, label: e.target.value } : ed)),
                  };
                  queueAutosave(next, "Edited edge label");
                }}
              />
              <div className="row wrap" style={{ gap: 4 }}>
                {EDGE_LABELS.map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    className="gx-cite-chip"
                    onClick={() => {
                      const next = {
                        ...canvas,
                        edges: canvas.edges.map((ed) => (ed.id === selectedEdge.id ? { ...ed, label: lbl } : ed)),
                      };
                      queueAutosave(next, "Updated edge label");
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="gx-btn gx-btn-ghost"
                onClick={() => {
                  const next = { ...canvas, edges: canvas.edges.filter((ed) => ed.id !== selectedEdge.id) };
                  setSelectedEdgeId(null);
                  queueAutosave(next, "Removed edge");
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove Edge
              </button>
            </div>
          ) : (
            <div className="stack">
              <strong style={{ fontSize: "0.9rem" }}>Canvas Controls</strong>
              <p className="muted" style={{ fontSize: "0.78rem", lineHeight: 1.5 }}>
                Drag nodes to organize ideas. Click a node to edit text, switch among all 12 categories, or attach selected notebook sources. Toggle Connect to draw labeled directional links.
              </p>
              <label className="gx-label">Default Connect Label</label>
              <input className="gx-input" value={edgeLabelDraft} onChange={(e) => setEdgeLabelDraft(e.target.value)} />
              <div className="gx-label" style={{ marginTop: 6 }}>
                Recent Activity ({canvas.activity.length})
              </div>
              <div className="stack" style={{ gap: 4, maxHeight: 170, overflowY: "auto" }}>
                {[...canvas.activity].reverse().slice(0, 8).map((a, idx) => (
                  <div key={a.id ?? `${idx}-${a.summary.slice(0, 12)}`} className="muted" style={{ fontSize: "0.74rem" }}>
                    <strong style={{ color: "var(--text)" }}>{a.actor}:</strong> {a.summary}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
