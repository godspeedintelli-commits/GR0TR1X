"use client";

import { motion } from "motion/react";
import { MOTION_EASE, useReducedMotion } from "@/lib/motion";
import type { SharedBrainTree } from "@/lib/types";

export type BranchFilter =
  | "all"
  | "workspaces"
  | "simulation"
  | "vault"
  | "inquiry"
  | "knowledge";

type BranchNodeSpec = {
  id: Exclude<BranchFilter, "all">;
  label: string;
  count: number;
  sublabel: string;
  x: number;
  y: number;
  side: "left" | "right";
};

export default function SharedBrainDiagram({
  summary,
  activeBranch,
  onSelectBranch,
}: {
  summary: SharedBrainTree["summary"];
  activeBranch: BranchFilter;
  onSelectBranch: (branch: BranchFilter) => void;
}) {
  const reduced = useReducedMotion();

  const nodes: BranchNodeSpec[] = [
    {
      id: "workspaces",
      label: "Workspaces & Sources",
      count: summary.workspaceSources,
      sublabel: `${summary.workspaces} active · ${summary.selectedSources} grounded`,
      x: 42,
      y: 44,
      side: "left",
    },
    {
      id: "simulation",
      label: "Simulations",
      count: summary.simulation,
      sublabel: "Verified mathematical models",
      x: 42,
      y: 136,
      side: "left",
    },
    {
      id: "vault",
      label: "Knowledge Vault",
      count: summary.vault,
      sublabel: "Saved notes & discoveries",
      x: 42,
      y: 228,
      side: "left",
    },
    {
      id: "inquiry",
      label: "Canvases & Debates",
      count: summary.canvases + summary.stories + summary.debates,
      sublabel: `${summary.canvases} canvases · ${summary.debates} debates`,
      x: 598,
      y: 44,
      side: "right",
    },
    {
      id: "knowledge",
      label: "Knowledge & Goals",
      count: summary.concepts,
      sublabel: `${summary.edges} links · ${summary.activeGoals} active goals`,
      x: 598,
      y: 136,
      side: "right",
    },
    {
      id: "workspaces",
      label: "Retention & Reviews",
      count: summary.dueReviews,
      sublabel: `${summary.openMisconceptions} open misconception${summary.openMisconceptions === 1 ? "" : "s"}`,
      x: 598,
      y: 228,
      side: "right",
    },
  ];

  // Ensure each SVG node maps to an interactive non-module branch or overview
  const resolvedNodes = nodes.map((node, idx) =>
    idx === 5 ? { ...node, id: "knowledge" as const } : node,
  );

  const cx = 420;
  const cy = 164;
  const nodeW = 200;
  const nodeH = 58;
  const totalBrainItems =
    summary.workspaceSources +
    summary.simulation +
    summary.vault +
    summary.canvases +
    summary.stories +
    summary.debates +
    summary.concepts;

  return (
    <div className="gx-genesis-map-shell">
      <div className="gx-genesis-map-head">
        <div>
          <span className="gx-label">Shared Brain Source Branches</span>
          <p className="text-xs text-[var(--muted)] mt-0.5">
            Click any branch node to filter its source trees, canvases, simulations, vault items, and concept links.
          </p>
        </div>
        {activeBranch !== "all" && (
          <button
            type="button"
            className="gx-btn gx-btn-ghost gx-btn-sm whitespace-nowrap shrink-0"
            onClick={() => onSelectBranch("all")}
          >
            Show all branches
          </button>
        )}
      </div>

      <div className="gx-genesis-svg-wrap">
        <svg
          viewBox="0 0 840 326"
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Interactive Shared Brain source branch topology"
        >
          <defs>
            <radialGradient id="gx-brain-core-glow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0" />
            </radialGradient>
          </defs>

          <circle cx={cx} cy={cy} r="92" fill="url(#gx-brain-core-glow)" />

          {resolvedNodes.map((node, index) => {
            const targetX = node.side === "left" ? node.x + nodeW : node.x;
            const targetY = node.y + nodeH / 2;
            const hubX = node.side === "left" ? cx - 68 : cx + 68;
            const ctrlOffset = node.side === "left" ? -54 : 54;
            const d = `M ${hubX} ${cy} C ${hubX + ctrlOffset} ${cy}, ${targetX - ctrlOffset} ${targetY}, ${targetX} ${targetY}`;
            const isSelected = activeBranch === node.id;
            const isDimmed = activeBranch !== "all" && !isSelected;

            return (
              <motion.path
                key={`${node.label}-${index}`}
                d={d}
                fill="none"
                stroke={isSelected ? "#2dd4bf" : "#343434"}
                strokeWidth={isSelected ? 2 : 1.25}
                strokeOpacity={isDimmed ? 0.32 : isSelected ? 0.95 : 0.85}
                initial={reduced ? false : { pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: isDimmed ? 0.35 : 1 }}
                transition={{ duration: reduced ? 0 : 0.4, delay: reduced ? 0 : index * 0.03, ease: MOTION_EASE.editorial }}
              />
            );
          })}

          <g
            role="button"
            tabIndex={0}
            aria-label="Show all Shared Brain branches"
            onClick={() => onSelectBranch("all")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectBranch("all");
              }
            }}
            style={{ cursor: "pointer" }}
          >
            <rect
              x={cx - 72}
              y={cy - 44}
              width="144"
              height="88"
              rx="14"
              fill="#0c0c0c"
              stroke={activeBranch === "all" ? "#2dd4bf" : "#3a3a3a"}
              strokeWidth={activeBranch === "all" ? 1.75 : 1.25}
            />
            <text
              x={cx}
              y={cy - 10}
              textAnchor="middle"
              fill="#f5f5f5"
              fontSize="13.5"
              fontWeight="700"
              style={{ fontFamily: "var(--sans)" }}
            >
              Shared Brain
            </text>
            <text
              x={cx}
              y={cy + 10}
              textAnchor="middle"
              fill="#2dd4bf"
              fontSize="11.5"
              fontWeight="600"
              style={{ fontFamily: "var(--mono)", fontVariantNumeric: "tabular-nums" }}
            >
              {totalBrainItems} nodes
            </text>
            <text
              x={cx}
              y={cy + 27}
              textAnchor="middle"
              fill="#8c8c8c"
              fontSize="10"
              style={{ fontFamily: "var(--sans)" }}
            >
              {summary.workspaces} active workspace{summary.workspaces === 1 ? "" : "s"}
            </text>
          </g>

          {resolvedNodes.map((node, idx) => {
            const isSelected = activeBranch === node.id;
            const isDimmed = activeBranch !== "all" && !isSelected;

            return (
              <g
                key={`${node.label}-${idx}`}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`${node.label}: ${node.count} items`}
                onClick={() => onSelectBranch(isSelected ? "all" : node.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectBranch(isSelected ? "all" : node.id);
                  }
                }}
                style={{ cursor: "pointer", opacity: isDimmed ? 0.52 : 1, transition: "opacity 0.16s ease" }}
              >
                <rect
                  x={node.x}
                  y={node.y}
                  width={nodeW}
                  height={nodeH}
                  rx="10"
                  fill={isSelected ? "#131c1b" : "#111111"}
                  stroke={isSelected ? "#2dd4bf" : "#292929"}
                  strokeWidth={isSelected ? 1.6 : 1}
                />
                <text
                  x={node.x + 13}
                  y={node.y + 22}
                  fill="#f5f5f5"
                  fontSize="12.5"
                  fontWeight="600"
                  style={{ fontFamily: "var(--sans)" }}
                >
                  {node.label}
                </text>
                <text
                  x={node.x + nodeW - 13}
                  y={node.y + 22}
                  textAnchor="end"
                  fill={isSelected ? "#2dd4bf" : "#a3a3a3"}
                  fontSize="12"
                  fontWeight="700"
                  style={{ fontFamily: "var(--mono)", fontVariantNumeric: "tabular-nums" }}
                >
                  {node.count}
                </text>
                <text
                  x={node.x + 13}
                  y={node.y + 42}
                  fill="#858585"
                  fontSize="10.5"
                  style={{ fontFamily: "var(--sans)" }}
                >
                  {node.sublabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
