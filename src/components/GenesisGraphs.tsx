"use client";

import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Activity, BarChart3, Layers, Network, Repeat } from "lucide-react";
import { MOTION_EASE, useReducedMotion } from "@/lib/motion";
import type { SharedBrainKnowledgeNode, SharedBrainTree } from "@/lib/types";

const STATUS_COLOR: Record<string, string> = {
  strong: "#2dd4bf",
  known: "#60a5fa",
  learning: "#f59e0b",
  weak: "#f87171",
};

function pct(val: number) {
  return `${Math.round(Math.max(0, Math.min(1, val)) * 100)}%`;
}

export default function GenesisGraphs({ tree }: { tree: SharedBrainTree }) {
  const reduced = useReducedMotion();
  const { analytics, knowledge, summary } = tree;
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(
    knowledge.nodes[0]?.id ?? null,
  );
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);

  // Deterministic Knowledge Graph layout for up to 18 concepts
  const graphData = useMemo(() => {
    const visibleNodes = knowledge.nodes.slice(0, 18);
    const idSet = new Set(visibleNodes.map((n) => n.id));
    const width = 560;
    const height = 270;
    const cx = width / 2;
    const cy = height / 2;

    const placed = visibleNodes.map((node, idx) => {
      if (visibleNodes.length === 1) {
        return { ...node, x: cx, y: cy };
      }
      const angle = (idx / visibleNodes.length) * Math.PI * 2 - Math.PI / 2;
      const ring = idx % 2 === 0 ? 1 : 0.62;
      const rx = 205 * ring;
      const ry = 94 * ring;
      return {
        ...node,
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
      };
    });

    const byId = new Map(placed.map((n) => [n.id, n]));
    const visibleEdges = knowledge.edges.filter(
      (e) => idSet.has(e.fromId) && idSet.has(e.toId) && e.fromId !== e.toId,
    );

    return { width, height, nodes: placed, byId, edges: visibleEdges };
  }, [knowledge.nodes, knowledge.edges]);

  const activeNode: SharedBrainKnowledgeNode | null =
    knowledge.nodes.find((n) => n.id === selectedNodeId) ?? knowledge.nodes[0] ?? null;

  const connectedNeighbors = useMemo(() => {
    if (!activeNode) return [];
    const out: { id: string; name: string; relation: string }[] = [];
    const nameMap = new Map(knowledge.nodes.map((n) => [n.id, n.name]));
    for (const e of knowledge.edges) {
      if (e.fromId === activeNode.id && nameMap.has(e.toId)) {
        out.push({ id: e.toId, name: nameMap.get(e.toId)!, relation: e.relation });
      } else if (e.toId === activeNode.id && nameMap.has(e.fromId)) {
        out.push({ id: e.fromId, name: nameMap.get(e.fromId)!, relation: e.relation });
      }
    }
    return out;
  }, [activeNode, knowledge.edges, knowledge.nodes]);

  // SVG Donut segments for Mastery Distribution
  const donutSegments = useMemo(() => {
    const entries = [
      { key: "strong", label: "Strong", count: analytics.masteryDistribution.strong, color: STATUS_COLOR.strong },
      { key: "known", label: "Known", count: analytics.masteryDistribution.known, color: STATUS_COLOR.known },
      { key: "learning", label: "Learning", count: analytics.masteryDistribution.learning, color: STATUS_COLOR.learning },
      { key: "weak", label: "Weak", count: analytics.masteryDistribution.weak, color: STATUS_COLOR.weak },
    ];
    const total = entries.reduce((acc, e) => acc + e.count, 0);
    const radius = 44;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    const segments = entries.map((e) => {
      const share = total > 0 ? e.count / total : 0;
      const length = share * circumference;
      const seg = { ...e, share, length, offset };
      offset += length;
      return seg;
    });
    return { entries, segments, total, radius, circumference };
  }, [analytics.masteryDistribution]);

  const activityMax = useMemo(() => {
    const maxVal = Math.max(
      1,
      ...analytics.activitySeries.map((d) => Math.max(d.events, d.evidence, d.events + d.evidence)),
    );
    return maxVal;
  }, [analytics.activitySeries]);

  const maxSourceCount = useMemo(
    () => Math.max(1, ...analytics.sourceKindBreakdown.map((k) => k.count)),
    [analytics.sourceKindBreakdown],
  );

  const maxAgentRuns = useMemo(
    () => Math.max(1, ...analytics.agentActivity.map((a) => a.runs)),
    [analytics.agentActivity],
  );

  return (
    <section className="gx-genesis-graphs-wrap" aria-label="Genesis Graphs and Statistics">
      {/* Row 1: Interactive Knowledge Graph Network + Concept Dimensions */}
      <div className="gx-genesis-graph-row">
        <article className="gx-genesis-panel gx-genesis-graph-wide">
          <div className="gx-genesis-section-head">
            <div>
              <h2 className="flex items-center gap-2">
                <Network size={15} className="text-[var(--accent)]" />
                Knowledge Graph Topology
              </h2>
              <p className="tabular-nums">
                {summary.concepts} concept{summary.concepts === 1 ? "" : "s"} · {summary.edges} relation link
                {summary.edges === 1 ? "" : "s"} · click any node to inspect mastery dimensions
              </p>
            </div>
            <span className="text-xs font-mono text-[var(--accent)] tabular-nums">
              avg {pct(analytics.avgStrength)}
            </span>
          </div>

          {graphData.nodes.length === 0 ? (
            <div className="gx-genesis-empty">
              No concepts recorded in your Knowledge Graph yet. As evidence accumulates across assessments and reviews, nodes and semantic links appear here.
            </div>
          ) : (
            <div className="gx-genesis-kg-grid">
              <div className="gx-genesis-kg-canvas">
                <svg
                  viewBox={`0 0 ${graphData.width} ${graphData.height}`}
                  className="w-full h-auto block select-none"
                  role="img"
                  aria-label="Knowledge graph node and relation network"
                >
                  {/* Edges */}
                  {graphData.edges.map((edge) => {
                    const from = graphData.byId.get(edge.fromId);
                    const to = graphData.byId.get(edge.toId);
                    if (!from || !to) return null;
                    const highlighted =
                      activeNode && (edge.fromId === activeNode.id || edge.toId === activeNode.id);
                    return (
                      <line
                        key={edge.id}
                        x1={from.x}
                        y1={from.y}
                        x2={to.x}
                        y2={to.y}
                        stroke={highlighted ? "#2dd4bf" : "#2f2f2f"}
                        strokeWidth={highlighted ? 1.75 : 1}
                        strokeOpacity={highlighted ? 0.9 : 0.65}
                      />
                    );
                  })}

                  {/* Nodes */}
                  {graphData.nodes.map((node, index) => {
                    const isSelected = activeNode?.id === node.id;
                    const fill = STATUS_COLOR[node.status] ?? "#a3a3a3";
                    const radius = 8 + Math.round(node.strength * 7);
                    const shortLabel =
                      node.name.length > 16 ? `${node.name.slice(0, 15)}…` : node.name;

                    return (
                      <motion.g
                        key={node.id}
                        initial={reduced ? false : { opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: reduced ? 0 : 0.25, delay: reduced ? 0 : index * 0.02, ease: MOTION_EASE.editorial }}
                        role="button"
                        tabIndex={0}
                        aria-label={`${node.name} (${pct(node.strength)} mastery)`}
                        onClick={() => setSelectedNodeId(node.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedNodeId(node.id);
                          }
                        }}
                        style={{ cursor: "pointer" }}
                      >
                        {isSelected && (
                          <circle
                            cx={node.x}
                            cy={node.y}
                            r={radius + 5}
                            fill="none"
                            stroke="#2dd4bf"
                            strokeWidth={1.5}
                            strokeOpacity={0.85}
                          />
                        )}
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={radius}
                          fill={fill}
                          fillOpacity={isSelected ? 0.95 : 0.72}
                          stroke="#0a0a0a"
                          strokeWidth={1.5}
                        />
                        <text
                          x={node.x}
                          y={node.y + radius + 12}
                          textAnchor="middle"
                          fill={isSelected ? "#f5f5f5" : "#a3a3a3"}
                          fontSize="9.5"
                          fontWeight={isSelected ? "600" : "500"}
                          style={{ fontFamily: "var(--sans)" }}
                        >
                          {shortLabel}
                        </text>
                      </motion.g>
                    );
                  })}
                </svg>
              </div>

              {activeNode && (
                <div className="gx-genesis-kg-inspector">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="gx-label">Selected Concept</span>
                      <h3 className="text-sm font-semibold text-[var(--text)] mt-0.5 truncate">
                        {activeNode.name}
                      </h3>
                      <span className="block text-[11px] text-[var(--muted)] mt-0.5">
                        {activeNode.domain} · {activeNode.status} · {activeNode.observations} obs
                        {activeNode.needsReview ? " · review due" : ""}
                      </span>
                    </div>
                    <b className="text-sm font-mono text-[var(--accent)] tabular-nums shrink-0">
                      {pct(activeNode.strength)}
                    </b>
                  </div>

                  <div className="stack mt-3">
                    {[
                      { label: "Recognition", value: activeNode.recognition },
                      { label: "Explanation", value: activeNode.explanation },
                      { label: "Application", value: activeNode.application },
                      { label: "Transfer", value: activeNode.transfer },
                    ].map((dim) => (
                      <div key={dim.label} className="gx-genesis-bar-row">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[var(--text-soft)]">{dim.label}</span>
                          <span className="font-mono text-[var(--muted)] tabular-nums">{pct(dim.value)}</span>
                        </div>
                        <div className="gx-genesis-bar-track">
                          <div
                            className="gx-genesis-bar-fill"
                            style={{ width: `${Math.max(2, Math.round(dim.value * 100))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {connectedNeighbors.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-[var(--line-soft)]">
                      <span className="text-[10.5px] font-semibold text-[var(--muted)] block mb-1.5">
                        Connected concepts
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {connectedNeighbors.slice(0, 5).map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => setSelectedNodeId(n.id)}
                            className="text-[11px] px-2 py-1 rounded border border-[var(--line)] bg-[var(--surface)] text-[var(--text-soft)] hover:border-[var(--accent)] hover:text-[var(--text)]"
                          >
                            {n.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </article>

        {/* Mastery Distribution Donut + 4-Axis Capability Averages */}
        <article className="gx-genesis-panel">
          <div className="gx-genesis-section-head">
            <div>
              <h2 className="flex items-center gap-2">
                <BarChart3 size={15} className="text-[var(--accent)]" />
                Mastery & Capabilities
              </h2>
              <p className="tabular-nums">
                Status breakdown across {donutSegments.total} tracked concept{donutSegments.total === 1 ? "" : "s"}
              </p>
            </div>
          </div>

          <div className="gx-genesis-donut-row">
            <svg width="116" height="116" viewBox="0 0 116 116" className="shrink-0" role="img" aria-label="Mastery status donut chart">
              <circle
                cx="58"
                cy="58"
                r={donutSegments.radius}
                fill="none"
                stroke="#1f1f1f"
                strokeWidth="12"
              />
              {donutSegments.total > 0 &&
                donutSegments.segments.map((seg) =>
                  seg.count > 0 ? (
                    <circle
                      key={seg.key}
                      cx="58"
                      cy="58"
                      r={donutSegments.radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth="12"
                      strokeDasharray={`${seg.length} ${donutSegments.circumference - seg.length}`}
                      strokeDashoffset={-seg.offset}
                      transform="rotate(-90 58 58)"
                    />
                  ) : null,
                )}
              <text
                x="58"
                y="55"
                textAnchor="middle"
                fill="#f5f5f5"
                fontSize="16"
                fontWeight="700"
                style={{ fontFamily: "var(--mono)", fontVariantNumeric: "tabular-nums" }}
              >
                {pct(analytics.avgStrength)}
              </text>
              <text
                x="58"
                y="70"
                textAnchor="middle"
                fill="#8c8c8c"
                fontSize="9.5"
                style={{ fontFamily: "var(--sans)" }}
              >
                avg strength
              </text>
            </svg>

            <div className="stack flex-1 min-w-0">
              {donutSegments.entries.map((entry) => (
                <div key={entry.key} className="flex items-center justify-between gap-2 text-xs tabular-nums">
                  <span className="flex items-center gap-2 text-[var(--text-soft)]">
                    <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: entry.color }} />
                    {entry.label}
                  </span>
                  <span className="font-mono text-[var(--text)]">{entry.count}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="stack mt-4 pt-3 border-t border-[var(--line-soft)]">
            <span className="gx-label">Capability Dimensions (Avg)</span>
            {[
              { label: "Recognition", value: analytics.capabilityDimensions.recognition },
              { label: "Explanation", value: analytics.capabilityDimensions.explanation },
              { label: "Application", value: analytics.capabilityDimensions.application },
              { label: "Transfer", value: analytics.capabilityDimensions.transfer },
            ].map((d) => (
              <div key={d.label} className="gx-genesis-bar-row">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[var(--text-soft)]">{d.label}</span>
                  <span className="font-mono text-[var(--accent)] tabular-nums">{pct(d.value)}</span>
                </div>
                <div className="gx-genesis-bar-track">
                  <div className="gx-genesis-bar-fill" style={{ width: `${Math.max(2, Math.round(d.value * 100))}%` }} />
                </div>
              </div>
            ))}
          </div>
        </article>
      </div>

      {/* Row 2: 7-Day Activity & Evidence Graph + Domains + Source & Agent Statistics */}
      <div className="gx-genesis-stats-grid">
        {/* 7-Day Activity & Evidence Chart */}
        <article className="gx-genesis-panel">
          <div className="gx-genesis-section-head">
            <div>
              <h2 className="flex items-center gap-2">
                <Activity size={15} className="text-[var(--accent)]" />
                7-Day Activity & Evidence
              </h2>
              <p className="tabular-nums">
                {analytics.evidenceSummary.total} evidence record{analytics.evidenceSummary.total === 1 ? "" : "s"} ·{" "}
                {pct(analytics.evidenceSummary.accuracyRate)} verified accuracy
              </p>
            </div>
          </div>

          <div className="gx-genesis-chart-bars">
            {analytics.activitySeries.map((day) => {
              const evPct = Math.round((day.events / activityMax) * 100);
              const evidencePct = Math.round((day.evidence / activityMax) * 100);
              const active = hoveredDay === day.date;
              return (
                <div
                  key={day.date}
                  className="gx-genesis-day-col"
                  onMouseEnter={() => setHoveredDay(day.date)}
                  onMouseLeave={() => setHoveredDay(null)}
                  title={`${day.date}: ${day.events} events, ${day.evidence} evidence`}
                >
                  <span className="text-[10px] font-mono text-[var(--muted)] tabular-nums">
                    {active ? `${day.events}/${day.evidence}` : day.events + day.evidence}
                  </span>
                  <div className="gx-genesis-day-track">
                    <div
                      className="gx-genesis-day-bar-ev"
                      style={{ height: `${Math.max(day.events ? 10 : 3, evPct)}%` }}
                    />
                    <div
                      className="gx-genesis-day-bar-ver"
                      style={{ height: `${Math.max(day.evidence ? 10 : 3, evidencePct)}%` }}
                    />
                  </div>
                  <span className="text-[10.5px] text-[var(--text-soft)]">{day.label}</span>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-4 mt-3 text-[11px] text-[var(--muted)]">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#3b82f6]" /> Workspace events
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#2dd4bf]" /> Evidence checks
            </span>
          </div>
        </article>

        {/* Domain Strength Breakdown */}
        <article className="gx-genesis-panel">
          <div className="gx-genesis-section-head">
            <div>
              <h2 className="flex items-center gap-2">
                <Layers size={15} className="text-[var(--accent)]" />
                Domain Breakdown
              </h2>
              <p>Average strength & review flags by subject domain</p>
            </div>
          </div>

          {analytics.domainBreakdown.length === 0 ? (
            <div className="gx-genesis-empty">
              Domain breakdown populates once concepts are tracked.
            </div>
          ) : (
            <div className="stack">
              {analytics.domainBreakdown.map((dom) => (
                <div key={dom.domain} className="gx-genesis-bar-row">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-[var(--text)] font-medium truncate">
                      {dom.domain}{" "}
                      <span className="text-[11px] text-[var(--muted)] font-normal">
                        · {dom.count} concept{dom.count === 1 ? "" : "s"}
                        {dom.needsReview ? ` · ${dom.needsReview} due` : ""}
                      </span>
                    </span>
                    <span className="font-mono text-[var(--accent)] shrink-0">
                      {pct(dom.avgStrength)}
                    </span>
                  </div>
                  <div className="gx-genesis-bar-track">
                    <div
                      className="gx-genesis-bar-fill"
                      style={{ width: `${Math.max(3, Math.round(dom.avgStrength * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>

        {/* Source Composition + Review & Agent Telemetry */}
        <article className="gx-genesis-panel">
          <div className="gx-genesis-section-head">
            <div>
              <h2 className="flex items-center gap-2">
                <Repeat size={15} className="text-[var(--accent)]" />
                Source & Retention Telemetry
              </h2>
              <p className="tabular-nums">
                {analytics.reviewReadiness.dueNow} due · {analytics.reviewReadiness.upcoming} scheduled ·{" "}
                {analytics.reviewReadiness.avgEase ? `ease ${analytics.reviewReadiness.avgEase}` : "no reviews yet"}
              </p>
            </div>
          </div>

          {analytics.sourceKindBreakdown.length === 0 ? (
            <div className="gx-genesis-empty">
              No workspace sources uploaded yet.
            </div>
          ) : (
            <div className="stack">
              {analytics.sourceKindBreakdown.map((item) => (
                <div key={item.kind} className="gx-genesis-bar-row">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-[var(--text-soft)]">
                      {item.kind}{" "}
                      <span className="text-[11px] text-[var(--muted)]">
                        · {item.totalChunks} chunks · {item.totalChars.toLocaleString()} chars
                      </span>
                    </span>
                    <span className="font-mono text-[var(--text)] shrink-0">{item.count}</span>
                  </div>
                  <div className="gx-genesis-bar-track">
                    <div
                      className="gx-genesis-bar-fill-muted"
                      style={{ width: `${Math.max(6, Math.round((item.count / maxSourceCount) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {analytics.agentActivity.length > 0 && (
            <div className="stack mt-4 pt-3 border-t border-[var(--line-soft)]">
              <span className="gx-label tabular-nums">
                Agent Runs ({analytics.totalAgentRuns} total)
              </span>
              {analytics.agentActivity.slice(0, 4).map((ag) => (
                <div key={ag.agent} className="gx-genesis-bar-row">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-[var(--text-soft)]">{ag.agent}</span>
                    <span className="font-mono text-[var(--muted)]">
                      {ag.runs} run{ag.runs === 1 ? "" : "s"} · {ag.avgDurationMs}ms
                    </span>
                  </div>
                  <div className="gx-genesis-bar-track">
                    <div
                      className="gx-genesis-bar-fill"
                      style={{ width: `${Math.max(8, Math.round((ag.runs / maxAgentRuns) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>
      </div>
    </section>
  );
}
