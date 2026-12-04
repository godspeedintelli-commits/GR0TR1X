"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, GitCommitHorizontal, Pause, Play, RotateCcw, Sliders, TrendingUp } from "lucide-react";
import { AnimatedTabs } from "@/components/primitives";
import { AnimatedSelect } from "@/components/motion/AnimatedMenu";
import { Badge } from "@/components/ui";
import type { ParameterSensitivity } from "@/lib/gen-sim";
import type { SimSpec, SimVizConfig, SimVizView } from "@/lib/types";

export type SimVisualSeries = {
  key?: string;
  label: string;
  unit?: string;
  points: { x: number; y: number }[];
};

export type SimVisualRun = {
  spec: SimSpec;
  params: Record<string, number>;
  series: SimVisualSeries[];
  metrics: { label: string; value: string }[];
  warnings: string[];
};

const COLORS = ["#c2704e", "#2f7d8c", "#74589f", "#3f7d55", "#b06a3f", "#3c6a8e"];

const VIEW_LABELS: Record<SimVizView, string> = {
  curve: "Trajectories",
  phase: "Phase Space",
  diagram: "System Diagram",
  sensitivity: "Sensitivity",
};

export default function SimVisuals({
  run,
  viz,
  sensitivity,
}: {
  run: SimVisualRun;
  viz: SimVizConfig | null | undefined;
  sensitivity: ParameterSensitivity[];
}) {
  const availableViews: SimVizView[] = useMemo(() => {
    if (viz?.views?.length) {
      return viz.views.filter((v) => (v === "phase" ? run.series.length >= 2 : v === "sensitivity" ? sensitivity.length > 0 : true));
    }
    const list: SimVizView[] = ["curve"];
    if (run.series.length >= 2) list.push("phase");
    list.push("diagram");
    if (sensitivity.length > 0) list.push("sensitivity");
    return list;
  }, [viz, run.series.length, sensitivity.length]);

  const [view, setView] = useState<SimVizView>(viz?.defaultView && availableViews.includes(viz.defaultView) ? viz.defaultView : "curve");
  const [cursor, setCursor] = useState<number>(0);
  const [playing, setPlaying] = useState(false);
  const [hiddenSeries, setHiddenSeries] = useState<Record<string, boolean>>({});
  const [phaseX, setPhaseX] = useState<number>(0);
  const [phaseY, setPhaseY] = useState<number>(1);

  const maxIndex = Math.max(0, (run.series[0]?.points.length ?? 1) - 1);

  useEffect(() => {
    if (!availableViews.includes(view)) setView(availableViews[0] ?? "curve");
  }, [availableViews, view]);

  useEffect(() => {
    setCursor((prev) => Math.min(prev, maxIndex));
  }, [maxIndex]);

  useEffect(() => {
    if (!playing) return;
    const reduced = typeof document !== "undefined" && document.documentElement.dataset.motion === "reduced";
    const intervalMs = reduced ? 220 : 45;
    const stepSize = Math.max(1, Math.round(maxIndex / (reduced ? 25 : 90)));
    const timer = window.setInterval(() => {
      setCursor((prev) => {
        if (prev >= maxIndex) {
          setPlaying(false);
          return maxIndex;
        }
        return Math.min(maxIndex, prev + stepSize);
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [playing, maxIndex]);

  const currentAxisVal = run.series[0]?.points[cursor]?.x ?? run.spec.axis.min;

  const liveReadouts = useMemo(() => {
    return run.series.map((s, idx) => {
      const pt = s.points[cursor] ?? s.points[s.points.length - 1];
      const prev = s.points[Math.max(0, cursor - 1)] ?? pt;
      const ys = s.points.map((p) => p.y);
      const minY = ys.length ? Math.min(...ys) : 0;
      const maxY = ys.length ? Math.max(...ys) : 1;
      const delta = (pt?.y ?? 0) - (prev?.y ?? 0);
      const trend = Math.abs(delta) < 1e-5 ? "→" : delta > 0 ? "↑" : "↓";
      const ratio = maxY > minY ? ((pt?.y ?? 0) - minY) / (maxY - minY) : 0.5;
      return {
        key: s.key ?? s.label.toLowerCase(),
        label: s.label,
        unit: s.unit,
        color: COLORS[idx % COLORS.length],
        value: pt?.y ?? 0,
        trend,
        ratio: Math.min(1, Math.max(0, ratio)),
        minY,
        maxY,
      };
    });
  }, [run.series, cursor]);

  function togglePlay() {
    if (cursor >= maxIndex) setCursor(0);
    setPlaying((p) => !p);
  }

  return (
    <div className="gx-viz-shell">
      <div className="gx-viz-bar">
        <AnimatedTabs
          compact
          layoutId="gx-sim-viz-tabs"
          ariaLabel="Simulation visualization views"
          value={view}
          onChange={(next) => setView(next as SimVizView)}
          tabs={availableViews.map((v) => ({
            id: v,
            label: VIEW_LABELS[v],
            icon:
              v === "curve" ? (
                <TrendingUp size={13} />
              ) : v === "phase" ? (
                <Activity size={13} />
              ) : v === "diagram" ? (
                <GitCommitHorizontal size={13} />
              ) : (
                <Sliders size={13} />
              ),
          }))}
        />

        {maxIndex > 0 && view !== "sensitivity" && (
          <div className="gx-viz-scrubber">
            <button type="button" className="gx-viz-play" onClick={togglePlay} title={playing ? "Pause playback" : "Animate along axis"}>
              {playing ? <Pause size={13} /> : <Play size={13} />}
            </button>
            <button
              type="button"
              className="gx-viz-play"
              onClick={() => {
                setPlaying(false);
                setCursor(0);
              }}
              title="Reset scrubber"
            >
              <RotateCcw size={13} />
            </button>
            <input
              type="range"
              min={0}
              max={maxIndex}
              value={cursor}
              aria-label={`Scrub ${run.spec.axis.label}`}
              onChange={(e) => {
                setPlaying(false);
                setCursor(Number(e.target.value));
              }}
            />
            <span className="gx-viz-time">
              {run.spec.axis.label} = <b>{Number(currentAxisVal.toFixed(3))}</b>
            </span>
          </div>
        )}
      </div>

      {view !== "sensitivity" && (
        <div className="gx-viz-readout">
          {liveReadouts.map((item) => (
            <button
              type="button"
              key={item.label}
              className={`gx-viz-pill ${hiddenSeries[item.label] ? "muted" : ""}`}
              onClick={() => setHiddenSeries((prev) => ({ ...prev, [item.label]: !prev[item.label] }))}
              title="Toggle series visibility"
            >
              <i style={{ background: item.color }} />
              <span>{item.label}:</span>
              <b>
                {Number(item.value.toFixed(4))}
                {item.unit ? ` ${item.unit}` : ""}
              </b>
              <em>{item.trend}</em>
            </button>
          ))}
        </div>
      )}

      {view === "curve" && (
        <CurveView
          run={run}
          annotations={viz?.annotations ?? []}
          cursor={cursor}
          hiddenSeries={hiddenSeries}
          onScrub={(idx) => {
            setPlaying(false);
            setCursor(idx);
          }}
        />
      )}

      {view === "phase" && run.series.length >= 2 && (
        <PhaseView
          run={run}
          cursor={cursor}
          phaseX={Math.min(phaseX, run.series.length - 1)}
          phaseY={Math.min(phaseY, run.series.length - 1)}
          onChangeAxes={(nx, ny) => {
            setPhaseX(nx);
            setPhaseY(ny);
          }}
        />
      )}

      {view === "diagram" && <DiagramView run={run} viz={viz} liveReadouts={liveReadouts} />}

      {view === "sensitivity" && <SensitivityView sensitivity={sensitivity} />}
    </div>
  );
}

function CurveView({
  run,
  annotations,
  cursor,
  hiddenSeries,
  onScrub,
}: {
  run: SimVisualRun;
  annotations: NonNullable<SimVizConfig["annotations"]>;
  cursor: number;
  hiddenSeries: Record<string, boolean>;
  onScrub: (index: number) => void;
}) {
  const width = 680;
  const height = 290;
  const pad = 42;

  const visibleSeries = run.series.filter((s) => !hiddenSeries[s.label]);
  const allPoints = (visibleSeries.length ? visibleSeries : run.series).flatMap((s) => s.points);
  if (!allPoints.length) return null;

  const minX = Math.min(...allPoints.map((p) => p.x));
  const maxX = Math.max(...allPoints.map((p) => p.x));
  const minY = Math.min(...allPoints.map((p) => p.y));
  const maxY = Math.max(...allPoints.map((p) => p.y));
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;

  const toX = (x: number) => pad + ((x - minX) / spanX) * (width - pad * 2);
  const toY = (y: number) => height - pad - ((y - minY) / spanY) * (height - pad * 2);

  const cursorPt = run.series[0]?.points[cursor];
  const cursorSvgX = cursorPt ? toX(cursorPt.x) : null;

  return (
    <div className="gx-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="gx-chart"
        role="img"
        aria-label="Simulation trajectory chart"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (!rect.width) return;
          const relX = ((e.clientX - rect.left) / rect.width) * width;
          const frac = Math.min(1, Math.max(0, (relX - pad) / (width - pad * 2)));
          const count = run.series[0]?.points.length ?? 1;
          onScrub(Math.round(frac * (count - 1)));
        }}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const y = pad + (height - pad * 2) * f;
          const val = maxY - spanY * f;
          return (
            <g key={f}>
              <line x1={pad} x2={width - pad} y1={y} y2={y} className="gx-chart-grid" />
              <text x={pad - 6} y={y + 3} textAnchor="end" className="gx-chart-label">
                {Number(val.toFixed(2))}
              </text>
            </g>
          );
        })}

        {annotations.map((ann, idx) => {
          if (ann.axis === "y" && ann.value >= minY && ann.value <= maxY) {
            const y = toY(ann.value);
            return (
              <g key={`${ann.label}-${idx}`}>
                <line x1={pad} x2={width - pad} y1={y} y2={y} stroke="var(--accent)" strokeDasharray="4 4" strokeWidth={1} />
                <text x={width - pad - 4} y={y - 4} textAnchor="end" className="gx-chart-label">
                  {ann.label}
                </text>
              </g>
            );
          }
          if (ann.axis === "x" && ann.value >= minX && ann.value <= maxX) {
            const x = toX(ann.value);
            return (
              <g key={`${ann.label}-${idx}`}>
                <line x1={x} x2={x} y1={pad} y2={height - pad} stroke="var(--accent)" strokeDasharray="4 4" strokeWidth={1} />
                <text x={x + 4} y={pad + 10} className="gx-chart-label">
                  {ann.label}
                </text>
              </g>
            );
          }
          return null;
        })}

        {run.series.map((s, idx) => {
          if (hiddenSeries[s.label]) return null;
          const color = COLORS[idx % COLORS.length];
          const pts = s.points.map((p) => `${toX(p.x).toFixed(2)},${toY(p.y).toFixed(2)}`).join(" ");
          const activePt = s.points[cursor];
          return (
            <g key={s.label}>
              <polyline fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" points={pts} />
              {activePt && <circle cx={toX(activePt.x)} cy={toY(activePt.y)} r={4.2} fill={color} stroke="var(--surface)" strokeWidth={1.5} />}
            </g>
          );
        })}

        {cursorSvgX !== null && (
          <line x1={cursorSvgX} x2={cursorSvgX} y1={pad} y2={height - pad} stroke="var(--text-soft)" strokeOpacity={0.35} strokeDasharray="3 3" />
        )}

        <text x={pad} y={height - 10} className="gx-chart-label">
          {minX.toFixed(2)}
        </text>
        <text x={width / 2} y={height - 10} textAnchor="middle" className="gx-chart-label">
          {run.spec.axis.label}
        </text>
        <text x={width - pad} y={height - 10} textAnchor="end" className="gx-chart-label">
          {maxX.toFixed(2)}
        </text>
      </svg>
    </div>
  );
}

function PhaseView({
  run,
  cursor,
  phaseX,
  phaseY,
  onChangeAxes,
}: {
  run: SimVisualRun;
  cursor: number;
  phaseX: number;
  phaseY: number;
  onChangeAxes: (xIndex: number, yIndex: number) => void;
}) {
  const width = 680;
  const height = 290;
  const pad = 46;
  const sx = run.series[phaseX] ?? run.series[0];
  const sy = run.series[phaseY] ?? run.series[1] ?? run.series[0];
  const len = Math.min(sx.points.length, sy.points.length);
  if (len < 2) return null;

  const xs = sx.points.slice(0, len).map((p) => p.y);
  const ys = sy.points.slice(0, len).map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;

  const toX = (v: number) => pad + ((v - minX) / spanX) * (width - pad * 2);
  const toY = (v: number) => height - pad - ((v - minY) / spanY) * (height - pad * 2);

  const poly = Array.from({ length: len }, (_, i) => `${toX(xs[i]).toFixed(2)},${toY(ys[i]).toFixed(2)}`).join(" ");
  const curIdx = Math.min(cursor, len - 1);

  return (
    <div className="gx-chart-wrap">
      {run.series.length > 2 && (
        <div className="gx-phase-axes">
          <div className="flex items-center gap-2">
            <span>Horizontal:</span>
            <div style={{ minWidth: 130 }}>
              <AnimatedSelect
                size="sm"
                ariaLabel="Horizontal phase axis"
                value={String(phaseX)}
                onValueChange={(val) => onChangeAxes(Number(val), phaseY)}
                options={run.series.map((s, i) => ({ value: String(i), label: s.label }))}
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span>Vertical:</span>
            <div style={{ minWidth: 130 }}>
              <AnimatedSelect
                size="sm"
                ariaLabel="Vertical phase axis"
                value={String(phaseY)}
                onValueChange={(val) => onChangeAxes(phaseX, Number(val))}
                options={run.series.map((s, i) => ({ value: String(i), label: s.label }))}
              />
            </div>
          </div>
        </div>
      )}
      <svg viewBox={`0 0 ${width} ${height}`} className="gx-chart" role="img" aria-label={`Phase portrait of ${sx.label} vs ${sy.label}`}>
        <rect x={pad} y={pad} width={width - pad * 2} height={height - pad * 2} fill="none" stroke="var(--line)" />
        <polyline fill="none" stroke="var(--accent)" strokeWidth={2.2} points={poly} />
        <circle cx={toX(xs[0])} cy={toY(ys[0])} r={4.5} fill="#3f7d55" />
        <circle cx={toX(xs[len - 1])} cy={toY(ys[len - 1])} r={4.5} fill="#b2564a" />
        <circle cx={toX(xs[curIdx])} cy={toY(ys[curIdx])} r={6} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
        <text x={width / 2} y={height - 10} textAnchor="middle" className="gx-chart-label">
          {sx.label} ({minX.toFixed(2)} → {maxX.toFixed(2)})
        </text>
        <text x={14} y={height / 2} textAnchor="middle" transform={`rotate(-90 14 ${height / 2})`} className="gx-chart-label">
          {sy.label} ({minY.toFixed(2)} → {maxY.toFixed(2)})
        </text>
      </svg>
      <div className="gx-legend">
        <span><i style={{ background: "#3f7d55" }} /> Start ({run.spec.axis.min})</span>
        <span><i style={{ background: "#b2564a" }} /> End ({run.spec.axis.max})</span>
        <span><i style={{ background: "var(--accent)" }} /> Scrubbed state</span>
      </div>
    </div>
  );
}

function DiagramView({
  run,
  viz,
  liveReadouts,
}: {
  run: SimVisualRun;
  viz: SimVizConfig | null | undefined;
  liveReadouts: { key: string; label: string; unit?: string; color: string; value: number; trend: string; ratio: number }[];
}) {
  const paramNodes = run.spec.parameters.map((p) => ({
    id: p.key,
    label: p.label,
    value: run.params[p.key] ?? p.default,
    ratio: p.max > p.min ? ((run.params[p.key] ?? p.default) - p.min) / (p.max - p.min) : 0.5,
    unit: p.unit,
  }));

  const links = viz?.links ?? [];

  return (
    <div className="gx-diagram">
      <div className="gx-diagram-cols">
        <div className="gx-diagram-col">
          <h5>Inputs & Parameters</h5>
          {paramNodes.length ? (
            paramNodes.map((p) => (
              <div key={p.id} className="gx-dnode gx-dnode-param">
                <div className="gx-dnode-head">
                  <b>{p.label}</b>
                  <code>
                    {Number(p.value.toFixed(3))}
                    {p.unit ? ` ${p.unit}` : ""}
                  </code>
                </div>
                <div className="gx-dnode-meter">
                  <span style={{ width: `${Math.round(p.ratio * 100)}%` }} />
                </div>
              </div>
            ))
          ) : (
            <p className="gx-muted">Autonomous system (no external parameters)</p>
          )}
        </div>

        <div className="gx-diagram-couplings">
          <h5>Causal Couplings</h5>
          {links.length ? (
            <ul>
              {links.map((link, idx) => (
                <li key={`${link.from}-${link.to}-${idx}`} className={`gx-coupling gx-coupling-${link.polarity}`}>
                  <code>{link.from}</code>
                  <span>{link.polarity === "positive" ? "──(+)──▶" : link.polarity === "negative" ? "──(−)──▶" : "──(∼)──▶"}</span>
                  <code>{link.to}</code>
                </li>
              ))}
            </ul>
          ) : (
            <p className="gx-muted">Direct evaluation along {run.spec.axis.label}</p>
          )}
        </div>

        <div className="gx-diagram-col">
          <h5>{run.spec.kind === "ode" ? "Dynamic State Stocks" : "Computed Outputs"}</h5>
          {liveReadouts.map((st) => (
            <div key={st.key} className="gx-dnode gx-dnode-state">
              <div className="gx-dnode-head">
                <b>
                  {st.label} <em>{st.trend}</em>
                </b>
                <code>
                  {Number(st.value.toFixed(4))}
                  {st.unit ? ` ${st.unit}` : ""}
                </code>
              </div>
              <div className="gx-dnode-meter">
                <span style={{ width: `${Math.round(st.ratio * 100)}%`, background: st.color }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SensitivityView({ sensitivity }: { sensitivity: ParameterSensitivity[] }) {
  const maxSwing = Math.max(1e-6, ...sensitivity.map((s) => s.maxOutputSwing));
  return (
    <div className="gx-sens-list">
      {sensitivity.map((item) => {
        const pct = Math.min(100, Math.max(3, Math.round((item.maxOutputSwing / maxSwing) * 100)));
        const primary = item.effects[0];
        return (
          <div key={item.key} className="gx-sens-row">
            <div className="gx-sens-head">
              <b>
                {item.label} <small>({item.min} → {item.max}{item.unit ? ` ${item.unit}` : ""})</small>
              </b>
              <div className="gx-sens-badges">
                {primary && (
                  <Badge tone={primary.polarity === "positive" ? "good" : primary.polarity === "negative" ? "warn" : "neutral"}>
                    {primary.polarity}
                  </Badge>
                )}
                <Badge tone={item.boundarySafe ? "good" : "bad"}>
                  {item.boundarySafe ? "extremes safe" : "boundary warning"}
                </Badge>
              </div>
            </div>
            <div className="gx-sens-bar">
              <span style={{ width: `${pct}%` }} />
            </div>
            {primary && (
              <small className="gx-muted">
                {primary.series} final value: {primary.atMin} (at min) → {primary.atDefault} (default) → {primary.atMax} (at max)
              </small>
            )}
          </div>
        );
      })}
    </div>
  );
}
