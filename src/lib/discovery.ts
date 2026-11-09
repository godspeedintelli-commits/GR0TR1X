import { generateJson } from "@/lib/ai-json";
import type { AiResult } from "@/lib/ai";
import {
  DISCOVERY_STAGES,
  FORMALIZE_STAGE,
  MASTER_STAGE,
  hintFor,
  mayExplain,
  stageAt,
} from "@/lib/modes";
import type { CoverageObjective, DiscoveryAssessment, DiscoveryState, Formalization } from "@/lib/types";

export type PlanPayload = {
  coverage?: { title?: string; essential?: boolean }[];
  prerequisites?: { item?: string; note?: string }[];
  opening?: string;
};

export type StepPayload = {
  feedback?: string;
  question?: string;
  verdict?: "correct" | "partial" | "incorrect" | "unclear";
  mistake?: string;
  advance?: boolean;
  observation?: string;
  prediction?: string;
  discovery?: string;
  assumption?: string;
  misconception?: string;
  coverage?: { id?: string; title?: string; status?: string }[];
  formalization?: {
    terminology?: string[];
    equations?: string[];
    explanation?: string;
    evidence?: string[];
    comparison?: string;
  };
  assessment?: { retrieval?: string[]; applications?: string[]; rubric?: string };
};

export type FormalizePayload = {
  terminology?: string[];
  equations?: string[];
  explanation?: string;
  evidence?: string[];
  comparison?: string;
  retrieval?: string[];
  applications?: string[];
  rubric?: string;
};

export type GradePayload = {
  score?: number | null;
  feedback?: string;
  perQuestion?: { prompt?: string; feedback?: string }[];
};

const ESSENTIALS = [
  "Core mechanism — what is actually happening",
  "Key quantities, units and definitions",
  "Cause and effect — why it happens this way",
  "Boundary conditions — where it stops working",
  "A common misconception and why it is wrong",
  "One real application you can reason about",
];

export function emptyDiscovery(): DiscoveryState {
  return {
    stage: 0,
    hintLevel: 0,
    objectives: [],
    prerequisites: [],
    observations: [],
    predictions: [],
    assumptions: [],
    discoveries: [],
    misconceptions: [],
    experiments: [],
    verdicts: [],
    formalization: null,
    assessment: null,
  };
}

export function stageLabel(state: DiscoveryState): string {
  return stageAt(state.stage).label;
}

export function coverageStats(state: DiscoveryState) {
  const total = state.objectives.length;
  const covered = state.objectives.filter((objective) => objective.status === "derived" || objective.status === "formalized").length;
  const exploring = state.objectives.filter((objective) => objective.status === "exploring").length;
  return { total, covered, exploring, ratio: total ? covered / total : 0, essentialOpen: state.objectives.filter((objective) => objective.essential && objective.status === "unexplored").length };
}

export function canFormalize(state: DiscoveryState): boolean {
  const derivedSome = state.discoveries.length > 0 || state.stage >= FORMALIZE_STAGE;
  return derivedSome;
}

const PLAN_SYSTEM = `You are planning a discovery-led lesson for gr0tr1x Absorb, mode "Learn Intuitively".
Reply ONLY with JSON:
{"coverage":[{"title":string,"essential":boolean}],"prerequisites":[{"item":string,"note":string}],"opening":string}
Rules:
- coverage must list 6 to 9 ESSENTIAL topics that together cover the whole subject at a beginner-to-intermediate level. Do not list trivia. Order them as they should be discovered.
- prerequisites are the foundations the learner needs first. Be specific and honest. If none are needed, return an empty array.
- opening is ONE short observation prompt that starts the learner at the "Observe" stage. It must NOT explain the concept.`;

const STEP_SYSTEM = (stageIndex: number, formalizeAllowed: boolean) => `You are a discovery mentor for gr0tr1x Absorb, mode "Learn Intuitively". The learner is an inventor/explorer deriving the concept themselves. You will eventually teach the established account — but only after they have derived enough.
The learner is at stage ${stageIndex + 1} of ${DISCOVERY_STAGES.length}: "${stageAt(stageIndex).label}".
STAGE DIRECTIVE: ${stageAt(stageIndex).directive}

Reply ONLY with JSON:
{"feedback":string,"question":string,"verdict":"correct|partial|incorrect|unclear","mistake":string,"advance":boolean,
 "observation":string,"prediction":string,"discovery":string,"assumption":string,"misconception":string,
 "coverage":[{"title":string,"status":"exploring|derived"}],
 "formalization":null|{"terminology":string[],"equations":string[],"explanation":string,"evidence":string[],"comparison":string},
 "assessment":null|{"retrieval":string[],"applications":string[],"rubric":string}}

HARD RULES:
- ${formalizeAllowed ? "You MAY now use established terminology and equations, because the learner has reached the formalisation stage. Compare explicitly against what they derived." : "You must NOT state the established explanation, law, definition or final formula. Guide them to it. Use their own words where possible."}
- feedback: at most three sentences. If their reasoning is correct, say precisely which step was right and why it is enough. If wrong, name the EXACT faulty inference (not merely 'that is wrong') and why it fails. If partial, separate the part that works from the part that does not.
- Ask exactly ONE question, appropriate to the stage. Never list multiple questions.
- Only set advance:true when the learner's message genuinely earns the next stage. Incorrect or unclear reasoning must not advance.
- Record only genuinely evidenced items in observation/prediction/discovery/assumption/misconception (empty string when none). Do not invent learner insights.
- coverage: mark objectives as "derived" only when the learner demonstrated them.
- Fill formalization and assessment ONLY when the stage is formalize or master; otherwise null.
- Never fabricate sources, studies, data or simulation results.`;

const FORMALIZE_SYSTEM = `You are the formalisation step of gr0tr1x Absorb, mode "Learn Intuitively".
Reply ONLY with JSON:
{"terminology":string[],"equations":string[],"explanation":string,"evidence":string[],"comparison":string,"retrieval":string[],"applications":string[],"rubric":string}
Rules:
- Present the ESTABLISHED account of the topic: correct terminology, standard equations (as plain text, e.g. "F = m·a"), a clear scientific explanation, and the kind of evidence that supports it.
- comparison must explicitly evaluate the learner's own derivation: what they got right, what needed correcting, what remains open.
- retrieval: 3 short recall questions answerable from memory.
- applications: 2 unfamiliar situations where they must apply the idea.
- rubric: what a strong answer shows.
- Do not fabricate citations, named studies, precise historical claims or numerical measurements you cannot support. If a claim is uncertain, say it is uncertain.`;

const GRADE_SYSTEM = `You are assessing a learner's answers in gr0tr1x Absorb ("Learn Intuitively" mastery check).
Reply ONLY with JSON: {"score":number|null,"feedback":string,"perQuestion":[{"prompt":string,"feedback":string}]}
Rules: score between 0 and 1, or null if you cannot judge. Be honest and specific; do not inflate. Do not add new unexplained content beyond correction.`;

function idsFromTitles(titles: { title: string; essential: boolean }[]): CoverageObjective[] {
  return titles.map((entry, index) => ({
    id: `cov-${index + 1}`,
    title: entry.title.slice(0, 160),
    essential: entry.essential,
    status: "unexplored" as const,
  }));
}

function fallbackPlan(topic: string): { objectives: CoverageObjective[]; prerequisites: DiscoveryState["prerequisites"]; opening: string } {
  return {
    objectives: idsFromTitles(ESSENTIALS.map((title) => ({ title: `${title} — ${topic}`, essential: true }))),
    prerequisites: [],
    opening: `Before any explanation: what have you actually observed about ${topic.replace(/[?.!\s]+$/, "")}? Describe one concrete thing you have seen, done or noticed.`,
  };
}

export async function planDiscovery(input: {
  topic: string;
  goal: string;
  known: string[];
  weak: string[];
  materials?: string;
}): Promise<{
  discovery: DiscoveryState;
  opening: string;
  provider: string;
  fallback: boolean;
  error?: string;
}> {
  const { data, result } = await generateJson<PlanPayload>({
    task: "plan",
    system: PLAN_SYSTEM,
    payload: { topic: input.topic, goal: input.goal, known: input.known, weak: input.weak, materials: input.materials || undefined },
  });

  const titles = (data?.coverage ?? [])
    .filter((entry) => entry && typeof entry.title === "string" && entry.title.trim().length > 2)
    .slice(0, 9)
    .map((entry) => ({ title: entry.title!.trim(), essential: entry.essential !== false }));

  if (!titles.length) {
    const fallback = fallbackPlan(input.topic);
    return { discovery: { ...emptyDiscovery(), objectives: fallback.objectives, prerequisites: fallback.prerequisites }, opening: fallback.opening, provider: result.provider, fallback: true, error: result.error };
  }

  const prerequisites = (data?.prerequisites ?? [])
    .filter((entry) => entry && typeof entry.item === "string" && entry.item.trim().length > 2)
    .slice(0, 6)
    .map((entry) => ({ item: entry.item!.trim().slice(0, 160), status: "unknown" as const, note: (entry.note ?? "").slice(0, 240) }));

  return {
    discovery: { ...emptyDiscovery(), objectives: idsFromTitles(titles), prerequisites },
    opening: (data?.opening ?? "").trim() || fallbackPlan(input.topic).opening,
    provider: result.provider,
    fallback: result.fallback,
    error: result.error,
  };
}

function mergeObjectives(current: CoverageObjective[], updates: { id?: string; title?: string; status?: string }[] | undefined): CoverageObjective[] {
  if (!updates?.length) return current;
  const next = current.map((objective) => ({ ...objective }));
  for (const update of updates) {
    const target = next.find((objective) => (update.id && objective.id === update.id) || (update.title && objective.title.toLowerCase().includes(update.title.toLowerCase())));
    if (!target) continue;
    if (update.status === "derived" || update.status === "exploring" || update.status === "formalized") {
      const rank = { unexplored: 0, exploring: 1, derived: 2, formalized: 3 } as const;
      if (rank[update.status] > rank[target.status]) target.status = update.status;
    }
  }
  return next;
}

export type StepOutcome = {
  state: DiscoveryState;
  feedback: string;
  question: string;
  verdict: "correct" | "partial" | "incorrect" | "unclear";
  mistake: string;
  advanced: boolean;
  formalization: Formalization | null;
  assessment: DiscoveryAssessment | null;
  provider: string;
  fallback: boolean;
  error?: string;
};

export async function evaluateStep(input: {
  topic: string;
  goal: string;
  state: DiscoveryState;
  learnerText: string;
  intent: "continue" | "hint" | "finish";
  controls: Record<string, unknown>;
  history: string[];
  materials?: string;
}): Promise<StepOutcome> {
  const state: DiscoveryState = JSON.parse(JSON.stringify(input.state));
  const stage = stageAt(state.stage);
  const formalizeAllowed = mayExplain(state.stage);

  if (input.intent === "hint") {
    const level = Math.min(state.hintLevel, 7);
    state.hintLevel = Math.min(level + 1, 7);
    return {
      state,
      feedback: `Hint ${level + 1} of 8 — ${hintFor(level)}`,
      question: `At this stage (${stage.label}): ${stage.learnerAction}`,
      verdict: "unclear",
      mistake: "",
      advanced: false,
      formalization: state.formalization,
      assessment: state.assessment,
      provider: "hint-ladder",
      fallback: false,
    };
  }

  const { data, result } = await generateJson<StepPayload>({
    task: formalizeAllowed ? "teach" : "mentor",
    system: STEP_SYSTEM(state.stage, formalizeAllowed),
    payload: {
      topic: input.topic,
      goal: input.goal,
      stage: state.stage,
      learnerText: input.learnerText,
      objectives: state.objectives,
      observations: state.observations,
      predictions: state.predictions,
      hypotheses: state.discoveries,
      assumptions: state.assumptions,
      misconceptions: state.misconceptions,
      experiments: state.experiments.slice(-3),
      hintLevel: state.hintLevel,
      controls: input.controls,
      history: input.history.slice(-12),
      materials: input.materials || undefined,
    },
  });

  const verdict = (["correct", "partial", "incorrect", "unclear"].includes(data?.verdict ?? "") ? data?.verdict : "unclear") as StepOutcome["verdict"];
  const mistake = (data?.mistake ?? "").slice(0, 600);
  const now = new Date().toISOString();

  if (data?.observation) state.observations = [...state.observations, data.observation.slice(0, 400)].slice(-40);
  if (data?.prediction) state.predictions = [...state.predictions, data.prediction.slice(0, 400)].slice(-40);
  if (data?.discovery) state.discoveries = [...state.discoveries, data.discovery.slice(0, 400)].slice(-40);
  if (data?.assumption) state.assumptions = [...state.assumptions, data.assumption.slice(0, 400)].slice(-40);
  if (data?.misconception) state.misconceptions = [...state.misconceptions, data.misconception.slice(0, 400)].slice(-40);

  state.objectives = mergeObjectives(state.objectives, data?.coverage);
  state.verdicts = [...state.verdicts, { verdict, note: mistake || (data?.feedback ?? "").slice(0, 240), stage: state.stage, at: now }].slice(-60);

  // The learner cannot skip the arc by asserting readiness; only evidence advances it.
  const earnedAdvance = verdict === "correct" || (verdict === "partial" && data?.advance === true);
  const advanced = Boolean(data?.advance) && earnedAdvance && state.stage < MASTER_STAGE;
  if (advanced) state.stage = Math.min(state.stage + 1, MASTER_STAGE);
  state.hintLevel = verdict === "correct" ? 0 : Math.min(state.hintLevel + 1, 7);

  let formalization: Formalization | null = state.formalization;
  if (formalizeAllowed && data?.formalization?.explanation) {
    formalization = {
      terminology: (data.formalization.terminology ?? []).filter((entry): entry is string => typeof entry === "string").slice(0, 12),
      equations: (data.formalization.equations ?? []).filter((entry): entry is string => typeof entry === "string").slice(0, 8),
      explanation: String(data.formalization.explanation).slice(0, 4000),
      evidence: (data.formalization.evidence ?? []).filter((entry): entry is string => typeof entry === "string").slice(0, 8),
      comparison: String(data.formalization.comparison ?? "").slice(0, 2000),
      at: now,
    };
    state.formalization = formalization;
  }

  let assessment = state.assessment;
  if (formalizeAllowed && data?.assessment?.retrieval?.length) {
    assessment = {
      retrieval: data.assessment.retrieval.filter((entry): entry is string => typeof entry === "string").slice(0, 5),
      applications: (data.assessment.applications ?? []).filter((entry): entry is string => typeof entry === "string").slice(0, 4),
      rubric: String(data.assessment.rubric ?? "").slice(0, 1200),
      answers: assessment?.answers ?? [],
      done: false,
      score: assessment?.score ?? null,
    };
    state.assessment = assessment;
  }

  let fallbackAdvanced = false;
  if (result.fallback) {
    // Without a model we cannot judge correctness. We may still recognise the
    // artefact each stage requires, and advance on that evidence alone.
    const produced: Record<string, boolean> = {
      observe: input.learnerText.trim().length > 12,
      wonder: input.learnerText.includes("?") || input.learnerText.trim().length > 12,
      predict: input.learnerText.trim().length > 12,
      experiment: state.experiments.length > 0,
      discover: input.learnerText.trim().length > 12,
      hypothesize: input.learnerText.trim().length > 12,
      challenge: input.learnerText.trim().length > 12,
      derive: input.learnerText.trim().length > 12,
    };
    fallbackAdvanced = Boolean(produced[stage.key]);
  }

  const fallbackFeedback = result.fallback
    ? [
        `No model provider is connected, so I cannot reliably judge this reasoning — and I will not pretend to.`,
        fallbackAdvanced
          ? `You have recorded something real for the ${stage.label} stage, so we can move on and you can revisit it later.`
          : `For ${stage.label}, ${stage.learnerAction.toLowerCase()} Keep it concrete and in your own words.`,
      ].join(" ")
    : "Let's keep going.";
  const question = (data?.question ?? "").trim() || `(${stage.label}) ${stage.learnerAction}`;
  if (result.fallback && fallbackAdvanced && state.stage < MASTER_STAGE) {
    state.stage = Math.min(state.stage + 1, MASTER_STAGE);
  }

  return {
    state,
    feedback: (data?.feedback ?? fallbackFeedback).slice(0, 2400),
    question,
    verdict,
    mistake,
    advanced,
    formalization,
    assessment,
    provider: result.provider,
    fallback: result.fallback,
    error: result.error,
  };
}

export async function formalizeTopic(input: {
  topic: string;
  goal: string;
  state: DiscoveryState;
}): Promise<{
  formalization: Formalization | null;
  assessment: DiscoveryAssessment | null;
  provider: string;
  fallback: boolean;
  error?: string;
}> {
  const { data, result } = await generateJson<FormalizePayload>({
    task: "teach",
    system: FORMALIZE_SYSTEM,
    payload: {
      topic: input.topic,
      goal: input.goal,
      observations: input.state.observations,
      predictions: input.state.predictions,
      discoveries: input.state.discoveries,
      assumptions: input.state.assumptions,
      misconceptions: input.state.misconceptions,
      experiments: input.state.experiments.slice(-4),
      objectives: input.state.objectives,
    },
    maxTokens: 2200,
  });

  if (!data?.explanation) {
    return {
      formalization: null,
      assessment: null,
      provider: result.provider,
      fallback: true,
      error: result.error ?? "The formal explanation could not be generated without a connected model. Nothing has been invented to replace it.",
    };
  }

  const now = new Date().toISOString();
  const formalization: Formalization = {
    terminology: (data.terminology ?? []).filter((entry): entry is string => typeof entry === "string").slice(0, 14),
    equations: (data.equations ?? []).filter((entry): entry is string => typeof entry === "string").slice(0, 10),
    explanation: String(data.explanation).slice(0, 5000),
    evidence: (data.evidence ?? []).filter((entry): entry is string => typeof entry === "string").slice(0, 10),
    comparison: String(data.comparison ?? "").slice(0, 2500),
    at: now,
  };
  const assessment: DiscoveryAssessment = {
    retrieval: (data.retrieval ?? []).filter((entry): entry is string => typeof entry === "string").slice(0, 5),
    applications: (data.applications ?? []).filter((entry): entry is string => typeof entry === "string").slice(0, 4),
    rubric: String(data.rubric ?? "").slice(0, 1500),
    answers: [],
    done: false,
    score: null,
  };
  return { formalization, assessment, provider: result.provider, fallback: result.fallback, error: result.error };
}

export async function gradeDiscoveryAssessment(input: {
  topic: string;
  assessment: DiscoveryAssessment;
  answers: { prompt: string; answer: string }[];
}): Promise<{ assessment: DiscoveryAssessment; provider: string; fallback: boolean; error?: string; result?: AiResult }> {
  const { data, result } = await generateJson<GradePayload>({
    task: "grade",
    system: GRADE_SYSTEM,
    payload: {
      topic: input.topic,
      questions: [...input.assessment.retrieval, ...input.assessment.applications],
      rubric: input.assessment.rubric,
      answers: input.answers,
    },
  });
  const graded = input.answers.map((entry) => ({
    prompt: entry.prompt,
    answer: entry.answer,
    feedback: data?.perQuestion?.find((row) => row.prompt === entry.prompt)?.feedback ?? (result.fallback ? "Structural review only — no model connected, so this answer was not verified." : ""),
  }));
  const assessment: DiscoveryAssessment = {
    ...input.assessment,
    answers: graded,
    done: true,
    score: typeof data?.score === "number" ? Math.max(0, Math.min(1, data.score)) : null,
  };
  return { assessment, provider: result.provider, fallback: result.fallback, error: result.error, result };
}
