import { ExprError, evaluate, identifiersOf, parseExpression, type Node } from "@/lib/expr";
import type {
  SimConstraint,
  SimExperimentConfig,
  SimSpec,
  SimSpecSeries as SimSeriesSpec,
  SimSpecVariable as SimVariable,
} from "@/lib/types";

export type { SimSpec, SimSeriesSpec, SimVariable, SimExperimentConfig, SimConstraint };

export type SimPoint = { x: number; y: number };

export type SimRunResult = {
  spec: SimSpec;
  params: Record<string, number>;
  series: { key: string; label: string; unit?: string; points: SimPoint[] }[];
  metrics: { label: string; value: string }[];
  warnings: string[];
};

export type ParameterSensitivity = {
  key: string;
  label: string;
  unit?: string;
  min: number;
  max: number;
  referencedIn: string[];
  maxOutputSwing: number;
  effects: { series: string; atMin: number; atDefault: number; atMax: number; polarity: "positive" | "negative" | "nonlinear" | "flat" }[];
  boundarySafe: boolean;
  boundaryErrors: string[];
};

const MAX_PARAMETERS = 10;
const MAX_STATE = 8;
const MAX_SERIES = 6;
const MIN_SAMPLES = 12;
const MAX_SAMPLES = 600;
const MAX_ABS = 1e9;

const RESERVED_FUNCTIONS = new Set([
  "sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh",
  "exp", "ln", "log", "log10", "sqrt", "abs", "floor", "ceil",
  "round", "sign", "min", "max", "pow", "mod", "clamp", "logistic",
  "pi", "tau",
]);

const RESERVED_CONSTANTS_AND_AXES = new Set([...RESERVED_FUNCTIONS, "e", "t", "x"]);

const num = (value: unknown, fallback: number, min: number, max: number) => {
  const parsed = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, parsed));
};

const str = (value: unknown, fallback = "", max = 1200) =>
  typeof value === "string" ? value.trim().slice(0, max) : fallback;

export const cleanKey = (value: string, index = 0, axisSymbol: "x" | "t" = "t") => {
  const key = value
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
  return key && /^[a-z_]/.test(key) && !RESERVED_FUNCTIONS.has(key) && key !== axisSymbol ? key : `v${index + 1}`;
};

function toVariable(raw: unknown, index: number, fallbackDefault = 1, axisSymbol: "x" | "t" = "t"): SimVariable | null {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw as Record<string, unknown>;
  const rawName = str(entry.key) || str(entry.label) || `v${index + 1}`;
  const key = cleanKey(rawName, index, axisSymbol);
  const min = num(entry.min, 0, -1e6, 1e6);
  const maxRaw = num(entry.max, Math.max(10, min + 10), -1e6, 1e6);
  const max = maxRaw > min ? maxRaw : min + 10;
  const fallback = Math.min(max, Math.max(min, typeof entry.default === "number" && Number.isFinite(entry.default) ? entry.default : fallbackDefault));
  return {
    key,
    label: str(entry.label) || rawName,
    min,
    max,
    step: num(entry.step, Number(((max - min) / 100).toPrecision(3)) || 0.1, 0.0001, 1e6),
    default: fallback,
    unit: str(entry.unit, "", 20) || undefined,
  };
}

function toConstraint(raw: unknown): SimConstraint | null {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw as Record<string, unknown>;
  const target = str(entry.target, "", 40).toLowerCase();
  if (!target) return null;
  return {
    target,
    nonNegative: entry.nonNegative === true,
    min: typeof entry.min === "number" && Number.isFinite(entry.min) ? entry.min : undefined,
    max: typeof entry.max === "number" && Number.isFinite(entry.max) ? entry.max : undefined,
    note: str(entry.note, "", 200) || undefined,
  };
}

export function normalizeSpec(raw: unknown, request: string): SimSpec {
  const data = (raw ?? {}) as Record<string, unknown>;
  const axisRaw = (data.axis ?? {}) as Record<string, unknown>;
  const kind: "function" | "ode" = data.kind === "ode" ? "ode" : "function";
  const axisSym: "x" | "t" = kind === "ode" ? "t" : "x";

  const parameters = Array.isArray(data.parameters)
    ? data.parameters.map((entry, index) => toVariable(entry, index, 1, axisSym)).filter((entry): entry is SimVariable => Boolean(entry)).slice(0, MAX_PARAMETERS)
    : [];
  const state = Array.isArray(data.state)
    ? data.state.map((entry, index) => toVariable(entry, index, 1, axisSym)).filter((entry): entry is SimVariable => Boolean(entry)).slice(0, MAX_STATE)
    : [];

  // De-duplicate variable keys across state and parameters (state keys keep priority).
  const seen = new Set<string>();
  for (const variable of [...state, ...parameters]) {
    let key = variable.key;
    let suffix = 2;
    while (seen.has(key)) key = `${variable.key}_${suffix++}`;
    seen.add(key);
    variable.key = key;
  }

  const stateKeys = state.map((entry) => entry.key);
  const rawSeries = Array.isArray(data.series) ? data.series : [];
  const series: SimSeriesSpec[] = rawSeries
    .flatMap((entry, index): SimSeriesSpec[] => {
      if (!entry || typeof entry !== "object") return [];
      const item = entry as Record<string, unknown>;
      const expression = str(item.expression, "", 500);
      if (!expression) return [];
      const label = str(item.label) || str(item.key) || (kind === "ode" && state[index] ? state[index].label : `Series ${index + 1}`);
      let resolvedKey = str(item.key).toLowerCase();
      if (kind === "ode") {
        const cleanedLabel = label.toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/^_+|_+$/g, "");
        if (stateKeys.includes(resolvedKey)) {
          /* exact match */
        } else if (stateKeys.includes(cleanedLabel)) {
          resolvedKey = cleanedLabel;
        } else if (state[index]) {
          resolvedKey = state[index].key;
        } else {
          resolvedKey = cleanedLabel || `s${index + 1}`;
        }
      } else {
        resolvedKey = resolvedKey || cleanKey(label, index);
      }
      return [{ key: resolvedKey, label, expression, unit: str(item.unit, "", 20) || undefined }];
    })
    .slice(0, MAX_SERIES);

  const constraints = Array.isArray(data.constraints)
    ? data.constraints.map(toConstraint).filter((entry): entry is SimConstraint => Boolean(entry)).slice(0, 12)
    : [];

  const axisMin = num(axisRaw.min, 0, -1e6, 1e6);
  const axisMaxCandidate = num(axisRaw.max, kind === "ode" ? 20 : 10, -1e6, 1e6);
  const axisMax = axisMaxCandidate > axisMin ? axisMaxCandidate : axisMin + 10;

  return {
    version: typeof data.version === "number" && data.version >= 1 ? Math.floor(data.version) : 1,
    title: str(data.title, "Untitled simulation", 120),
    request,
    domain: str(data.domain, "custom", 60),
    summary: str(data.summary, "", 800),
    kind,
    axis: {
      label: str(axisRaw.label, kind === "ode" ? "time" : "x", 40),
      min: axisMin,
      max: axisMax,
      samples: Math.round(num(axisRaw.samples, 220, MIN_SAMPLES, MAX_SAMPLES)),
    },
    parameters,
    state,
    series,
    constraints,
    explanation: str(data.explanation, "", 3000),
    assumptions: Array.isArray(data.assumptions)
      ? data.assumptions.filter((entry): entry is string => typeof entry === "string").slice(0, 10).map((entry) => entry.slice(0, 300))
      : [],
    limitations: Array.isArray(data.limitations)
      ? data.limitations.filter((entry): entry is string => typeof entry === "string").slice(0, 10).map((entry) => entry.slice(0, 300))
      : [],
    unsupported: data.unsupported === true,
    unsupportedReason: str(data.unsupportedReason, "", 800),
  };
}

export type Validation = { ok: true; spec: SimSpec; compiled: Record<string, Node> } | { ok: false; errors: string[] };

/** Validates structure, identifiers and baseline numerical health before anything is stored. */
export function validateSpec(spec: SimSpec): Validation {
  const errors: string[] = [];
  if (spec.unsupported) return { ok: false, errors: [spec.unsupportedReason || "The requested system could not be modelled reliably."] };
  if (!spec.series.length) errors.push("The specification contains no output series.");
  if (spec.kind === "ode" && !spec.state.length) errors.push("An ODE model needs at least one state variable.");
  if (spec.axis.max <= spec.axis.min) errors.push("The axis range is empty.");

  const paramKeys = spec.parameters.map((entry) => entry.key);
  const stateKeys = spec.state.map((entry) => entry.key);
  if (new Set([...paramKeys, ...stateKeys]).size !== paramKeys.length + stateKeys.length) {
    errors.push("Parameter and state variable keys must be unique.");
  }

  if (spec.kind === "ode") {
    for (const st of spec.state) {
      const hasDerivative = spec.series.some((s) => (s.key ?? cleanKey(s.label)) === st.key);
      if (!hasDerivative) {
        errors.push(`State variable "${st.key}" is missing a derivative equation in series.`);
      }
    }
  }

  const allowed = spec.kind === "ode" ? [...paramKeys, ...stateKeys, "t"] : [...paramKeys, "x"];
  const compiled: Record<string, Node> = {};

  for (let i = 0; i < spec.series.length; i += 1) {
    const series = spec.series[i];
    const seriesKey = series.key ?? cleanKey(series.label, i);
    try {
      const node = parseExpression(series.expression, allowed);
      const used = [...identifiersOf(node)];
      if (spec.kind === "ode" && !used.some((name) => stateKeys.includes(name) || name === "t")) {
        // Constant nonzero derivative (e.g. dv/dt = -g) is valid in coupled systems when parameters/constants drive a state!
        // Only reject if there is a single state variable and zero state/time/parameter dynamics or completely disconnected.
        if (spec.state.length === 1 && used.length === 0 && node.type === "number" && node.value === 0) {
          errors.push(`"${series.label}" has a trivial zero derivative with no dynamics.`);
        }
      }
      compiled[seriesKey] = node;
    } catch (error) {
      errors.push(`${series.label}: ${error instanceof ExprError ? error.message : "invalid expression"}`);
    }
  }

  if (errors.length) return { ok: false, errors };

  try {
    const probe = runValidated(spec, compiled, {});
    if (!probe.series.some((entry) => entry.points.length >= 2)) errors.push("The model produced no usable trajectory.");
    if (probe.warnings.length) errors.push(...probe.warnings.slice(0, 2));
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "The model could not be computed.");
  }

  if (errors.length) return { ok: false, errors };
  return { ok: true, spec, compiled };
}

function scopeFor(spec: SimSpec, params: Record<string, number>): Record<string, number> {
  const scope: Record<string, number> = {};
  for (const variable of spec.parameters) {
    const value = typeof params[variable.key] === "number" && Number.isFinite(params[variable.key]) ? params[variable.key] : variable.default;
    scope[variable.key] = Math.min(variable.max, Math.max(variable.min, value));
  }
  return scope;
}

const round = (value: number, digits = 4) => Number(value.toFixed(digits));

/** Runs a validated specification. Pure deterministic computation — no AI, no dynamic code. */
export function runValidated(spec: SimSpec, compiled: Record<string, Node>, override: Record<string, number>): SimRunResult {
  const params = scopeFor(spec, override);
  const warnings: string[] = [];

  if (spec.kind === "function") {
    const points = spec.series.map((series, idx) => ({
      key: series.key ?? cleanKey(series.label, idx),
      label: series.label,
      unit: series.unit,
      points: [] as SimPoint[],
    }));
    const steps = spec.axis.samples;
    for (let index = 0; index <= steps; index += 1) {
      const x = spec.axis.min + ((spec.axis.max - spec.axis.min) * index) / steps;
      const scope = { ...params, x };
      for (const item of points) {
        const y = evaluate(compiled[item.key], scope);
        if (!Number.isFinite(y) || Math.abs(y) > MAX_ABS) {
          warnings.push(`"${item.label}" becomes non-finite or unbounded near ${spec.axis.label} = ${round(x, 3)}.`);
          break;
        }
        item.points.push({ x: round(x), y: round(y, 5) });
      }
      if (warnings.length) break;
    }
    return { spec, params, series: points, metrics: buildMetrics(points), warnings };
  }

  // ODE system integrated deterministically with 4th-order Runge-Kutta (RK4)
  const points = spec.state.map((st) => {
    const matchingSeries = spec.series.find((s) => (s.key ?? cleanKey(s.label)) === st.key);
    return {
      key: st.key,
      label: matchingSeries?.label ?? st.label,
      unit: matchingSeries?.unit ?? st.unit,
      points: [] as SimPoint[],
    };
  });

  const steps = spec.axis.samples;
  const span = spec.axis.max - spec.axis.min;
  const dt = span / steps;
  const values: Record<string, number> = {};
  for (const variable of spec.state) {
    const customInit = override[variable.key];
    values[variable.key] =
      typeof customInit === "number" && Number.isFinite(customInit)
        ? Math.min(variable.max, Math.max(variable.min, customInit))
        : variable.default;
  }

  for (const item of points) {
    item.points.push({ x: round(spec.axis.min), y: round(values[item.key] ?? 0, 5) });
  }

  const derivative = (state: Record<string, number>, t: number) => {
    const scope: Record<string, number> = { ...params, ...state, t };
    const result: Record<string, number> = {};
    for (const variable of spec.state) {
      const node = compiled[variable.key];
      result[variable.key] = node ? evaluate(node, scope) : 0;
    }
    return result;
  };

  for (let step = 1; step <= steps; step += 1) {
    const t = spec.axis.min + (step - 1) * dt;
    const k1 = derivative(values, t);
    const s2 = Object.fromEntries(spec.state.map((v) => [v.key, values[v.key] + (dt / 2) * k1[v.key]]));
    const k2 = derivative(s2, t + dt / 2);
    const s3 = Object.fromEntries(spec.state.map((v) => [v.key, values[v.key] + (dt / 2) * k2[v.key]]));
    const k3 = derivative(s3, t + dt / 2);
    const s4 = Object.fromEntries(spec.state.map((v) => [v.key, values[v.key] + dt * k3[v.key]]));
    const k4 = derivative(s4, t + dt);

    for (const variable of spec.state) {
      const next = values[variable.key] + (dt / 6) * (k1[variable.key] + 2 * k2[variable.key] + 2 * k3[variable.key] + k4[variable.key]);
      if (!Number.isFinite(next) || Math.abs(next) > MAX_ABS) {
        throw new Error(`The model diverges near ${spec.axis.label} = ${round(t, 3)}. Reduce the step size, shorten the range, or tighten parameter bounds.`);
      }
      values[variable.key] = next;
    }

    const x = spec.axis.min + step * dt;
    for (const item of points) {
      item.points.push({ x: round(x), y: round(values[item.key] ?? 0, 5) });
    }
  }

  return { spec, params, series: points, metrics: buildMetrics(points), warnings };
}

function buildMetrics(points: { label: string; unit?: string; points: SimPoint[] }[]): { label: string; value: string }[] {
  const metrics: { label: string; value: string }[] = [];
  for (const series of points) {
    const ys = series.points.map((point) => point.y);
    if (!ys.length) continue;
    const formatted = (value: number) => `${round(value, 3)}${series.unit ? ` ${series.unit}` : ""}`;
    metrics.push({ label: `${series.label} initial`, value: formatted(ys[0]) });
    metrics.push({ label: `${series.label} final`, value: formatted(ys[ys.length - 1]) });
    metrics.push({ label: `${series.label} peak`, value: formatted(Math.max(...ys)) });
    metrics.push({ label: `${series.label} min`, value: formatted(Math.min(...ys)) });
  }
  return metrics.slice(0, 12);
}

export function compileAndRun(spec: SimSpec, override: Record<string, number>): SimRunResult {
  const validation = validateSpec(spec);
  if (!validation.ok) throw new Error(validation.errors.join(" "));
  return runValidated(validation.spec, validation.compiled, override);
}

export function defaultParams(spec: SimSpec): Record<string, number> {
  return Object.fromEntries(spec.parameters.map((variable) => [variable.key, variable.default]));
}

/**
 * Deterministically sweeps every declared parameter across its [min, default, max]
 * (plus 0 when 0 lies inside [min, max]) to check sensitivity, causal polarity
 * and boundary stability. Used by Verification Agent, Visualization Designer and Learning Q&A.
 */
export function computeParameterSensitivity(spec: SimSpec, baseOverride: Record<string, number> = {}): ParameterSensitivity[] {
  const validation = validateSpec(spec);
  if (!validation.ok) return [];
  const baseRun = runValidated(validation.spec, validation.compiled, baseOverride);
  const baseParams = baseRun.params;

  const allowed = spec.kind === "ode"
    ? [...spec.parameters.map((p) => p.key), ...spec.state.map((s) => s.key), "t"]
    : [...spec.parameters.map((p) => p.key), "x"];

  const usedBySeries = new Map<string, Set<string>>();
  for (let i = 0; i < spec.series.length; i += 1) {
    const s = spec.series[i];
    const key = s.key ?? cleanKey(s.label, i);
    try {
      usedBySeries.set(key, identifiersOf(parseExpression(s.expression, allowed)));
    } catch {
      usedBySeries.set(key, new Set());
    }
  }

  return spec.parameters.map((param) => {
    const referencedIn: string[] = [];
    for (const [seriesKey, idents] of usedBySeries.entries()) {
      if (idents.has(param.key)) referencedIn.push(seriesKey);
    }

    const boundaryErrors: string[] = [];
    let minRun: SimRunResult | null = null;
    let maxRun: SimRunResult | null = null;

    try {
      minRun = runValidated(validation.spec, validation.compiled, { ...baseParams, [param.key]: param.min });
      if (minRun.warnings.length) boundaryErrors.push(`At ${param.key}=${param.min}: ${minRun.warnings[0]}`);
    } catch (err) {
      boundaryErrors.push(`At ${param.key}=${param.min}: ${(err as Error).message}`);
    }

    try {
      maxRun = runValidated(validation.spec, validation.compiled, { ...baseParams, [param.key]: param.max });
      if (maxRun.warnings.length) boundaryErrors.push(`At ${param.key}=${param.max}: ${maxRun.warnings[0]}`);
    } catch (err) {
      boundaryErrors.push(`At ${param.key}=${param.max}: ${(err as Error).message}`);
    }

    if (param.min <= 0 && param.max >= 0) {
      try {
        const zeroRun = runValidated(validation.spec, validation.compiled, { ...baseParams, [param.key]: 0 });
        if (zeroRun.warnings.length) boundaryErrors.push(`At ${param.key}=0: ${zeroRun.warnings[0]}`);
      } catch (err) {
        boundaryErrors.push(`At ${param.key}=0: ${(err as Error).message}`);
      }
    }

    let maxOutputSwing = 0;
    const effects = baseRun.series.map((baseSeries, idx) => {
      const defEnd = baseSeries.points[baseSeries.points.length - 1]?.y ?? 0;
      const minEnd = minRun?.series[idx]?.points[minRun.series[idx].points.length - 1]?.y ?? defEnd;
      const maxEnd = maxRun?.series[idx]?.points[maxRun.series[idx].points.length - 1]?.y ?? defEnd;
      const defPeak = Math.max(...baseSeries.points.map((p) => p.y));
      const minPeak = minRun?.series[idx]?.points.length ? Math.max(...minRun.series[idx].points.map((p) => p.y)) : defPeak;
      const maxPeak = maxRun?.series[idx]?.points.length ? Math.max(...maxRun.series[idx].points.map((p) => p.y)) : defPeak;

      const endDelta = maxEnd - minEnd;
      const peakDelta = maxPeak - minPeak;
      const swing = Math.max(Math.abs(endDelta), Math.abs(peakDelta), Math.abs(maxEnd - defEnd), Math.abs(minEnd - defEnd));
      if (swing > maxOutputSwing) maxOutputSwing = swing;

      let polarity: "positive" | "negative" | "nonlinear" | "flat" = "flat";
      if (swing > 1e-6) {
        const d1 = defEnd - minEnd;
        const d2 = maxEnd - defEnd;
        if (d1 >= -1e-6 && d2 >= -1e-6 && endDelta > 1e-6) polarity = "positive";
        else if (d1 <= 1e-6 && d2 <= 1e-6 && endDelta < -1e-6) polarity = "negative";
        else if (Math.abs(peakDelta) > 1e-6 && Math.abs(endDelta) <= 1e-6) polarity = peakDelta > 0 ? "positive" : "negative";
        else polarity = "nonlinear";
      }

      return {
        series: baseSeries.label,
        atMin: round(minEnd, 4),
        atDefault: round(defEnd, 4),
        atMax: round(maxEnd, 4),
        polarity,
      };
    });

    return {
      key: param.key,
      label: param.label,
      unit: param.unit,
      min: param.min,
      max: param.max,
      referencedIn,
      maxOutputSwing: round(maxOutputSwing, 4),
      effects,
      boundarySafe: boundaryErrors.length === 0,
      boundaryErrors,
    };
  });
}

/** Trims trailing natural language from a captured expression. */
function trimExpression(raw: string): string {
  const connective = raw.search(
    /\s+(?:for|with|where|when|while|and|then|to|over|from|starting|initial|assume|assuming|use|using|so that|such that|as|showing|demonstrating|representing|against|across|subject)\b/i,
  );
  const cut = connective > 0 ? raw.slice(0, connective) : raw;
  return cut.replace(/[\s,]+$/, "").trim();
}

/**
 * Extracts explicit single or coupled multi-equation mathematical relationships,
 * initial conditions, parameter assignments and constraints supplied directly in
 * the user's request. Never invents equations when none are supplied.
 */
export function parseUserRelationships(request: string): SimSpec | null {
  const odeMatches = [
    ...request.matchAll(/(?:d\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\/\s*d\s*([a-zA-Z_]+)|([a-zA-Z_][a-zA-Z0-9_]*)\s*')\s*=\s*([^.;\n]+)/g),
  ];
  const fnMatches = [
    ...request.matchAll(/([a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\)\s*=\s*([^.;\n]+)/g),
  ].filter((m) => !/^\d+(\.\d+)?$/.test(m[2])); // Exclude initial conditions like N(0) = 10

  // Parse inline initial conditions like N(0) = 10 or x_0 = 5
  const initValues = new Map<string, number>();
  for (const m of request.matchAll(/([a-zA-Z_][a-zA-Z0-9_]*)\s*\(\s*0\s*\)\s*=\s*(-?\d+(?:\.\d+)?)/g)) {
    initValues.set(m[1].toLowerCase(), Number(m[2]));
  }

  // Parse inline scalar assignments like r = 0.4, K = 100
  const scalarDefaults = new Map<string, number>();
  for (const m of request.matchAll(/\b([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(-?\d+(?:\.\d+)?)\b/g)) {
    scalarDefaults.set(m[1].toLowerCase(), Number(m[2]));
  }

  // Parse inline parameter ranges like r in [0.1, 2]
  const paramRanges = new Map<string, [number, number]>();
  for (const m of request.matchAll(/\b([a-zA-Z_][a-zA-Z0-9_]*)\s+in\s*\[\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\]/gi)) {
    const lo = Number(m[2]);
    const hi = Number(m[3]);
    if (hi > lo) paramRanges.set(m[1].toLowerCase(), [lo, hi]);
  }

  // Parse inline constraints like N >= 0 or price >= 0
  const constraints: SimConstraint[] = [];
  for (const m of request.matchAll(/\b([a-zA-Z_][a-zA-Z0-9_]*)\s*>=\s*(-?\d+(?:\.\d+)?)/g)) {
    const val = Number(m[2]);
    constraints.push({
      target: m[1].toLowerCase(),
      nonNegative: val === 0,
      min: val,
      note: `${m[1]} >= ${val} (from request)`,
    });
  }

  // Parse axis range like "t from 0 to 50" or "x from -5 to 5"
  const rangeMatch = request.match(/\b([a-zA-Z_]+)\s+from\s+(-?\d+(?:\.\d+)?)\s+to\s+(-?\d+(?:\.\d+)?)/i);

  if (odeMatches.length > 0) {
    const eqs = odeMatches.map((m, idx) => {
      const rawName = m[1] ?? m[3];
      const key = cleanKey(rawName, idx, "t");
      return { rawName, key, axisVar: (m[2] || "time").toLowerCase(), expression: trimExpression(m[4]) };
    });
    const stateKeySet = new Set(eqs.map((e) => e.key));
    const allExpressions = eqs.map((e) => e.expression).join(" ");
    const identifiers = [...(allExpressions.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) ?? [])].map((s) => s.toLowerCase());
    const odeReserved = new Set([...RESERVED_FUNCTIONS, "e", "t"]);
    const extraKeys = [...new Set(identifiers)].filter((name) => !odeReserved.has(name) && !stateKeySet.has(name));

    const parameters = extraKeys.map((key, index) => {
      const clean = cleanKey(key, index);
      const writtenUpper = new RegExp(`\\b${key.toUpperCase()}\\b`).test(allExpressions);
      const explicitDef = scalarDefaults.get(key);
      const def = explicitDef ?? (writtenUpper ? 10 : 1);
      const explicitRange = paramRanges.get(key);
      // Check if parameter appears directly after '/' as denominator
      const inDenominator = new RegExp(`/\\s*${key}\\b`, "i").test(allExpressions);
      const min = explicitRange ? explicitRange[0] : inDenominator && def > 0 ? Math.max(0.1, Number((def * 0.1).toFixed(3))) : def >= 0 ? 0 : def * 4;
      const max = explicitRange ? explicitRange[1] : Math.max(def * 4, def + 10);
      return {
        key: clean,
        label: key.length === 1 && writtenUpper ? key.toUpperCase() : key,
        min,
        max,
        step: Number(((max - min) / 100).toPrecision(2)) || 0.05,
        default: def,
      };
    });

    const state = eqs.map((eq) => {
      const init = initValues.get(eq.key) ?? scalarDefaults.get(`${eq.key}0`) ?? 1;
      return {
        key: eq.key,
        label: eq.rawName,
        min: -1e6,
        max: 1e6,
        step: 0.1,
        default: init,
      };
    });

    const axisMin = rangeMatch ? Number(rangeMatch[2]) : 0;
    const axisMax = rangeMatch && Number(rangeMatch[3]) > axisMin ? Number(rangeMatch[3]) : 20;

    return normalizeSpec(
      {
        title: eqs.length > 1 ? `Coupled system (${eqs.map((e) => e.rawName).join(", ")})` : `Model of ${eqs[0].rawName}`,
        domain: "user-supplied differential model",
        summary: `Deterministic RK4 model of ${eqs.map((e) => `d${e.rawName}/dt = ${e.expression}`).join("; ")}.`,
        kind: "ode",
        axis: { label: rangeMatch?.[1] || "time", min: axisMin, max: axisMax, samples: 240 },
        parameters,
        state,
        series: eqs.map((eq) => ({ key: eq.key, label: eq.rawName, expression: eq.expression })),
        constraints,
        explanation: `Integrated deterministically with 4th-order Runge-Kutta (RK4) from the exact equations in your request.`,
        assumptions: [
          ...state.map((s) => `Initial state ${s.label}(0) = ${s.default}.`),
          "Only the explicitly stated relationships are modelled; no unverified terms were added.",
        ],
        limitations: [
          "Behaviour outside the stated equations is not modelled.",
          "Parameter ranges without explicit domain bounds use safe numerical defaults.",
        ],
      },
      request,
    );
  }

  if (fnMatches.length > 0) {
    const fns = fnMatches.map((m, idx) => ({
      rawName: m[1],
      key: cleanKey(m[1], idx),
      inputVar: m[2].toLowerCase(),
      expression: trimExpression(m[3]),
    }));
    const inputSymbol = fns[0].inputVar;
    // Normalize the independent variable to `x` inside expressions if user wrote e.g. f(p) = a - b*p
    const normalizedFns = fns.map((fn) => ({
      ...fn,
      expression: fn.inputVar !== "x" ? fn.expression.replace(new RegExp(`\\b${fn.inputVar}\\b`, "gi"), "x") : fn.expression,
    }));
    const allExpressions = normalizedFns.map((f) => f.expression).join(" ");
    const identifiers = [...(allExpressions.match(/[a-zA-Z_][a-zA-Z0-9_]*/g) ?? [])].map((s) => s.toLowerCase());
    const fnKeys = new Set(normalizedFns.map((f) => f.key));
    const extraKeys = [...new Set(identifiers)].filter((name) => !RESERVED_CONSTANTS_AND_AXES.has(name) && !fnKeys.has(name));

    const parameters = extraKeys.map((key, index) => {
      const clean = cleanKey(key, index);
      const writtenUpper = new RegExp(`\\b${key.toUpperCase()}\\b`).test(allExpressions);
      const explicitDef = scalarDefaults.get(key);
      const def = explicitDef ?? (writtenUpper ? 10 : 1);
      const explicitRange = paramRanges.get(key);
      const inDenominator = new RegExp(`/\\s*${key}\\b`, "i").test(allExpressions);
      const min = explicitRange ? explicitRange[0] : inDenominator && def > 0 ? Math.max(0.1, Number((def * 0.1).toFixed(3))) : -20;
      const max = explicitRange ? explicitRange[1] : Math.max(20, def * 4);
      return {
        key: clean,
        label: key.length === 1 && writtenUpper ? key.toUpperCase() : key,
        min,
        max,
        step: Number(((max - min) / 100).toPrecision(2)) || 0.1,
        default: def,
      };
    });

    const axisMin = rangeMatch ? Number(rangeMatch[2]) : -10;
    const axisMax = rangeMatch && Number(rangeMatch[3]) > axisMin ? Number(rangeMatch[3]) : 10;

    return normalizeSpec(
      {
        title: normalizedFns.length > 1 ? `Functions (${normalizedFns.map((f) => f.rawName).join(", ")})` : `Model of ${normalizedFns[0].rawName}(${inputSymbol})`,
        domain: "user-supplied functional model",
        summary: `Evaluated deterministically across ${inputSymbol} ∈ [${axisMin}, ${axisMax}].`,
        kind: "function",
        axis: { label: inputSymbol, min: axisMin, max: axisMax, samples: 240 },
        parameters,
        state: [],
        series: normalizedFns.map((fn) => ({ key: fn.key, label: fn.rawName, expression: fn.expression })),
        constraints,
        explanation: "Evaluated directly from your mathematical expressions; no unverified terms were added.",
        assumptions: ["Parameters default to user-specified or neutral values until adjusted."],
        limitations: ["Singularities or undefined points along the axis are flagged rather than smoothed over."],
      },
      request,
    );
  }

  return null;
}
