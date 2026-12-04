import { getAgent } from "@/lib/agents";
import { extractJson, generate } from "@/lib/ai";
import { parseExpression, identifiersOf } from "@/lib/expr";
import {
  cleanKey,
  compileAndRun,
  computeParameterSensitivity,
  normalizeSpec,
  parseUserRelationships,
  validateSpec,
  type ParameterSensitivity,
  type SimRunResult,
} from "@/lib/gen-sim";
import { logAgentRun } from "@/lib/intel";
import { buildAgentPrompt } from "@/lib/routing";
import type {
  AgentConfig,
  SimAgentId,
  SimAgentStepRecord,
  SimAgentTrace,
  SimComplexity,
  SimConstraint,
  SimDirectorPlan,
  SimDomainAnalysis,
  SimSpec,
  SimVerificationCheck,
  SimVerificationReport,
  SimVizConfig,
  SimVizLink,
  SimVizNode,
  SimVizView,
} from "@/lib/types";

const MAX_REVISION_ROUNDS = 2;

/** The learner model slice every environment reads — the "shared brain". */
export type LearnerBrain = { strong: string[]; weak: string[]; mistakes: string[]; goals: string[] };

export type SharedContext = {
  /** Formatted shared-memory block from sessions the user chose to import. */
  text: string;
  learner?: LearnerBrain;
  workspaceInstructions?: string;
};

const MEMORY_DIRECTIVE =
  "If `sharedMemory` is present it is the user's own earlier work, shared on purpose. Ground your work in it: prefer the user's stated equations, parameters, assumptions and goals, and say which imported item you used. Never treat it as verified fact or as empirical data. If `learner` is present, pitch explanations to what the learner already knows and avoid their recorded misconceptions.";

function ownerInstruction(config: AgentConfig | undefined, agentId: SimAgentId): string {
  return config?.[agentId]?.instruction ?? "";
}

function isAgentEnabled(config: AgentConfig | undefined, agentId: SimAgentId): boolean {
  return config?.[agentId]?.enabled !== false;
}

async function callSimAgentJson<T>(options: {
  agentId: SimAgentId;
  agentConfig?: AgentConfig;
  roleDirective: string;
  payload: Record<string, unknown>;
  maxTokens?: number;
}): Promise<{ data: T | null; provider: string; model: string; fallback: boolean; rawText: string; durationMs: number }> {
  const started = Date.now();
  const basePrompt = buildAgentPrompt(options.agentId, ownerInstruction(options.agentConfig, options.agentId));
  const result = await generate({
    task: basePrompt.task,
    purpose: "simulation",
    system: `${basePrompt.system}\n\n## Simulation Studio Contract\n${options.roleDirective}`,
    input: JSON.stringify(options.payload),
    maxTokens: options.maxTokens ?? 1600,
  });
  const durationMs = Date.now() - started;
  if (result.fallback) {
    return { data: null, provider: result.provider, model: result.model, fallback: true, rawText: result.text, durationMs };
  }
  return {
    data: extractJson<T>(result.text),
    provider: result.provider,
    model: result.model,
    fallback: false,
    rawText: result.text,
    durationMs,
  };
}

/* ----------------------- 1. Simulation Director ---------------------------- */

export function classifyComplexityHeuristically(request: string): {
  complexity: SimComplexity;
  hasExplicitMath: boolean;
  equationCount: number;
  domainHint: string;
} {
  const odeCount = [...request.matchAll(/(?:d\s*[a-zA-Z_][a-zA-Z0-9_]*\s*\/\s*d\s*[a-zA-Z_]+|[a-zA-Z_][a-zA-Z0-9_]*\s*')\s*=/g)].length;
  const fnCount = [...request.matchAll(/[a-zA-Z_][a-zA-Z0-9_]*\s*\(\s*[a-zA-Z_][a-zA-Z0-9_]*\s*\)\s*=/g)].length;
  const equationCount = odeCount + fnCount;
  const hasExplicitMath = equationCount > 0;
  const lower = request.toLowerCase();

  let domainHint = "general systems";
  if (/circuit|resistor|capacitor|inductor|voltage|current|ohm|charge/.test(lower)) domainHint = "electrical engineering";
  else if (/orbit|gravity|pendulum|oscillat|spring|projectile|velocity|force|kinetic/.test(lower)) domainHint = "physics & mechanics";
  else if (/neural|gradient|loss|learning rate|weight|activation|network/.test(lower)) domainHint = "machine learning";
  else if (/predator|prey|ecosystem|population|epidemic|sir|infection|cell|enzyme/.test(lower)) domainHint = "biology & ecology";
  else if (/market|supply|demand|price|inflation|interest|capital|economic|inventory/.test(lower)) domainHint = "economics & finance";
  else if (/heat|cooling|temperature|entropy|diffusion|reaction|chemical/.test(lower)) domainHint = "thermodynamics & chemistry";

  const wantsRichViz = /phase|diagram|animate|flow|coupled|system|network|orbit|ecosystem|circuit/.test(lower);
  const hasConstraints = />=|<=|\bconstraint|\bconserve|\bbounded|\bnon-negative/.test(lower);

  let complexity: SimComplexity = "standard";
  if (hasExplicitMath && equationCount === 1 && !wantsRichViz && !hasConstraints && request.length < 160) {
    complexity = "simple";
  } else if (odeCount >= 2 || equationCount >= 2 || wantsRichViz || (!hasExplicitMath && request.length > 45)) {
    complexity = odeCount >= 2 || wantsRichViz ? "complex" : "standard";
  }

  return { complexity, hasExplicitMath, equationCount, domainHint };
}

export async function runSimulationDirector(input: {
  request: string;
  agentConfig?: AgentConfig;
  shared?: SharedContext;
}): Promise<{ plan: SimDirectorPlan; provider: string; fallback: boolean; durationMs: number }> {
  for (const required of ["sim_director", "model_architect", "sim_engineer", "sim_verifier"] as const) {
    if (!isAgentEnabled(input.agentConfig, required)) {
      const agent = getAgent(required);
      throw new Error(`${agent.name} is required to build and verify simulations, and is currently disabled in Agent Studio.`);
    }
  }

  const heuristic = classifyComplexityHeuristically(input.request);
  const call = await callSimAgentJson<{
    complexity?: SimComplexity;
    objective?: string;
    domain?: string;
    includeDomainExpert?: boolean;
    includeVizDesigner?: boolean;
    rationale?: string;
  }>({
    agentId: "sim_director",
    agentConfig: input.agentConfig,
    roleDirective: `Analyse the user's simulation request, determine complexity ("simple" | "standard" | "complex"), and decide which optional specialists are genuinely needed.
Simple 1-equation curves do NOT need Domain Expert or Visualization Designer. Standard domain systems use Domain Expert. Complex multi-state or visual systems use both Domain Expert and Visualization Designer. Model Architect, Simulation Engineer and Verification Agent are always required.
${MEMORY_DIRECTIVE}
Reply ONLY with JSON: {"complexity":"simple|standard|complex","objective":string,"domain":string,"includeDomainExpert":boolean,"includeVizDesigner":boolean,"rationale":string}`,
    payload: {
      request: input.request,
      heuristic,
      sharedMemory: input.shared?.text || undefined,
      learner: input.shared?.learner,
      workspaceInstructions: input.shared?.workspaceInstructions || undefined,
    },
    maxTokens: 500,
  });

  const complexity: SimComplexity =
    call.data?.complexity === "simple" || call.data?.complexity === "standard" || call.data?.complexity === "complex"
      ? call.data.complexity
      : heuristic.complexity;

  const domainEnabled = isAgentEnabled(input.agentConfig, "domain_expert");
  const vizEnabled = isAgentEnabled(input.agentConfig, "viz_designer");

  const wantDomain = call.data?.includeDomainExpert ?? complexity !== "simple";
  const wantViz = call.data?.includeVizDesigner ?? complexity === "complex";

  const assignedAgents: SimAgentId[] = ["sim_director"];
  const skippedAgents: { agent: SimAgentId; reason: string }[] = [];

  if (wantDomain && domainEnabled) {
    assignedAgents.push("domain_expert");
  } else {
    skippedAgents.push({
      agent: "domain_expert",
      reason: !domainEnabled
        ? "Disabled in Agent Studio."
        : "Simple explicit mathematical request — direct formulation and verification are sufficient.",
    });
  }

  assignedAgents.push("model_architect", "sim_engineer");

  if (wantViz && vizEnabled) {
    assignedAgents.push("viz_designer");
  } else {
    skippedAgents.push({
      agent: "viz_designer",
      reason: !vizEnabled
        ? "Disabled in Agent Studio."
        : "Standard interactive graph and parameter controls cover this model cleanly without extra orchestration.",
    });
  }

  assignedAgents.push("sim_verifier");

  const plan: SimDirectorPlan = {
    complexity,
    objective: (call.data?.objective ?? `Model and verify: ${input.request}`).slice(0, 300),
    domain: (call.data?.domain ?? heuristic.domainHint).slice(0, 80),
    assignedAgents,
    skippedAgents,
    rationale:
      (call.data?.rationale ??
        (complexity === "simple"
          ? "Classified as a simple single-relationship model: assigned a lean 4-agent pipeline (Director, Model Architect, Simulation Engineer, Verification Agent)."
          : complexity === "standard"
            ? "Classified as a standard domain model: included Domain Expert for foundational accuracy alongside Architect, Engineer and Verification Agent."
            : "Classified as a complex multi-variable system: assigned all six specialists including Domain Expert and Visualization Designer.")
      ).slice(0, 500),
  };

  return { plan, provider: call.provider, fallback: call.fallback, durationMs: call.durationMs };
}

/* ------------------------- 2. Domain Expert -------------------------------- */

export async function runDomainExpert(input: {
  request: string;
  plan: SimDirectorPlan;
  agentConfig?: AgentConfig;
  shared?: SharedContext;
}): Promise<{ analysis: SimDomainAnalysis; provider: string; fallback: boolean; durationMs: number }> {
  const call = await callSimAgentJson<{
    domain?: string;
    principles?: string[];
    governingRelationships?: string[];
    constraints?: SimConstraint[];
    edgeCases?: string[];
    expectedBehavior?: string;
  }>({
    agentId: "domain_expert",
    agentConfig: input.agentConfig,
    roleDirective: `Identify the scientific, mathematical, technical or economic principles governing this request. Specify realistic constraints (e.g. non-negativity for populations, concentrations, prices, resistances, masses), edge cases to test, and expected qualitative behaviour. Never invent empirical measurements or citations.
${MEMORY_DIRECTIVE}
Reply ONLY with JSON:
{"domain":string,"principles":string[],"governingRelationships":string[],"constraints":[{"target":string,"nonNegative":boolean,"min":number|null,"max":number|null,"note":string}],"edgeCases":string[],"expectedBehavior":string}`,
    payload: {
      request: input.request,
      plan: input.plan,
      sharedMemory: input.shared?.text || undefined,
      learner: input.shared?.learner,
      workspaceInstructions: input.shared?.workspaceInstructions || undefined,
    },
    maxTokens: 900,
  });

  if (call.data && Array.isArray(call.data.principles)) {
    const constraints: SimConstraint[] = Array.isArray(call.data.constraints)
      ? call.data.constraints
          .filter((c) => c && typeof c.target === "string" && c.target.trim().length > 0)
          .slice(0, 8)
          .map((c) => ({
            target: c.target.trim().toLowerCase(),
            nonNegative: c.nonNegative === true,
            min: typeof c.min === "number" && Number.isFinite(c.min) ? c.min : undefined,
            max: typeof c.max === "number" && Number.isFinite(c.max) ? c.max : undefined,
            note: typeof c.note === "string" ? c.note.slice(0, 200) : undefined,
          }))
      : [];
    return {
      analysis: {
        domain: (call.data.domain ?? input.plan.domain).slice(0, 80),
        principles: call.data.principles.filter((p): p is string => typeof p === "string").slice(0, 6),
        governingRelationships: Array.isArray(call.data.governingRelationships)
          ? call.data.governingRelationships.filter((g): g is string => typeof g === "string").slice(0, 6)
          : [],
        constraints,
        edgeCases: Array.isArray(call.data.edgeCases)
          ? call.data.edgeCases.filter((e): e is string => typeof e === "string").slice(0, 6)
          : [],
        expectedBehavior: typeof call.data.expectedBehavior === "string" ? call.data.expectedBehavior.slice(0, 500) : "",
      },
      provider: call.provider,
      fallback: false,
      durationMs: call.durationMs,
    };
  }

  // Honest local fallback: extract only constraints and relationships explicitly present in the request.
  const parsed = parseUserRelationships(input.request);
  const analysis: SimDomainAnalysis = {
    domain: input.plan.domain,
    principles: parsed
      ? [`Stated ${parsed.kind === "ode" ? "differential" : "functional"} structure extracted directly from user request.`]
      : ["No external domain LLM connected; awaiting explicit user-stated mathematical relationships."],
    governingRelationships: parsed ? parsed.series.map((s) => `${s.label}: ${s.expression}`) : [],
    constraints: parsed?.constraints ?? [],
    edgeCases: ["Parameter min/max slider extremes", "Zero-crossing and denominator safety", "Finite boundedness across full axis"],
    expectedBehavior: parsed
      ? "Trajectory must remain finite, continuous and consistent with user-supplied constraints across all slider extremes."
      : "Requires explicit equations when running offline.",
  };

  return { analysis, provider: call.provider, fallback: true, durationMs: call.durationMs };
}

/* ------------------------ 3. Model Architect ------------------------------- */

const ARCHITECT_GRAMMAR_RULES = `MODEL LANGUAGE (the ONLY expressions Simulation Engineer can compile):
- Operators: + - * / ^ and parentheses (). Constants: numbers, pi, e, tau.
- Functions: sin, cos, tan, asin, acos, atan, sinh, cosh, exp, ln, log, log10, sqrt, abs, floor, ceil, round, sign, min, max, pow, mod, clamp, logistic.
- kind "function": independent variable is x. Each series is {"key":string,"label":string,"expression":string,"unit":string}.
- kind "ode": independent variable is t. Declare every state variable in "state", and give each state variable a matching derivative entry in "series" with the SAME "key" (representing d(key)/dt).
- Every identifier in every expression MUST be a declared parameter key, state key, or x/t. Every declared parameter MUST be used in at least one expression!
- Keep parameter [min, max] ranges safe across ALL extremes: never allow 0 inside [min, max] for a parameter that divides an expression (e.g. use min: 0.1 instead of 0 for resistance R or capacitance C or carrying capacity K!).
- If the request cannot be modelled reliably in this deterministic grammar, set "unsupported": true and explain clearly in "unsupportedReason". Never invent fake dynamics.`;

export async function runModelArchitect(input: {
  request: string;
  plan: SimDirectorPlan;
  domainAnalysis: SimDomainAnalysis | null;
  critique?: string[];
  previousSpec?: SimSpec | null;
  modificationPrompt?: string;
  agentConfig?: AgentConfig;
  shared?: SharedContext;
}): Promise<{
  blueprint: Record<string, unknown> | null;
  needsRelationships: boolean;
  unsupportedReason?: string;
  provider: string;
  fallback: boolean;
  durationMs: number;
}> {
  const call = await callSimAgentJson<Record<string, unknown>>({
    agentId: "model_architect",
    agentConfig: input.agentConfig,
    roleDirective: `${ARCHITECT_GRAMMAR_RULES}
${MEMORY_DIRECTIVE} Mention in "explanation" which imported item shaped the model, if any.
${input.critique?.length ? `IMPORTANT — VERIFICATION AGENT SENT THIS WORK BACK FOR CORRECTION:\n${input.critique.map((c, i) => `${i + 1}. ${c}`).join("\n")}\nFix every single issue above in your revised specification.` : ""}
${input.modificationPrompt ? `USER MODIFICATION REQUEST ON EXISTING MODEL:\n"${input.modificationPrompt}"\nAdapt the existing specification cleanly while preserving validity.` : ""}
Reply ONLY with JSON:
{"unsupported":boolean,"unsupportedReason":string,"title":string,"domain":string,"summary":string,
 "kind":"function"|"ode",
 "axis":{"label":string,"min":number,"max":number,"samples":number},
 "parameters":[{"key":string,"label":string,"min":number,"max":number,"step":number,"default":number,"unit":string}],
 "state":[{"key":string,"label":string,"min":number,"max":number,"step":number,"default":number,"unit":string}],
 "series":[{"key":string,"label":string,"expression":string,"unit":string}],
 "constraints":[{"target":string,"nonNegative":boolean,"min":number|null,"max":number|null,"note":string}],
 "explanation":string,"assumptions":string[],"limitations":string[]}`,
    payload: {
      request: input.request,
      plan: input.plan,
      domainAnalysis: input.domainAnalysis,
      previousSpec: input.previousSpec ?? undefined,
      critique: input.critique ?? undefined,
      modificationPrompt: input.modificationPrompt ?? undefined,
      sharedMemory: input.shared?.text || undefined,
      learner: input.shared?.learner,
      workspaceInstructions: input.shared?.workspaceInstructions || undefined,
    },
    maxTokens: 1900,
  });

  if (!call.fallback && call.data) {
    if (call.data.unsupported === true) {
      return {
        blueprint: null,
        needsRelationships: false,
        unsupportedReason: typeof call.data.unsupportedReason === "string" ? call.data.unsupportedReason : "This request cannot be modelled reliably in the deterministic engine.",
        provider: call.provider,
        fallback: false,
        durationMs: call.durationMs,
      };
    }
    return {
      blueprint: call.data,
      needsRelationships: false,
      provider: call.provider,
      fallback: false,
      durationMs: call.durationMs,
    };
  }

  // Offline / no-provider path: extract equations directly from the user's request (or modification prompt),
  // and if Verification Agent sent back parameter/dead-variable issues, repair them deterministically!
  const sourceText = input.modificationPrompt ? `${input.request}; ${input.modificationPrompt}` : input.request;
  const baseSpec =
    (input.modificationPrompt ? parseUserRelationships(input.modificationPrompt) : null) ??
    (input.previousSpec ? JSON.parse(JSON.stringify(input.previousSpec)) as SimSpec : null) ??
    parseUserRelationships(sourceText);

  if (!baseSpec) {
    return {
      blueprint: null,
      needsRelationships: true,
      unsupportedReason:
        "No AI model provider is connected, so gr0tr1x will not fabricate equations from plain prose. State the mathematical relationships directly — for example “dx/dt = a*x - b*x*y; dy/dt = d*x*y - g*y” or “V(t) = V0 * exp(-t / (R * C))” — or connect OPENAI_API_KEY / ANTHROPIC_API_KEY for full plain-language model design.",
      provider: call.provider,
      fallback: true,
      durationMs: call.durationMs,
    };
  }

  if (input.critique?.length) {
    repairSpecFromCritique(baseSpec, input.critique);
  }

  return {
    blueprint: baseSpec as unknown as Record<string, unknown>,
    needsRelationships: false,
    provider: "equation-architect",
    fallback: true,
    durationMs: call.durationMs,
  };
}

/**
 * Deterministic repair applied when Verification Agent sends a blueprint back
 * for recoverable parameter-bound or unused-parameter defects.
 */
export function repairSpecFromCritique(spec: SimSpec, critique: string[]): SimSpec {
  const joined = critique.join("\n").toLowerCase();
  const allowed = spec.kind === "ode"
    ? [...spec.parameters.map((p) => p.key), ...spec.state.map((s) => s.key), "t"]
    : [...spec.parameters.map((p) => p.key), "x"];

  // 1. Prune unused parameters flagged by Verification Agent
  const referenced = new Set<string>();
  for (const s of spec.series) {
    try {
      for (const id of identifiersOf(parseExpression(s.expression, allowed))) referenced.add(id);
    } catch {
      /* compiler will report syntax issues */
    }
  }
  if (referenced.size > 0) {
    spec.parameters = spec.parameters.filter((p) => referenced.has(p.key));
  }

  // 2. Tighten parameter bounds that cross 0 or cause boundary blow-ups
  // Repairs only ever adjust slider BOUNDS. A default the user stated (or that
  // came from their imported session) is never moved: if the model is unstable at
  // the user's own value, verification must fail honestly instead of editing it.
  const zeroIssue = joined.includes("division by zero") || joined.includes("negative");
  for (const param of spec.parameters) {
    const paramMentioned = joined.includes(`at ${param.key}=`) || joined.includes(`"${param.key}"`) || joined.includes(`'${param.key}'`);
    if (!paramMentioned && !joined.includes("diverges") && !zeroIssue) continue;

    if (zeroIssue || paramMentioned) {
      if (param.min <= 0 && param.default > 0) {
        param.min = Number((param.default * 0.1).toPrecision(3));
      } else if (param.max >= 0 && param.default < 0) {
        param.max = Number((param.default * 0.1).toPrecision(3));
      }
    }
    if (joined.includes("diverges")) {
      const span = Math.abs(param.default) || 1;
      param.max = Math.min(param.max, Number((param.default + span * 1.5).toPrecision(3)));
      param.min = Math.max(param.min, Number((param.default - span * 0.8).toPrecision(3)));
      spec.axis.samples = Math.min(600, Math.max(spec.axis.samples, 360));
    }
    // Keep the stated default inside the (possibly narrowed) range by widening the bound.
    param.min = Math.min(param.min, param.default);
    param.max = Math.max(param.max, param.default);
    if (param.max <= param.min) param.max = param.min + Math.max(Math.abs(param.min), 1);
  }

  return spec;
}

/* ---------------------- 4. Simulation Engineer ----------------------------- */

export function runSimulationEngineer(input: {
  request: string;
  blueprint: Record<string, unknown>;
  domainAnalysis?: SimDomainAnalysis | null;
  critique?: string[];
}): {
  ok: boolean;
  spec: SimSpec;
  run: SimRunResult | null;
  sensitivity: ParameterSensitivity[];
  errors: string[];
  durationMs: number;
} {
  const started = Date.now();
  const spec = normalizeSpec(input.blueprint, input.request);

  // Merge domain constraints into the spec if not already present
  if (input.domainAnalysis?.constraints?.length) {
    const existingTargets = new Set((spec.constraints ?? []).map((c) => c.target));
    const merged: SimConstraint[] = [...(spec.constraints ?? [])];
    for (const c of input.domainAnalysis.constraints) {
      const targetExists =
        spec.state.some((s) => s.key === c.target || s.label.toLowerCase() === c.target) ||
        spec.series.some((s) => s.key === c.target || s.label.toLowerCase() === c.target);
      if (targetExists && !existingTargets.has(c.target)) {
        merged.push(c);
        existingTargets.add(c.target);
      }
    }
    spec.constraints = merged;
  }

  if (input.critique?.length) {
    repairSpecFromCritique(spec, input.critique);
  }

  const validation = validateSpec(spec);
  if (!validation.ok) {
    return {
      ok: false,
      spec,
      run: null,
      sensitivity: [],
      errors: validation.errors,
      durationMs: Date.now() - started,
    };
  }

  try {
    const run = compileAndRun(validation.spec, {});
    const sensitivity = computeParameterSensitivity(validation.spec);
    return {
      ok: true,
      spec: validation.spec,
      run,
      sensitivity,
      errors: [],
      durationMs: Date.now() - started,
    };
  } catch (err) {
    return {
      ok: false,
      spec: validation.spec,
      run: null,
      sensitivity: [],
      errors: [(err as Error).message],
      durationMs: Date.now() - started,
    };
  }
}

/* --------------------- 5. Visualization Designer --------------------------- */

export function buildDeterministicVizConfig(
  spec: SimSpec,
  run: SimRunResult,
  sensitivity: ParameterSensitivity[],
): SimVizConfig {
  const views: SimVizView[] = ["curve"];
  let phaseAxes: { x: string; y: string } | null = null;
  if (run.series.length >= 2) {
    views.push("phase");
    phaseAxes = { x: run.series[0].label, y: run.series[1].label };
  }
  views.push("diagram");
  if (spec.parameters.length > 0) views.push("sensitivity");

  const nodes: SimVizNode[] = [
    ...run.series.map((s) => ({
      id: s.key,
      label: s.label,
      kind: (spec.kind === "ode" ? "state" : "output") as SimVizNode["kind"],
      unit: s.unit,
    })),
    ...spec.parameters.map((p) => ({
      id: p.key,
      label: p.label,
      kind: "parameter" as const,
      unit: p.unit,
    })),
  ];

  const allowed = spec.kind === "ode"
    ? [...spec.parameters.map((p) => p.key), ...spec.state.map((s) => s.key), "t"]
    : [...spec.parameters.map((p) => p.key), "x"];

  const links: SimVizLink[] = [];
  for (let i = 0; i < spec.series.length; i += 1) {
    const s = spec.series[i];
    const targetKey = s.key ?? cleanKey(s.label, i);
    let idents = new Set<string>();
    try {
      idents = identifiersOf(parseExpression(s.expression, allowed));
    } catch {
      /* ignore */
    }
    for (const id of idents) {
      if (id === "x" || id === "t") continue;
      const paramSens = sensitivity.find((ps) => ps.key === id);
      const effect = paramSens?.effects.find((ef) => ef.series === s.label);
      const polarity: SimVizLink["polarity"] =
        effect?.polarity === "positive"
          ? "positive"
          : effect?.polarity === "negative"
            ? "negative"
            : "nonlinear";
      links.push({ from: id, to: targetKey, polarity });
    }
  }

  // Build deterministic low / baseline / high presets from the highest-leverage parameter
  const presets: SimVizConfig["presets"] = [];
  if (spec.parameters.length > 0) {
    const defaults = Object.fromEntries(spec.parameters.map((p) => [p.key, p.default]));
    presets.push({ label: "Baseline", description: "Default parameter values", params: defaults });
    const sorted = [...sensitivity].sort((a, b) => b.maxOutputSwing - a.maxOutputSwing);
    const primary = spec.parameters.find((p) => p.key === sorted[0]?.key) ?? spec.parameters[0];
    if (primary) {
      presets.push({
        label: `Low ${primary.label}`,
        description: `${primary.label} near lower bound (${primary.min})`,
        params: { ...defaults, [primary.key]: primary.min },
      });
      presets.push({
        label: `High ${primary.label}`,
        description: `${primary.label} near upper bound (${primary.max})`,
        params: { ...defaults, [primary.key]: primary.max },
      });
    }
  }

  return {
    defaultView: "curve",
    views,
    phaseAxes,
    nodes,
    links,
    presets,
    annotations: [],
    summary: `Interactive ${views.join(", ")} views with ${nodes.length} system nodes and ${links.length} causal couplings.`,
  };
}

export async function runVisualizationDesigner(input: {
  spec: SimSpec;
  run: SimRunResult;
  sensitivity: ParameterSensitivity[];
  assigned: boolean;
  agentConfig?: AgentConfig;
}): Promise<{ viz: SimVizConfig; provider: string; fallback: boolean; durationMs: number }> {
  const base = buildDeterministicVizConfig(input.spec, input.run, input.sensitivity);
  if (!input.assigned) {
    return { viz: base, provider: "deterministic-layout", fallback: false, durationMs: 0 };
  }

  const call = await callSimAgentJson<{
    defaultView?: SimVizView;
    presets?: { label?: string; description?: string; params?: Record<string, number> }[];
    annotations?: { label?: string; axis?: "x" | "y"; value?: number }[];
    summary?: string;
  }>({
    agentId: "viz_designer",
    agentConfig: input.agentConfig,
    roleDirective: `Design interactive visualization presets, reference line annotations and view priorities for this validated simulation.
Available views for this model: ${base.views.join(", ")}.
Parameter keys and allowed [min, max]: ${input.spec.parameters.map((p) => `${p.key} in [${p.min}, ${p.max}]`).join(", ") || "none"}.
Reply ONLY with JSON:
{"defaultView":"curve|phase|diagram|sensitivity","presets":[{"label":string,"description":string,"params":{}}],"annotations":[{"label":string,"axis":"x|y","value":number}],"summary":string}`,
    payload: {
      title: input.spec.title,
      kind: input.spec.kind,
      parameters: input.spec.parameters,
      series: input.spec.series,
      metrics: input.run.metrics,
    },
    maxTokens: 700,
  });

  if (!call.fallback && call.data) {
    const defaultView = call.data.defaultView && base.views.includes(call.data.defaultView) ? call.data.defaultView : "curve";
    const defaults = Object.fromEntries(input.spec.parameters.map((p) => [p.key, p.default]));
    const aiPresets = Array.isArray(call.data.presets)
      ? call.data.presets
          .filter((pr) => pr && typeof pr.label === "string" && pr.params && typeof pr.params === "object")
          .slice(0, 4)
          .map((pr) => {
            const clamped: Record<string, number> = { ...defaults };
            for (const param of input.spec.parameters) {
              const raw = pr.params?.[param.key];
              if (typeof raw === "number" && Number.isFinite(raw)) {
                clamped[param.key] = Math.min(param.max, Math.max(param.min, raw));
              }
            }
            return {
              label: pr.label!.slice(0, 48),
              description: (pr.description ?? "").slice(0, 140),
              params: clamped,
            };
          })
      : [];
    const annotations = Array.isArray(call.data.annotations)
      ? call.data.annotations
          .filter((a) => a && typeof a.label === "string" && (a.axis === "x" || a.axis === "y") && typeof a.value === "number" && Number.isFinite(a.value))
          .slice(0, 4)
          .map((a) => ({ label: a.label!.slice(0, 48), axis: a.axis as "x" | "y", value: a.value! }))
      : [];
    return {
      viz: {
        ...base,
        defaultView,
        presets: aiPresets.length ? aiPresets : base.presets,
        annotations,
        summary: (call.data.summary ?? base.summary).slice(0, 300),
      },
      provider: call.provider,
      fallback: false,
      durationMs: call.durationMs,
    };
  }

  return { viz: base, provider: call.provider, fallback: call.fallback, durationMs: call.durationMs };
}

/* ---------------------- 6. Verification Agent ------------------------------ */

export async function runVerificationAgent(input: {
  request: string;
  spec: SimSpec;
  run: SimRunResult | null;
  sensitivity: ParameterSensitivity[];
  engineerErrors: string[];
  domainAnalysis: SimDomainAnalysis | null;
  round: number;
  agentConfig?: AgentConfig;
}): Promise<{ report: SimVerificationReport; provider: string; fallback: boolean; durationMs: number }> {
  const started = Date.now();
  const checks: SimVerificationCheck[] = [];
  const issues: string[] = [];

  // Check 1: Grammar & baseline compilation
  if (input.engineerErrors.length > 0 || !input.run) {
    checks.push({
      name: "Expression grammar & baseline execution",
      passed: false,
      detail: input.engineerErrors.join("; ") || "Model failed to compile or run.",
    });
    issues.push(...input.engineerErrors);
  } else {
    checks.push({
      name: "Expression grammar & baseline execution",
      passed: true,
      detail: `Compiled ${input.spec.series.length} series (${input.spec.kind.toUpperCase()}) and computed ${input.run.series[0]?.points.length ?? 0} finite points.`,
    });
  }

  // Check 2: Parameter extremes & zero-crossing stress test
  if (input.run) {
    const unsafeParams = input.sensitivity.filter((s) => !s.boundarySafe);
    if (unsafeParams.length > 0) {
      const detail = unsafeParams.flatMap((u) => u.boundaryErrors).slice(0, 4).join(" | ");
      checks.push({ name: "Parameter min/max/zero boundary stress test", passed: false, detail });
      issues.push(`Parameter slider extremes fail numerical stability: ${detail}`);
    } else {
      checks.push({
        name: "Parameter min/max/zero boundary stress test",
        passed: true,
        detail: input.spec.parameters.length
          ? `Tested all ${input.spec.parameters.length} parameter(s) at min, max and 0-crossings without NaN, division-by-zero or blow-up.`
          : "No adjustable parameters; axis evaluation is finite across the full domain.",
      });
    }

    // Check 3: Active parameter wiring (no dead sliders)
    const unusedParams = input.sensitivity.filter((s) => s.referencedIn.length === 0);
    if (unusedParams.length > 0) {
      const names = unusedParams.map((u) => u.key).join(", ");
      checks.push({
        name: "Parameter wiring & sensitivity",
        passed: false,
        detail: `Declared parameter(s) [${names}] do not appear in any equation.`,
      });
      issues.push(`Unused parameter(s) [${names}] must either be wired into the equations or removed.`);
    } else {
      checks.push({
        name: "Parameter wiring & sensitivity",
        passed: true,
        detail: input.spec.parameters.length
          ? "Every declared parameter is wired into the model equations."
          : "Direct function/state evaluation with no extraneous parameters.",
      });
    }

    // Check 4: Stated domain & positivity constraints across baseline and extremes
    const constraints = input.spec.constraints ?? [];
    const constraintViolations: string[] = [];
    for (const c of constraints) {
      const series = input.run.series.find((s) => s.key === c.target || s.label.toLowerCase() === c.target);
      if (!series) continue;
      const minY = Math.min(...series.points.map((p) => p.y));
      const maxY = Math.max(...series.points.map((p) => p.y));
      if (c.nonNegative && minY < -1e-5) {
        constraintViolations.push(`"${series.label}" violated non-negativity (min = ${minY.toFixed(4)}).`);
      }
      if (typeof c.min === "number" && minY < c.min - 1e-5) {
        constraintViolations.push(`"${series.label}" dropped below minimum ${c.min} (min = ${minY.toFixed(4)}).`);
      }
      if (typeof c.max === "number" && maxY > c.max + 1e-5) {
        constraintViolations.push(`"${series.label}" exceeded maximum ${c.max} (max = ${maxY.toFixed(4)}).`);
      }
    }
    if (constraintViolations.length > 0) {
      checks.push({ name: "Domain & invariant constraints", passed: false, detail: constraintViolations.join(" ") });
      issues.push(...constraintViolations);
    } else {
      checks.push({
        name: "Domain & invariant constraints",
        passed: true,
        detail: constraints.length
          ? `All ${constraints.length} constraint(s) satisfied across trajectory.`
          : "No invariant violations detected.",
      });
    }
  }

  // Check 5: Independent AI domain & qualitative behaviour audit (when connected AND deterministic checks pass)
  let aiDomainApproved = false;
  let provider = "deterministic-verifier";
  let fallback = true;

  if (issues.length === 0 && input.run) {
    const call = await callSimAgentJson<{
      approved?: boolean;
      issues?: string[];
      sendBackTo?: "model_architect" | "sim_engineer";
      summary?: string;
    }>({
      agentId: "sim_verifier",
      agentConfig: input.agentConfig,
      roleDirective: `Independently audit whether this simulation model and its computed numerical outputs faithfully represent the user's request and domain principles.
Check: (1) Do the equations match the requested phenomenon? (2) Are parameter effect directions (polarities) physically/logically sensible? (3) Are critical assumptions or limitations missing?
If anything is wrong, set "approved": false and list specific actionable fixes in "issues" so Model Architect can correct it. Never approve an inaccurate model.
Reply ONLY with JSON: {"approved":boolean,"issues":string[],"sendBackTo":"model_architect"|"sim_engineer","summary":string}`,
      payload: {
        request: input.request,
        domainAnalysis: input.domainAnalysis,
        spec: input.spec,
        computedMetrics: input.run.metrics,
        parameterSensitivity: input.sensitivity.map((s) => ({ key: s.key, effects: s.effects })),
      },
      maxTokens: 700,
    });

    provider = call.provider;
    fallback = call.fallback;

    if (!call.fallback && call.data) {
      if (call.data.approved === false) {
        const aiIssues = Array.isArray(call.data.issues) && call.data.issues.length
          ? call.data.issues.filter((i): i is string => typeof i === "string")
          : [call.data.summary ?? "Domain behaviour failed independent AI verification."];
        checks.push({
          name: "Scientific & domain behaviour audit",
          passed: false,
          detail: aiIssues.join(" "),
        });
        issues.push(...aiIssues);
      } else {
        aiDomainApproved = true;
        checks.push({
          name: "Scientific & domain behaviour audit",
          passed: true,
          detail: (call.data.summary ?? "Equations, parameter polarities and computed trajectories match domain expectations.").slice(0, 300),
        });
      }
    } else {
      checks.push({
        name: "Scientific & domain behaviour audit",
        passed: true,
        detail: "Skipped external LLM audit (no AI provider connected) — marked as mathematically verified only, not scientifically certified.",
      });
    }
  }

  const approved = issues.length === 0;
  const status: SimVerificationReport["status"] = !approved
    ? "rejected"
    : aiDomainApproved
      ? "verified"
      : "mathematically-verified";

  const accuracyStatement = !approved
    ? `Blocked from release: Verification Agent found ${issues.length} unresolved issue(s).`
    : aiDomainApproved
      ? "Independently verified for mathematical stability, boundary safety and domain behaviour within the stated assumptions and limitations."
      : "Mathematically and numerically verified (expression grammar, RK4/function stability, parameter extremes and stated constraints passed). Scientific domain accuracy was not independently AI-verified because no external model provider is connected.";

  return {
    report: {
      approved,
      status,
      scientificAccuracyVerified: approved && aiDomainApproved,
      accuracyStatement,
      checks,
      issues,
      sendBackTo: approved ? null : input.engineerErrors.length > 0 ? "sim_engineer" : "model_architect",
      revisionRounds: input.round - 1,
      verifiedAt: new Date().toISOString(),
    },
    provider,
    fallback,
    durationMs: Date.now() - started,
  };
}

/* ------------------- Complete Multi-Agent Orchestration -------------------- */

export type OrchestratedGenerationOutcome =
  | {
      ok: true;
      spec: SimSpec;
      viz: SimVizConfig;
      verification: SimVerificationReport;
      collaboration: SimAgentTrace;
      run: SimRunResult;
      provider: string;
      fallback: boolean;
    }
  | {
      ok: false;
      status: "needs-relationships" | "unsupported" | "verification-failed";
      message: string;
      verification?: SimVerificationReport;
      collaboration: SimAgentTrace;
      provider: string;
      fallback: boolean;
    };

export async function orchestrateSimulationGeneration(input: {
  userId: string;
  request: string;
  agentConfig?: AgentConfig;
  previousSpec?: SimSpec | null;
  modificationPrompt?: string;
  shared?: SharedContext;
}): Promise<OrchestratedGenerationOutcome> {
  const steps: SimAgentStepRecord[] = [];
  let stepCounter = 1;

  const recordStep = async (entry: Omit<SimAgentStepRecord, "step">) => {
    const full: SimAgentStepRecord = { step: stepCounter++, ...entry };
    steps.push(full);
    await logAgentRun(input.userId, {
      agent: entry.agent,
      task: `${entry.role}: ${input.request.slice(0, 80)}`,
      status: entry.status,
      detail: entry.summary.slice(0, 500),
      durationMs: entry.durationMs,
    });
  };

  // 1. Director planning & dynamic specialist assignment
  const directorOut = await runSimulationDirector({ request: input.request, agentConfig: input.agentConfig, shared: input.shared });
  const plan = directorOut.plan;
  await recordStep({
    round: 1,
    agent: "sim_director",
    agentName: getAgent("sim_director").name,
    role: "Director planning",
    status: directorOut.fallback ? "local-fallback" : "completed",
    summary: `${plan.complexity.toUpperCase()} workflow — assigned ${plan.assignedAgents.length} specialists (${plan.assignedAgents.join(", ")}). ${plan.rationale}`,
    output: plan as unknown as Record<string, unknown>,
    durationMs: directorOut.durationMs,
    provider: directorOut.provider,
  });

  // 2. Domain analysis (only if Director assigned Domain Expert!)
  let domainAnalysis: SimDomainAnalysis | null = null;
  if (plan.assignedAgents.includes("domain_expert")) {
    const domainOut = await runDomainExpert({ request: input.request, plan, agentConfig: input.agentConfig, shared: input.shared });
    domainAnalysis = domainOut.analysis;
    await recordStep({
      round: 1,
      agent: "domain_expert",
      agentName: getAgent("domain_expert").name,
      role: "Domain analysis",
      status: domainOut.fallback ? "local-fallback" : "completed",
      summary: `Domain: ${domainAnalysis.domain}. ${domainAnalysis.principles[0] ?? ""} (${domainAnalysis.constraints.length} constraint(s), ${domainAnalysis.edgeCases.length} edge case(s)).`,
      output: domainAnalysis as unknown as Record<string, unknown>,
      durationMs: domainOut.durationMs,
      provider: domainOut.provider,
    });
  }

  // 3..6. Iterative Model Design -> Engineering -> Visualization -> Independent Verification (with Send-Back Loop)
  let critique: string[] = [];
  let workingSpec: SimSpec | null = input.previousSpec ?? null;
  let lastVerification: SimVerificationReport | undefined;
  let primaryProvider = directorOut.provider;
  let anyFallback = directorOut.fallback;

  for (let round = 1; round <= MAX_REVISION_ROUNDS + 1; round += 1) {
    const archOut = await runModelArchitect({
      request: input.request,
      plan,
      domainAnalysis,
      critique: critique.length ? critique : undefined,
      previousSpec: workingSpec,
      modificationPrompt: round === 1 ? input.modificationPrompt : undefined,
      agentConfig: input.agentConfig,
      shared: input.shared,
    });
    primaryProvider = archOut.provider;
    anyFallback = anyFallback || archOut.fallback;

    if (!archOut.blueprint) {
      await recordStep({
        round,
        agent: "model_architect",
        agentName: getAgent("model_architect").name,
        role: round > 1 ? `Model revision (round ${round})` : "Model design",
        status: archOut.needsRelationships ? "local-fallback" : "rejected",
        summary: archOut.unsupportedReason ?? "Could not formulate a valid deterministic model.",
        output: { needsRelationships: archOut.needsRelationships, reason: archOut.unsupportedReason },
        durationMs: archOut.durationMs,
        provider: archOut.provider,
      });
      return {
        ok: false,
        status: archOut.needsRelationships ? "needs-relationships" : "unsupported",
        message: archOut.unsupportedReason ?? "That request cannot be modelled reliably.",
        collaboration: {
          complexity: plan.complexity,
          assignedAgents: plan.assignedAgents,
          skippedAgents: plan.skippedAgents,
          revisionRounds: round - 1,
          steps,
        },
        provider: archOut.provider,
        fallback: archOut.fallback,
      };
    }

    await recordStep({
      round,
      agent: "model_architect",
      agentName: getAgent("model_architect").name,
      role: round > 1 ? `Model revision (round ${round})` : "Model design",
      status: archOut.fallback ? "local-fallback" : "completed",
      summary: `Formulated ${(archOut.blueprint.kind as string) ?? "model"} "${(archOut.blueprint.title as string) ?? "Untitled"}"${round > 1 ? ` addressing ${critique.length} verification issue(s)` : ""}.`,
      output: {
        title: archOut.blueprint.title,
        kind: archOut.blueprint.kind,
        seriesCount: Array.isArray(archOut.blueprint.series) ? archOut.blueprint.series.length : 0,
      },
      durationMs: archOut.durationMs,
      provider: archOut.provider,
    });

    const engOut = runSimulationEngineer({
      request: input.request,
      blueprint: archOut.blueprint,
      domainAnalysis,
      critique: round > 1 ? critique : undefined,
    });
    workingSpec = engOut.spec;

    await recordStep({
      round,
      agent: "sim_engineer",
      agentName: getAgent("sim_engineer").name,
      role: "Simulation implementation",
      status: engOut.ok ? "completed" : "sent-back",
      summary: engOut.ok
        ? `Compiled ${engOut.spec.kind.toUpperCase()} spec (${engOut.spec.parameters.length} parameter(s), ${engOut.spec.series.length} series, ${engOut.spec.axis.samples} samples).`
        : `Compilation/execution error: ${engOut.errors.join("; ")}`,
      output: { ok: engOut.ok, errors: engOut.errors, metrics: engOut.run?.metrics ?? [] },
      durationMs: engOut.durationMs,
      provider: "deterministic-engine",
    });

    let vizConfig: SimVizConfig | null = null;
    if (engOut.ok && engOut.run) {
      const vizAssigned = plan.assignedAgents.includes("viz_designer");
      const vizOut = await runVisualizationDesigner({
        spec: engOut.spec,
        run: engOut.run,
        sensitivity: engOut.sensitivity,
        assigned: vizAssigned,
        agentConfig: input.agentConfig,
      });
      vizConfig = vizOut.viz;
      if (vizAssigned) {
        await recordStep({
          round,
          agent: "viz_designer",
          agentName: getAgent("viz_designer").name,
          role: "Visualization design",
          status: vizOut.fallback ? "local-fallback" : "completed",
          summary: vizConfig.summary,
          output: { views: vizConfig.views, presets: vizConfig.presets.map((p) => p.label), nodes: vizConfig.nodes.length, links: vizConfig.links.length },
          durationMs: vizOut.durationMs,
          provider: vizOut.provider,
        });
      }
    }

    const verOut = await runVerificationAgent({
      request: input.request,
      spec: engOut.spec,
      run: engOut.run,
      sensitivity: engOut.sensitivity,
      engineerErrors: engOut.errors,
      domainAnalysis,
      round,
      agentConfig: input.agentConfig,
    });
    lastVerification = verOut.report;

    if (verOut.report.approved && engOut.ok && engOut.run && vizConfig) {
      await recordStep({
        round,
        agent: "sim_verifier",
        agentName: getAgent("sim_verifier").name,
        role: "Independent verification",
        status: "completed",
        summary: `Approved (${verOut.report.status}): ${verOut.report.checks.filter((c) => c.passed).length}/${verOut.report.checks.length} checks passed.`,
        output: verOut.report as unknown as Record<string, unknown>,
        durationMs: verOut.durationMs,
        provider: verOut.provider,
      });

      return {
        ok: true,
        spec: engOut.spec,
        viz: vizConfig,
        verification: verOut.report,
        collaboration: {
          complexity: plan.complexity,
          assignedAgents: plan.assignedAgents,
          skippedAgents: plan.skippedAgents,
          revisionRounds: round - 1,
          steps,
        },
        run: engOut.run,
        provider: primaryProvider,
        fallback: anyFallback,
      };
    }

    // Verification failed! Send back if revision rounds remain; otherwise block release.
    const canRetry = round <= MAX_REVISION_ROUNDS;
    critique = verOut.report.issues;
    await recordStep({
      round,
      agent: "sim_verifier",
      agentName: getAgent("sim_verifier").name,
      role: "Independent verification",
      status: canRetry ? "sent-back" : "rejected",
      summary: canRetry
        ? `Sent back to ${verOut.report.sendBackTo ?? "model_architect"} for revision: ${critique.join(" | ")}`
        : `Rejected after ${round} verification round(s): ${critique.join(" | ")}`,
      output: verOut.report as unknown as Record<string, unknown>,
      durationMs: verOut.durationMs,
      provider: verOut.provider,
    });
  }

  return {
    ok: false,
    status: "verification-failed",
    message: `Verification Agent blocked release because the model failed verification: ${(lastVerification?.issues ?? ["Unresolved numerical or domain defect."]).join(" ")}`,
    verification: lastVerification,
    collaboration: {
      complexity: plan.complexity,
      assignedAgents: plan.assignedAgents,
      skippedAgents: plan.skippedAgents,
      revisionRounds: MAX_REVISION_ROUNDS,
      steps,
    },
    provider: primaryProvider,
    fallback: anyFallback,
  };
}

/* --------------------- Learning Interaction & Q&A -------------------------- */

export function selectSimulationResponder(question: string): SimAgentId {
  const lower = question.toLowerCase();
  for (const id of ["sim_director", "domain_expert", "model_architect", "sim_engineer", "viz_designer", "sim_verifier"] as const) {
    if (lower.includes(`@${id}`)) return id;
  }
  if (/edge case|accurate|accuracy|limit|break|verify|error|diverge|bound|extreme/.test(lower)) return "sim_verifier";
  if (/equation|assumption|term|formula|derive|variable|parameter|state/.test(lower)) return "model_architect";
  if (/graph|phase|diagram|chart|visual|arrow|coupling/.test(lower)) return "viz_designer";
  if (/rk4|step|sample|integrate|numerical|compile/.test(lower)) return "sim_engineer";
  return "domain_expert";
}

export async function answerSimulationQuestion(input: {
  userId: string;
  spec: SimSpec;
  params: Record<string, number>;
  question: string;
  verification?: SimVerificationReport | null;
  agentConfig?: AgentConfig;
  shared?: SharedContext;
}): Promise<{ agent: SimAgentId; agentName: string; answer: string; run: SimRunResult; provider: string; fallback: boolean }> {
  const responder = selectSimulationResponder(input.question);
  const agent = getAgent(responder);
  const run = compileAndRun(input.spec, input.params);
  const sensitivity = computeParameterSensitivity(input.spec, run.params);

  const started = Date.now();
  const basePrompt = buildAgentPrompt(responder, ownerInstruction(input.agentConfig, responder));
  const ai = await generate({
    task: basePrompt.task,
    purpose: "simulation",
    system: `${basePrompt.system}\n\nYou are answering a learner's question about an active simulation in gr0tr1x Simulation Studio.
CRITICAL: Use ONLY the deterministic numerical metrics and parameter sensitivities supplied in the input. Never invent numbers. Explain what happens and WHY from the equations, assumptions and domain mechanisms.`,
    input: JSON.stringify({
      question: input.question,
      sharedMemory: input.shared?.text || undefined,
      learner: input.shared?.learner,
      workspaceInstructions: input.shared?.workspaceInstructions || undefined,
      title: input.spec.title,
      domain: input.spec.domain,
      kind: input.spec.kind,
      equations: input.spec.series.map((s) => ({
        series: s.label,
        equation: input.spec.kind === "ode" ? `d(${s.key ?? s.label})/d${input.spec.axis.label} = ${s.expression}` : `${s.label}(${input.spec.axis.label}) = ${s.expression}`,
      })),
      activeParameters: run.params,
      computedMetrics: run.metrics,
      parameterSensitivity: sensitivity.map((s) => ({ parameter: s.label, key: s.key, effects: s.effects })),
      assumptions: input.spec.assumptions,
      limitations: input.spec.limitations,
      verificationStatus: input.verification?.accuracyStatement ?? "Deterministic run",
    }),
    maxTokens: 800,
  });

  let answer = ai.text;
  if (ai.fallback) {
    // Grounded deterministic explanation using the real computed numbers and AST structure
    const eqLines = input.spec.series.map((s) =>
      input.spec.kind === "ode"
        ? `• d(${s.label})/d${input.spec.axis.label} = ${s.expression}`
        : `• ${s.label}(${input.spec.axis.label}) = ${s.expression}`,
    );
    const metricLines = run.metrics.slice(0, 6).map((m) => `${m.label}: ${m.value}`).join(" · ");
    const sensLines = sensitivity.map((s) => {
      const primaryEffect = s.effects[0];
      if (!primaryEffect) return `• ${s.label} (${s.key} = ${run.params[s.key]}): active range [${s.min}, ${s.max}].`;
      return `• ${s.label} (${s.key} = ${run.params[s.key]}): sweeping [${s.min} → ${s.max}] shifts ${primaryEffect.series} final output from ${primaryEffect.atMin} to ${primaryEffect.atMax} (${primaryEffect.polarity} effect).`;
    });

    answer = [
      `[${agent.name} — deterministic model analysis; no external LLM connected]`,
      "",
      `At your current parameters (${Object.entries(run.params).map(([k, v]) => `${k}=${v}`).join(", ") || "no parameters"}), the validated engine computes:`,
      metricLines,
      "",
      "Governing equations:",
      ...eqLines,
      ...(sensLines.length ? ["", "Measured parameter leverage across bounds:", ...sensLines] : []),
      ...(input.spec.assumptions.length ? ["", `Assumptions in force: ${input.spec.assumptions.join(" ")}`] : []),
      ...(input.spec.limitations.length ? [`Model limitations: ${input.spec.limitations.join(" ")}`] : []),
    ].join("\n");
  }

  await logAgentRun(input.userId, {
    agent: responder,
    task: `Sim Q&A: ${input.question.slice(0, 90)}`,
    status: ai.fallback ? "local-fallback" : "completed",
    detail: `Explained "${input.spec.title}" using live deterministic metrics.`,
    durationMs: Date.now() - started,
  });

  return {
    agent: responder,
    agentName: agent.name,
    answer,
    run,
    provider: ai.provider,
    fallback: ai.fallback,
  };
}
