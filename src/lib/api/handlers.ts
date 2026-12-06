import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  absorbSessions,
  aiProviders,
  agentRuns,
  assessments,
  brainstormSessions,
  debates,
  evidence,
  events,
  forgeProjects,
  generatedSimulations,
  goals,
  knowledgeEdges,
  knowledgeNodes,
  misconceptions,
  missions,
  notebooks,
  notebookSources,
  preferences,
  reviewItems,
  simulations,
  storySessions,
  thinkingCanvases,
  transferChallenges,
  projects,
  tasks,
  users,
  vaultItems,
} from "@/db/schema";
import { generateJson } from "@/lib/ai-json";
import { handleDebate, DebateError } from "@/lib/api/debate-handlers";
import {
  PROVIDER_PRESETS, ProviderError, addManualModel, createProvider, deleteProvider, listProviders,
  providerStatusNotice, removeModel, saveFallbackOrder, setDefaultProvider, testProvider, updateProvider,
} from "@/lib/providers";
import { MODEL_PURPOSES, routingPreview } from "@/lib/model-router";
import { AgentAccessError, executeRegisteredAgent, listRegisteredAgents, managePersonalAgent, modelSchema, resolveRegisteredAgent, toolsSchema } from "@/lib/agent-runtime";
import { AGENTS, AGENT_TASK, ENVIRONMENT_AGENT } from "@/lib/agents";
import { generate } from "@/lib/ai";
import { premiumOverview, resolvePremiumAccess } from "@/lib/premium";
import { ROUTING_TECHNIQUES, buildAgentPrompt, routeRequest } from "@/lib/routing";
import { dashboard, exportUserData, learnerSnapshot, logAgentRun, logEvent, portfolio, purgeUserData, recordEvidence, saveDiscovery, suggestConnections } from "@/lib/intel";
import { LENSES, getLens, lensContext } from "@/lib/lenses";
import { dueReviewItems, pickFormat, recordReviewOutcome } from "@/lib/pedagogy";
import { compileAndRun, computeParameterSensitivity, normalizeSpec } from "@/lib/gen-sim";
import type { SimSpec } from "@/lib/gen-sim";
import {
  answerSimulationQuestion,
  buildDeterministicVizConfig,
  orchestrateSimulationGeneration,
  runDomainExpert,
  runModelArchitect,
  runSimulationDirector,
  runSimulationEngineer,
  runVerificationAgent,
  runVisualizationDesigner,
} from "@/lib/sim-agents";
import type { SimDirectorPlan, SimDomainAnalysis, SimLearningMessage, SimVersionSnapshot, ImportedSource, MemoryKind } from "@/lib/types";
import type { SharedContext } from "@/lib/sim-agents";
import {
  MAX_IMPORTS,
  MEMORY_KINDS,
  MemoryError,
  getSharedBrainTree,
  listMemoryItems,
  loadImportedSources,
  memoryBlock,
  mergeImports,
  parseRefs,
} from "@/lib/shared-memory";
import {
  buildSelectedSourcesContext,
  buildSessionSummarySnapshot,
  chunkText,
  extractFromUrl,
  getNotebookSelectedSources,
  listImportableSessions,
  validatePublicSourceUrl,
} from "@/lib/sources";
import { analyzeCanvasWithAi, starterCanvasData } from "@/lib/canvas";
import {
  advanceStoryTurn,
  createStoryScenario,
  executeStoryQuery,
  sanitizeStoryForClient,
  STORY_GENRES,
  verifyStorySolution,
} from "@/lib/story";
import { MODES, getMode, isValidMode } from "@/lib/modes";
import { canFormalize, coverageStats, emptyDiscovery, evaluateStep, formalizeTopic, gradeDiscoveryAssessment, planDiscovery } from "@/lib/discovery";
import type {
  AssessmentItem,
  AssessmentReport,
  AssessmentResult,
  CanvasActivityEntry,
  CanvasCluster,
  CanvasEdge,
  CanvasNode,
  CanvasViewport,
  ChatMessage,
  Controls,
  DiscoveryStep,
  Finding,
  FileNode,
  ForgeVersion,
  LearnedPart,
  LessonPart,
  MissionStep,
  Notes,
  QuizQuestion,
  QuizResult,
  Roadmap,
  SimResult,
  SourceDoc,
  DiscoveryState,
  AbsorbRoadmap,
  StoryGenre,
  StoryHypothesis,
  StoryState,
  StoryWorld,
  WorkspaceSourcePolicy,
} from "@/lib/types";
import {
  compileWorkspaceDirective,
  createInstructionSnapshot,
  emptyWorkspaceInstructions,
  normalizeWorkspaceInstructions,
} from "@/lib/workspace-instructions";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export type Ctx = {
  user: typeof users.$inferSelect;
  resource: string;
  action: string;
  id: string;
  body: Record<string, unknown>;
  query: URLSearchParams;
  method?: string;
};

const nowIso = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

export const BRAINSTORM_MODES = {
  normal: {
    label: "Normal Brainstorm",
    agent: "thinker",
    task: "think",
    blurb: "Open collaboration: frame the problem, generate options, compare trade-offs.",
  },
  scratch: {
    label: "From Scratch",
    agent: "mentor",
    task: "mentor",
    blurb: "You derive it. The mentor asks, checks, and hints — but never answers for you.",
  },
  sparring: {
    label: "Socratic Sparring",
    agent: "challenger",
    task: "challenge",
    blurb: "Your beliefs and arguments get tested: assumptions, counterexamples, costs.",
  },
  strategy: {
    label: "Strategic Planning",
    agent: "strategist",
    task: "think",
    blurb: "Turn an ambition into a sequenced plan with skills, dependencies and risks.",
  },
  research: {
    label: "Research and Exploration",
    agent: "researcher",
    task: "research",
    blurb: "Investigate a subject, organise evidence, map viewpoints, stay honest.",
  },
} as const;

export type BrainstormMode = keyof typeof BRAINSTORM_MODES;

const SCRATCH_STEPS: DiscoveryStep[] = [
  { title: "Find your footing", status: "current", note: "Define the question and what you already know." },
  { title: "Build a working model", status: "upcoming", note: "Make assumptions and connect the pieces." },
  { title: "Pressure-test ideas", status: "upcoming", note: "Look for counterexamples and weak links." },
  { title: "Bring it together", status: "upcoming", note: "Form a defensible explanation in your own words." },
];

const DEFAULT_CONTROLS: Controls = {
  difficulty: 3,
  depth: 3,
  length: 3,
  examples: 2,
  visuals: true,
  socratic: true,
  practice: 3,
  style: "clear",
};

const controlsSchema = z.object({
  difficulty: z.number().min(1).max(5),
  depth: z.number().min(1).max(5),
  length: z.number().min(1).max(5),
  examples: z.number().min(0).max(6),
  visuals: z.boolean(),
  socratic: z.boolean(),
  practice: z.number().min(0).max(5),
  style: z.string().min(1).max(40),
});

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new HttpError(400, result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "));
  }
  return result.data;
}

function text(value: unknown, max = 4000): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function asStringArray(value: unknown, max = 40): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string").map((entry) => entry.slice(0, 300)).slice(0, max);
}

async function touchConcept(userId: string, name: string, domain: string) {
  const clean = name.trim().slice(0, 140);
  if (!clean) return;
  const rows = await db
    .select()
    .from(knowledgeNodes)
    .where(and(eq(knowledgeNodes.userId, userId), sql`lower(${knowledgeNodes.name}) = lower(${clean})`))
    .limit(1);
  if (rows[0]) return;
  await db.insert(knowledgeNodes).values({
    userId,
    name: clean,
    domain: domain || "general",
    summary: "",
    recognition: 0,
    explanation: 0,
    application: 0,
    transfer: 0,
    strength: 0,
    observations: 0,
    status: "learning",
    needsReview: true,
  });
}

/* ------------------------------ shared memory ------------------------------ */

/** Loads the user's own selected sessions as frozen digests. Ownership is enforced per query. */
async function resolveImports(ctx: Ctx, raw: unknown): Promise<ImportedSource[]> {
  try {
    const refs = parseRefs(raw);
    return refs.length ? await loadImportedSources(ctx.user.id, refs) : [];
  } catch (error) {
    if (error instanceof MemoryError) throw new HttpError(error.status, error.message);
    throw error;
  }
}

function materialsOf(sources: SourceDoc[]): string {
  return sources.map((source) => `${source.name}: ${source.excerpt}`).join("\n").slice(0, 11000);
}

/** Imported sessions become source documents on Absorb sessions, clearly labelled as imported. */
function importsAsSources(imports: ImportedSource[], offset: number): SourceDoc[] {
  return imports.map((entry, index) => ({
    id: `imp-${entry.kind}-${entry.id.slice(0, 8)}-${offset + index}`,
    name: `Imported ${entry.subtitle}: ${entry.title}`,
    kind: `imported:${entry.kind}`,
    excerpt: entry.digest,
  }));
}

async function sharedContextFor(ctx: Ctx, imports: ImportedSource[], workspaceDirective = ""): Promise<SharedContext> {
  const snapshot = await learnerSnapshot(ctx.user.id);
  return {
    text: memoryBlock(imports),
    learner: { strong: snapshot.strong, weak: snapshot.weak, mistakes: snapshot.mistakes, goals: snapshot.goals },
    workspaceInstructions: workspaceDirective || undefined,
  };
}

async function brainRoute(ctx: Ctx) {
  if (ctx.action === "branches") {
    return getSharedBrainTree(ctx.user.id);
  }
  if (ctx.action === "preview") {
    const imports = await resolveImports(ctx, ctx.body.refs);
    return { sources: imports, characters: memoryBlock(imports).length, max: MAX_IMPORTS };
  }
  const kindsParam = text(ctx.query.get("kinds"), 120);
  const kinds = kindsParam ? kindsParam.split(",").filter((entry): entry is MemoryKind => MEMORY_KINDS.includes(entry as MemoryKind)) : undefined;
  const items = await listMemoryItems(ctx.user.id, { q: text(ctx.query.get("q"), 120), kinds });
  return { items, max: MAX_IMPORTS };
}

type TeachPayload = {
  reply?: string;
  question?: string;
  check?: { concept?: string; result?: string; note?: string } | null;
  concepts?: string[];
};

type ThinkPayload = {
  reply?: string;
  question?: string;
  findings?: { kind?: string; text?: string }[];
};

type MentorPayload = {
  reply?: string;
  question?: string;
  check?: { concept?: string; result?: string; note?: string } | null;
  advance?: boolean;
  review?: string | null;
};

type CodePayload = {
  reply?: string;
  question?: string;
  plan?: string[];
  files?: { path?: string; language?: string; content?: string }[];
  verification?: string;
};

type GradePayload = {
  score?: number | null;
  feedback?: string;
  strengths?: string[];
  weaknesses?: string[];
  nextSteps?: string[];
  results?: { itemId?: string; score?: number | null; feedback?: string }[];
};

type ReviewPayload = { prompt?: string; rubric?: string; key?: string };
type AssessPayload = { items?: AssessmentItem[] };
type PlanPayload = { roadmap?: Roadmap };
type TransferPayload = { prompt?: string; rubric?: string; key?: string; reply?: string };

function message(role: ChatMessage["role"], body: string, meta?: Record<string, unknown>): ChatMessage {
  return { id: uid(), role, text: body, meta, createdAt: nowIso() };
}

async function runAgent(userId: string, agentId: string, task: string, detail: string, durationMs: number, status = "completed") {
  await logAgentRun(userId, { agent: agentId, task, status, detail, durationMs });
}

async function loadActiveGrounding(ctx: Ctx, notebookId?: string, projectId?: string) {
  let notebookPrompt = "";
  let workspaceDirective = "";
  let sourceUsage: WorkspaceSourcePolicy = "combine_general";
  let citations: {
    citeKey: string;
    sourceId: string;
    sourceName: string;
    chunkId: string;
    location: string;
    excerpt: string;
  }[] = [];

  if (notebookId) {
    const [nb] = await db
      .select()
      .from(notebooks)
      .where(and(eq(notebooks.id, notebookId), eq(notebooks.userId, ctx.user.id)))
      .limit(1);
    if (nb) {
      const normalized = normalizeWorkspaceInstructions(nb.instructions);
      sourceUsage = normalized.sourceUsage;
      workspaceDirective = compileWorkspaceDirective({
        workspaceTitle: nb.title,
        instructions: normalized,
      });
      const nbSources = await getNotebookSelectedSources(ctx.user.id, notebookId);
      const built = buildSelectedSourcesContext(nbSources);
      notebookPrompt = built.promptBlock;
      citations = built.citationCatalog;
    }
  }

  let projectDirective = "";
  if (projectId) {
    const [proj] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, ctx.user.id)))
      .limit(1);
    if (proj) {
      projectDirective = [
        `Active Project Context: ${proj.name} (${proj.mode})`,
        proj.goal ? `Goal: ${proj.goal}` : "",
        proj.personality_instructions ? `Instructions: ${proj.personality_instructions}` : "",
        proj.personality_restrictions ? `Restrictions: ${proj.personality_restrictions}` : "",
        proj.personality_style ? `Style: ${proj.personality_style}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    }
  }

  return { notebookPrompt, citations, projectDirective, workspaceDirective, sourceUsage };
}

/* ---------------------------------- absorb --------------------------------- */

async function absorbCreate(ctx: Ctx) {
  const body = parse(
    z.object({
      topic: z.string().min(2).max(300),
      goal: z.string().max(1200).optional(),
      mode: z.enum(["guided", "intuitive"]).default("guided"),
      controls: controlsSchema.partial().optional(),
      sources: z.array(z.object({ name: z.string().max(200), kind: z.string().max(60), excerpt: z.string().max(4000) })).optional(),
      importRefs: z.unknown().optional(),
      notebookId: z.string().max(80).optional(),
      projectId: z.string().max(80).optional(),
    }),
    ctx.body,
  );
  const controls: Controls = { ...DEFAULT_CONTROLS, ...(body.controls ?? {}) };
  const pasted: SourceDoc[] = (body.sources ?? []).map((source, index) => ({
    id: `src-${index + 1}`,
    name: source.name,
    kind: source.kind,
    excerpt: source.excerpt,
  }));
  const imported = await resolveImports(ctx, body.importRefs);
  const sources: SourceDoc[] = [...pasted, ...importsAsSources(imported, pasted.length)];
  const grounding = await loadActiveGrounding(ctx, body.notebookId, body.projectId);

  if (body.mode === "intuitive") {
    return intuitiveCreate(
      ctx,
      {
        topic: body.topic,
        goal: body.goal,
        sources,
        notebookPrompt: grounding.notebookPrompt,
        projectDirective: grounding.projectDirective,
        workspaceDirective: grounding.workspaceDirective,
        citations: grounding.citations,
      },
      controls,
    );
  }
  const snapshot = await learnerSnapshot(ctx.user.id);
  const lens = getLens(ctx.user.lens);
  const started = Date.now();
  const { data, result } = await generateJson<TeachPayload>({
    task: "teach",
    system: `Reply ONLY with JSON: {"reply": string, "question": string, "check": {"concept": string, "result": "correct|partial|incorrect", "note": string} | null, "concepts": string[]}. "reply" is your teaching move (short). "question" is ONE check-for-understanding question. "check" is set only when the learner actually demonstrated a concept. "concepts" lists new concept names you introduced. If selectedSources are provided, ground explanations in them and cite matching [S#c#] tags accurately. If workspaceInstructions are provided, adapt tone, focus, rules, and source grounding policy strictly to them without overriding factual honesty.`,
    payload: {
      topic: body.topic,
      goal: body.goal ?? "",
      controls,
      known: snapshot.strong,
      weak: snapshot.weak,
      lens: lensContext(lens),
      materials: materialsOf(sources),
      selectedSources: grounding.notebookPrompt || undefined,
      projectContext: grounding.projectDirective || undefined,
      workspaceInstructions: grounding.workspaceDirective || undefined,
    },
  });
  const reply = data?.reply ?? result.text;
  const question = data?.question ?? "";
  const concepts = data?.concepts ?? [];
  for (const concept of concepts) await touchConcept(ctx.user.id, concept, body.topic);

  // Build the roadmap and first lesson part
  const roadmap = await buildRoadmap(body.topic, controls);
  const firstPart = roadmap.parts[0];

  const [session] = await db
    .insert(absorbSessions)
    .values({
      userId: ctx.user.id,
      topic: body.topic,
      goal: body.goal ?? "",
      mode: "guided",
      messages: [
        message("assistant", reply, {
          question,
          provider: result.provider,
          fallback: result.fallback,
          error: result.error,
          materials: sources.map((source) => ({ name: source.name, kind: source.kind })),
          citations: grounding.citations.length ? grounding.citations : undefined,
        }),
      ],
      controls,
      sources,
      concepts,
      roadmap,
      learnedParts: firstPart ? [{ partId: firstPart.id, mastered: false }] : [],
    })
    .returning();
  await runAgent(ctx.user.id, ENVIRONMENT_AGENT.absorb, `Teach ${body.topic}`, `Opened a learning session on "${body.topic}".`, Date.now() - started);
  await logEvent(ctx.user.id, { type: "absorb", refId: session.id, label: body.topic });
  return session;
}

/**
 * Build a structured roadmap of lesson parts for a given topic.
 */
async function buildRoadmap(topic: string, controls: Controls): Promise<{ parts: LessonPart[]; currentPartIndex: number }> {
  const started = Date.now();
  const { data, result } = await generateJson<{
    roadmap: { summary: string; parts: LessonPart[] };
    firstPart: LessonPart;
  }>({
    task: "plan",
    system: `Build a structured learning roadmap for "${topic}". Create exactly 5 lesson parts that progress from fundamentals to application. Each part must have:
  - id: unique string identifier
  - title: short descriptive title
  - content: brief core concept in one sentence
  - explanation: 2-3 sentence explanation
  - example: concrete real-world example
  The roadmap should follow logical progression: fundamentals → core mechanism → key applications → edge cases → synthesis. Return ONLY valid JSON matching this exact schema. Do not include any prose, reasoning, or additional text.`,
    payload: { topic, controls: { difficulty: controls.difficulty, depth: controls.depth } },
  });
  const elapsed = Date.now() - started;
  if (result.fallback || !data) {
    console.warn(`AI roadmap generation fallback after ${elapsed}ms: ${result.text.slice(0, 160)}`);
  }
  const roadmap = data?.roadmap ?? { summary: `Roadmap for ${topic}`, parts: [] };
  // If the AI didn't return proper parts, create minimal defaults
  const parts = Array.isArray(roadmap?.parts) && roadmap.parts.length ? roadmap.parts : [
    {
      id: "part-1",
      title: "Fundamentals",
      content: `The basic principles of ${topic}.`,
      explanation: `This section covers the foundational concepts you need to understand before moving forward.`,
      example: `A simple everyday example of ${topic}.`,
      diagram: undefined,
    },
    {
      id: "part-2",
      title: "Core Mechanism",
      content: `How the main process or formula works.`,
      explanation: `This is the heart of the topic — the rule or algorithm that produces the effect.`,
      example: `A concrete case where the core mechanism is at work.`,
      diagram: undefined,
    },
    {
      id: "part-3",
      title: "Key Applications",
      content: `How to use this concept in real situations.`,
      explanation: `Practical ways the concept applies beyond the classroom or textbook.`,
      example: `A real-world scenario where you would apply what you've learned.`,
      diagram: undefined,
    },
    {
      id: "part-4",
      title: "Edge Cases",
      content: `Where the explanation breaks down or special conditions apply.`,
      explanation: `Understanding limits and exceptions makes your knowledge robust.`,
      example: `A situation where the simple explanation would not work.`,
      diagram: undefined,
    },
    {
      id: "part-5",
      title: "Synthesis & Transfer",
      content: `Bringing it all together and applying to new domains.`,
      explanation: `Connecting the concept to other areas and testing your understanding broadly.`,
      example: `A completely new domain where you could apply this knowledge.`,
      diagram: undefined,
    },
  ];
  const currentPartIndex = 0;
  return { parts, currentPartIndex };
}

/**
 * Generate an application-style quiz question for a topic.
 */
async function generateApplicationQuiz(topic: string, controls: Controls): Promise<QuizQuestion> {
  const started = Date.now();
  const { data, result } = await generateJson<QuizQuestion>({
    task: "plan",
    system: `Generate ONE application-style quiz question about "${topic}". The question must test APPLICATION in an unfamiliar situation — it should NOT just ask for a definition or recall. Use one of these types: "prediction" (predict an outcome), "calculation" (compute a value), "diagnosis" (identify an issue), "real-world" (apply to a new scenario). 

Format the response as valid JSON matching this exact schema:
{
  "id": "string",
  "type": "application" | "prediction" | "calculation" | "diagnosis" | "real-world",
  "prompt": "the question prompt",
  "options": ["A)", "B)", "C)", "D)"],  // optional, 4 options max
  "correct": "the correct answer letter or value",
  "explanation": "brief explanation of why the answer is correct",
  "category": "the application category"
}

Make the prompt specific and scenario-based. Do not include any prose or reasoning outside the JSON.`,
    payload: { topic, difficulty: controls.difficulty },
  });
  const elapsed = Date.now() - started;
  if (result.fallback || !data) {
    console.warn(`AI quiz generation fallback after ${elapsed}ms: ${result.text.slice(0, 160)}`);
  }
  return data ?? {
    id: `quiz-app-${Date.now()}`,
    type: "application",
    prompt: `Apply your understanding of ${topic} to a new scenario.`,
    explanation: "Application question generated.",
    category: "application",
  };
}

async function absorbRespond(ctx: Ctx) {
  const session = await loadSession<AbsorbRow>(ctx, absorbSessions);
  const userText = text(ctx.body.text, 8000);
  if (!userText) throw new HttpError(400, "Write your attempt before continuing.");
  if (session.mode === "intuitive") return intuitiveStep(ctx, session, userText);
  const notebookId = text(ctx.body.notebookId, 80);
  const projectId = text(ctx.body.projectId, 80);
  const grounding = await loadActiveGrounding(ctx, notebookId, projectId);
  const snapshot = await learnerSnapshot(ctx.user.id);
  const lens = getLens(ctx.user.lens);
  const started = Date.now();
  const { data, result } = await generateJson<TeachPayload>({
    task: "teach",
    system: `Reply ONLY with JSON: {"reply": string, "question": string, "check": {"concept": string, "result": "correct|partial|incorrect", "note": string} | null, "concepts": string[]}. "reply" teaches one idea and briefly evaluates the learner's attempt (say exactly what is right and what is wrong). "question" is ONE next question, not a list. "check" is set only when the learner actually demonstrated a concept, and "note" must state the specific reasoning that was right or wrong. If selectedSources are provided, ground claims in them and cite [S#c#] tags verbatim. If workspaceInstructions are provided, follow their persona, rules, and source grounding policy strictly without overriding factual honesty.`,
    payload: {
      topic: session.topic,
      goal: session.goal,
      controls: session.controls,
      learnerText: userText,
      known: snapshot.strong,
      weak: snapshot.weak,
      lens: lensContext(lens),
      materials: materialsOf(session.sources) || undefined,
      selectedSources: grounding.notebookPrompt || undefined,
      projectContext: grounding.projectDirective || undefined,
      workspaceInstructions: grounding.workspaceDirective || undefined,
      history: session.messages.slice(-12).map((entry) => `${entry.role}: ${entry.text}`),
    },
  });

  const reply = data?.reply ?? result.text;
  const question = data?.question ?? "";
  const concepts = data?.concepts ?? [];

  for (const concept of concepts) await touchConcept(ctx.user.id, concept, session.topic);

  // Update roadmap and handle quiz
  const learnedParts = [...(session.learnedParts || [])];
  let currentPartIndex = session.roadmap?.currentPartIndex ?? 0;

  // Mark current part as complete if user answered correctly
  if (data?.check?.concept) {
    const outcome = (data.check.result ?? "partial").toLowerCase();
    // Find the current learned part and mark it
    if (currentPartIndex < learnedParts.length) {
      learnedParts[currentPartIndex] = {
        partId: learnedParts[currentPartIndex]?.partId ?? session.roadmap?.parts[currentPartIndex]?.id ?? `part-${currentPartIndex + 1}`,
        mastered: outcome === "correct",
        quizResult: outcome === "incorrect" ? {
          questionId: `quiz-${currentPartIndex + 1}`,
          userAnswer: userText.slice(0, 500),
          isCorrect: false,
          feedback: data.check.note ?? "",
        } : undefined,
      };
    }
    // Advance to next part if mastered
    if (outcome === "correct") {
      currentPartIndex = Math.min(currentPartIndex + 1, Math.max(0, (session.roadmap?.parts?.length ?? 5) - 1));
    }
  }

  // If we've advanced past all parts, add a final application quiz
  const allPartsMastered = learnedParts.length > 0 && learnedParts.every((p) => p.mastered);
  let finalQuiz = null;
  if (allPartsMastered && currentPartIndex >= (session.roadmap?.parts?.length ?? 5)) {
    finalQuiz = await generateApplicationQuiz(session.topic, session.controls);
  }

  const userMessage = message("user", userText);
  const mentorMessage = message("assistant", reply, {
    question,
    check: data?.check ?? null,
    finalQuiz,
    provider: result.provider,
    fallback: result.fallback,
    error: result.error,
    citations: grounding.citations.length ? grounding.citations : undefined,
  });

  const [updated] = await db
    .update(absorbSessions)
    .set({ messages: [...session.messages, userMessage, mentorMessage], learnedParts, roadmap: { ...(session.roadmap ?? { parts: [], currentPartIndex: 0 }), currentPartIndex }, updatedAt: new Date() })
    .where(eq(absorbSessions.id, session.id))
    .returning();
  await runAgent(ctx.user.id, ENVIRONMENT_AGENT.absorb, `Continue teaching ${session.topic}`, `Checked a learner attempt on "${session.topic}".`, Date.now() - started);
  return updated;
}


/* ------------------- absorb · learn intuitively (discovery) ---------------- */

type IntuitiveCreateBody = {
  topic: string;
  goal?: string;
  sources?: SourceDoc[];
  notebookPrompt?: string;
  projectDirective?: string;
  workspaceDirective?: string;
  citations?: {
    citeKey: string;
    sourceId: string;
    sourceName: string;
    chunkId: string;
    location: string;
    excerpt: string;
  }[];
};

async function intuitiveCreate(ctx: Ctx, body: IntuitiveCreateBody, controls: Controls) {
  const snapshot = await learnerSnapshot(ctx.user.id);
  const started = Date.now();
  const combinedMaterials = [materialsOf(body.sources ?? []), body.notebookPrompt ?? "", body.projectDirective ?? "", body.workspaceDirective ?? ""].filter(Boolean).join("\n\n").slice(0, 14000);
  const plan = await planDiscovery({ topic: body.topic, goal: body.goal ?? "", known: snapshot.strong, weak: snapshot.weak, materials: combinedMaterials });
  const discovery = plan.discovery;
  const first = message("assistant", plan.opening, {
    question: plan.opening,
    kind: "discovery",
    stage: 0,
    stageKey: "observe",
    provider: plan.provider,
    fallback: plan.fallback,
    error: plan.error,
    citations: body.citations?.length ? body.citations : undefined,
  });
  const [session] = await db
    .insert(absorbSessions)
    .values({
      userId: ctx.user.id,
      topic: body.topic,
      goal: body.goal ?? "",
      mode: "intuitive",
      messages: [first],
      controls,
      sources: body.sources ?? [],
      concepts: [],
      discovery,
    })
    .returning();
  await runAgent(ctx.user.id, ENVIRONMENT_AGENT.absorb, `Discovery: ${body.topic}`, `Planned ${discovery.objectives.length} coverage objectives with ${discovery.prerequisites.length} prerequisites.`, Date.now() - started);
  await logEvent(ctx.user.id, { type: "absorb-discovery", refId: session.id, label: body.topic });
  return session;
}

async function intuitiveStep(ctx: Ctx, session: AbsorbRow, userText: string) {
  const state = (session.discovery ?? emptyDiscovery()) as DiscoveryState;
  const intentBody = text(ctx.body.intent, 20);
  const intent = intentBody === "hint" || intentBody === "finish" ? intentBody : "continue";
  const grounding = await loadActiveGrounding(ctx, text(ctx.body.notebookId, 80), text(ctx.body.projectId, 80));
  const combinedMaterials = [materialsOf(session.sources), grounding.notebookPrompt, grounding.projectDirective, grounding.workspaceDirective].filter(Boolean).join("\n\n").slice(0, 14000);
  const started = Date.now();
  const outcome = await evaluateStep({
    topic: session.topic,
    goal: session.goal,
    state,
    learnerText: userText,
    intent,
    controls: session.controls as unknown as Record<string, unknown>,
    history: session.messages.map((entry) => `${entry.role}: ${entry.text}`),
    materials: combinedMaterials,
  });

  const userMessage = message("user", userText);
  const replyText = intent === "hint" ? [outcome.feedback, outcome.question].filter(Boolean).join("\n\n") : [outcome.feedback, outcome.question].filter(Boolean).join("\n\n");
  const botMessage = message("assistant", replyText, {
    question: outcome.question,
    kind: intent === "hint" ? "hint" : "discovery",
    stage: outcome.state.stage,
    stageKey: stageKeyFor(outcome.state.stage),
    verdict: outcome.verdict,
    mistake: outcome.mistake,
    provider: outcome.provider,
    fallback: outcome.fallback,
    error: outcome.error,
    citations: grounding.citations.length ? grounding.citations : undefined,
  });

  const discovery = outcome.state;
  if (discovery.formalization) {
    discovery.objectives = discovery.objectives.map((objective) => ({ ...objective, status: objective.status === "derived" ? "formalized" : objective.status }));
  }

  const [updated] = await db
    .update(absorbSessions)
    .set({ messages: [...session.messages, userMessage, botMessage], discovery, updatedAt: new Date() })
    .where(eq(absorbSessions.id, session.id))
    .returning();

  if (outcome.verdict === "correct" || outcome.verdict === "partial") {
    await recordEvidence(ctx.user.id, {
      concept: session.topic,
      domain: session.topic,
      kind: "explanation",
      correct: outcome.verdict === "correct",
      source: "absorb:intuitive",
      note: outcome.mistake || `Discovery stage: ${stageLabelFor(discovery.stage)}`,
    });
  } else {
    await recordEvidence(ctx.user.id, {
      concept: session.topic,
      domain: session.topic,
      kind: "explanation",
      correct: true,
      verified: false,
      source: "absorb:intuitive",
      note: outcome.mistake ? `Unresolved: ${outcome.mistake}` : "Discovery attempt — not yet demonstrated.",
    });
  }

  await runAgent(ctx.user.id, ENVIRONMENT_AGENT.absorb, `Discovery step: ${session.topic}`, `${stageLabelFor(discovery.stage)} · verdict ${outcome.verdict}${outcome.advanced ? " · advanced" : ""}.`, Date.now() - started, outcome.verdict === "incorrect" ? "needs-revision" : "completed");
  return updated;
}

function stageKeyFor(index: number): string {
  return ["observe", "wonder", "predict", "experiment", "discover", "hypothesize", "challenge", "derive", "formalize", "master"][Math.min(Math.max(index, 0), 9)];
}

function stageLabelFor(index: number): string {
  return stageKeyFor(index);
}

async function intuitiveExperiment(ctx: Ctx) {
  const session = await loadSession<AbsorbRow>(ctx, absorbSessions);
  if (session.mode !== "intuitive") throw new HttpError(400, "Experiments belong to Learn Intuitively sessions.");
  const simAccess = resolvePremiumAccess(ctx.user.plan, "simulationStudio");
  if (simAccess.locked) throw new HttpError(402, simAccess.reason);
  const simId = text(ctx.body.simulationId, 60);
  if (!simId) throw new HttpError(400, "Choose one of your generated simulations for this experiment.");
  const [simulation] = await db
    .select()
    .from(generatedSimulations)
    .where(and(eq(generatedSimulations.id, simId), eq(generatedSimulations.userId, ctx.user.id)))
    .limit(1);
  if (!simulation) throw new HttpError(404, "That simulation is not in your library.");
  const params = (ctx.body.params ?? {}) as Record<string, number>;
  // Validated computation only — never an AI-generated number.
  const result = compileAndRun(simulation.spec, params);
  const prediction = text(ctx.body.prediction, 600);
  const discovery = (session.discovery ?? emptyDiscovery()) as DiscoveryState;
  discovery.experiments = [
    ...discovery.experiments,
    {
      id: uid(),
      model: simulation.id,
      modelName: simulation.title,
      params: result.params,
      summary: simulation.spec.summary || simulation.spec.explanation.slice(0, 300),
      metrics: result.metrics,
      prediction,
      createdAt: nowIso(),
    },
  ].slice(-12);
  if (prediction) discovery.predictions = [...discovery.predictions, prediction].slice(-40);
  if (discovery.stage === 2) discovery.stage = 3;
  if (discovery.stage === 3) discovery.stage = 4;
  const botMessage = message("assistant", `${simulation.title} — validated computation.\n\n${simulation.spec.summary}\n\n${prediction ? `Your prediction: "${prediction}". Compare it with the measured values, then tell me what pattern you notice.` : "What pattern do you notice in those numbers?"}`, {
    question: "What pattern do you notice, and what does it suggest about the relationship?",
    kind: "experiment",
    stage: discovery.stage,
    stageKey: stageKeyFor(discovery.stage),
    provider: "validated-simulation",
    metrics: result.metrics,
  });
  const [updated] = await db
    .update(absorbSessions)
    .set({ discovery, messages: [...session.messages, message("user", `Ran ${simulation.title} with ${JSON.stringify(result.params)}.`), botMessage], updatedAt: new Date() })
    .where(eq(absorbSessions.id, session.id))
    .returning();
  await logEvent(ctx.user.id, { type: "experiment", refId: session.id, label: simulation.title });
  return { session: updated, result };
}

async function intuitiveFormalize(ctx: Ctx) {
  const session = await loadSession<AbsorbRow>(ctx, absorbSessions);
  if (session.mode !== "intuitive") throw new HttpError(400, "Formalisation belongs to Learn Intuitively sessions.");
  const discovery = (session.discovery ?? emptyDiscovery()) as DiscoveryState;
  if (!canFormalize(discovery)) {
    throw new HttpError(409, "Not yet — make a discovery in your own words first. Formal terminology arrives after you have derived something.");
  }
  const started = Date.now();
  const output = await formalizeTopic({ topic: session.topic, goal: session.goal, state: discovery });
  if (!output.formalization) {
    throw new HttpError(503, output.error ?? "The established explanation could not be produced right now.");
  }
  discovery.formalization = output.formalization;
  discovery.assessment = output.assessment;
  discovery.stage = Math.max(discovery.stage, 8);
  discovery.objectives = discovery.objectives.map((objective) => ({
    ...objective,
    status: objective.status === "derived" ? "formalized" : objective.status === "unexplored" ? "formalized" : objective.status,
  }));
  const text = [
    `ESTABLISHED ACCOUNT\n${output.formalization.explanation}`,
    output.formalization.terminology.length ? `TERMINOLOGY\n${output.formalization.terminology.join(" · ")}` : "",
    output.formalization.equations.length ? `EQUATIONS\n${output.formalization.equations.join("\n")}` : "",
    output.formalization.evidence.length ? `EVIDENCE\n${output.formalization.evidence.join("\n")}` : "",
    output.formalization.comparison ? `YOUR DERIVATION VS THE ACCEPTED ACCOUNT\n${output.formalization.comparison}` : "",
    output.assessment?.retrieval.length ? `RETRIEVAL QUESTIONS\n${output.assessment.retrieval.map((question, index) => `${index + 1}. ${question}`).join("\n")}` : "",
    output.assessment?.applications.length ? `UNFAMILIAR APPLICATIONS\n${output.assessment.applications.map((question, index) => `${index + 1}. ${question}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  const botMessage = message("assistant", text, {
    question: "Answer the retrieval and application questions in the assessment panel to complete this topic.",
    kind: "formalization",
    stage: discovery.stage,
    stageKey: "formalize",
    provider: output.provider,
    fallback: output.fallback,
    error: output.error,
  });
  const [updated] = await db
    .update(absorbSessions)
    .set({ discovery, messages: [...session.messages, botMessage], updatedAt: new Date() })
    .where(eq(absorbSessions.id, session.id))
    .returning();
  await recordEvidence(ctx.user.id, {
    concept: session.topic,
    domain: session.topic,
    kind: "explanation",
    correct: true,
    source: "absorb:intuitive",
    note: "Reached the formalisation stage after independent derivation.",
  });
  await runAgent(ctx.user.id, ENVIRONMENT_AGENT.absorb, `Formalised ${session.topic}`, `Presented the established account and 4-9 practice questions.`, Date.now() - started);
  return updated;
}

async function intuitiveAssessment(ctx: Ctx) {
  const session = await loadSession<AbsorbRow>(ctx, absorbSessions);
  if (session.mode !== "intuitive") throw new HttpError(400, "Assessment belongs to Learn Intuitively sessions.");
  const discovery = (session.discovery ?? emptyDiscovery()) as DiscoveryState;
  if (!discovery.assessment) throw new HttpError(409, "The mastery assessment appears after formalisation.");
  const answers = Array.isArray(ctx.body.answers)
    ? (ctx.body.answers as { prompt?: unknown; answer?: unknown }[])
        .filter((entry) => typeof entry?.prompt === "string" && typeof entry?.answer === "string")
        .map((entry) => ({ prompt: String(entry.prompt).slice(0, 600), answer: String(entry.answer).slice(0, 4000) }))
    : [];
  if (!answers.length) throw new HttpError(400, "Answer at least one question.");
  const graded = await gradeDiscoveryAssessment({ topic: session.topic, assessment: discovery.assessment, answers });
  discovery.assessment = graded.assessment;
  if (graded.assessment.done && (graded.assessment.score ?? 0) >= 0.6) discovery.stage = 9;
  const [updated] = await db
    .update(absorbSessions)
    .set({ discovery, updatedAt: new Date() })
    .where(eq(absorbSessions.id, session.id))
    .returning();
  for (const entry of graded.assessment.answers) {
    const flagged = /incorrect|wrong|missing|not\b/i.test(entry.feedback) && !/correct/i.test(entry.feedback.slice(0, 40));
    await recordEvidence(ctx.user.id, {
      concept: session.topic,
      domain: session.topic,
      kind: "application",
      correct: !flagged,
      verified: !graded.fallback && graded.assessment.score !== null,
      source: "absorb:intuitive",
      note: entry.feedback.slice(0, 300) || entry.prompt.slice(0, 200),
    });
  }
  return updated;
}

async function intuitiveUpdate(ctx: Ctx) {
  const session = await loadSession<AbsorbRow>(ctx, absorbSessions);
  if (session.mode !== "intuitive") throw new HttpError(400, "This session has no discovery workspace.");
  const discovery = (session.discovery ?? emptyDiscovery()) as DiscoveryState;
  if (Array.isArray(ctx.body.observations)) discovery.observations = asStringArray(ctx.body.observations, 40);
  if (Array.isArray(ctx.body.assumptions)) discovery.assumptions = asStringArray(ctx.body.assumptions, 40);
  if (Array.isArray(ctx.body.discoveries)) discovery.discoveries = asStringArray(ctx.body.discoveries, 40);
  if (Array.isArray(ctx.body.misconceptions)) discovery.misconceptions = asStringArray(ctx.body.misconceptions, 40);
  if (Array.isArray(ctx.body.objectives)) {
    for (const entry of ctx.body.objectives as { id?: unknown; status?: unknown }[]) {
      const target = discovery.objectives.find((objective) => objective.id === entry.id);
      if (target && typeof entry.status === "string" && ["unexplored", "exploring", "derived", "formalized"].includes(entry.status)) {
        target.status = entry.status as typeof target.status;
      }
    }
  }
  if (typeof ctx.body.stage === "number" && ctx.body.stage >= 0 && ctx.body.stage <= 9) {
    discovery.stage = Math.floor(ctx.body.stage);
  }
  const [updated] = await db
    .update(absorbSessions)
    .set({ discovery, updatedAt: new Date() })
    .where(eq(absorbSessions.id, session.id))
    .returning();
  return updated;
}

/* -------------------------------- brainstorm ------------------------------- */

async function brainstormCreate(ctx: Ctx) {
  const body = parse(
    z.object({
      mode: z.enum(["normal", "scratch", "sparring", "strategy", "research"]),
      problem: z.string().min(3).max(3000),
      title: z.string().max(200).optional(),
      importRefs: z.unknown().optional(),
      notebookId: z.string().max(80).optional(),
      projectId: z.string().max(80).optional(),
    }),
    ctx.body,
  );
  const imported = await resolveImports(ctx, body.importRefs);
  const grounding = await loadActiveGrounding(ctx, body.notebookId, body.projectId);
  const mode = BRAINSTORM_MODES[body.mode];
  const snapshot = await learnerSnapshot(ctx.user.id);
  const started = Date.now();
  const isScratch = body.mode === "scratch";

  const { data, result } = await generateJson<MentorPayload & ThinkPayload>({
    task: mode.task as "mentor",
    system: isScratch
      ? `Reply ONLY with JSON: {"reply": string, "question": string, "check": null, "advance": false, "review": null}. NEVER give the answer, the final formula or the unreached next step. "reply" acknowledges and evaluates the user's reasoning in at most three sentences. "question" is exactly ONE question that moves their thinking forward. Respect workspaceInstructions if provided.`
      : `Reply ONLY with JSON: {"reply": string, "question": string, "findings": [{"kind": "fact|opinion|assumption|hypothesis|uncertainty", "text": string}]}. "reply" is substantive but focused. "question" is ONE next question. "findings" lists at most three labelled insights from this turn. When selectedSources are present, cite [S#c#] tags cleanly. When workspaceInstructions are present, adhere to their purpose, tone, rules, and source grounding policy.`,
    payload: {
      mode: body.mode,
      problem: body.problem,
      known: snapshot.strong,
      weak: snapshot.weak,
      goals: snapshot.goals,
      sharedMemory: memoryBlock(imported) || undefined,
      selectedSources: grounding.notebookPrompt || undefined,
      projectContext: grounding.projectDirective || undefined,
      workspaceInstructions: grounding.workspaceDirective || undefined,
      history: [],
    },
  });

  const reply = data?.reply ?? result.text;
  const question = data?.question ?? "";
  const first = message("assistant", reply, {
    question,
    provider: result.provider,
    fallback: result.fallback,
    error: result.error,
    mode: body.mode,
    citations: grounding.citations.length ? grounding.citations : undefined,
  });

  const [session] = await db
    .insert(brainstormSessions)
    .values({
      userId: ctx.user.id,
      mode: body.mode,
      title: body.title?.trim() || body.problem.slice(0, 62),
      problem: body.problem,
      status: "in_progress",
      currentStep: 0,
      steps: isScratch ? SCRATCH_STEPS : [],
      messages: [first],
      notes: { known: [], assumptions: [], discoveries: [], corrections: [], questions: [] },
      findings: [],
      imports: imported,
    })
    .returning();
  await runAgent(ctx.user.id, mode.agent, `${mode.label}: ${session.title}`, `Opened a ${mode.label.toLowerCase()} session.`, Date.now() - started);
  await logEvent(ctx.user.id, { type: "brainstorm", refId: session.id, label: session.title });
  return session;
}

async function brainstormRespond(ctx: Ctx) {
  const session = await loadSession<ThinkRow>(ctx, brainstormSessions);
  const userText = text(ctx.body.text, 8000);
  if (!userText) throw new HttpError(400, "Write your reasoning before continuing.");
  const mode = BRAINSTORM_MODES[(session.mode as BrainstormMode) ?? "normal"];
  const intent = text(ctx.body.intent, 20) || "continue";
  const grounding = await loadActiveGrounding(ctx, text(ctx.body.notebookId, 80), text(ctx.body.projectId, 80));
  const snapshot = await learnerSnapshot(ctx.user.id);
  const started = Date.now();

  const { data, result } = await generateJson<MentorPayload & ThinkPayload>({
    task: mode.task as "mentor",
    system:
      session.mode === "scratch"
        ? `Reply ONLY with JSON: {"reply": string, "question": string, "check": {"concept": string, "result": "correct|partial|incorrect", "note": string} | null, "advance": boolean, "review": string | null}. NEVER give the ready-made answer. Acknowledge correct reasoning precisely, pinpoint the exact faulty inference when wrong, separate right from wrong when partial, and when the user is stuck give a hint that starts small. Ask exactly ONE question. Set "advance" true only when the user's reasoning genuinely earned the next step. Provide "review" only when the user has given a complete, defensible account of their own derivation. Respect workspaceInstructions if provided.`
        : session.mode === "sparring"
          ? `Reply ONLY with JSON: {"reply": string, "question": string, "findings": [{"kind": "fact|opinion|assumption|hypothesis|uncertainty", "text": string}]}. Challenge the reasoning, never the person. Find the load-bearing assumption, the counterexample, the missing evidence and the cost of being wrong. Ask exactly ONE question. When selectedSources are present, cite [S#c#] tags cleanly. Follow workspaceInstructions if provided.`
          : `Reply ONLY with JSON: {"reply": string, "question": string, "findings": [{"kind": "fact|opinion|assumption|hypothesis|uncertainty", "text": string}]}. Be a rigorous thinking partner: structure the problem, offer distinct options, weigh trade-offs, and label what is fact, assumption or uncertainty. Ask exactly ONE question. When selectedSources are present, cite [S#c#] tags cleanly. Follow workspaceInstructions if provided.`,
    payload: {
      mode: session.mode,
      problem: session.problem,
      userText,
      intent,
      notes: session.notes,
      known: snapshot.strong,
      weak: snapshot.weak,
      sharedMemory: memoryBlock(session.imports) || undefined,
      selectedSources: grounding.notebookPrompt || undefined,
      projectContext: grounding.projectDirective || undefined,
      workspaceInstructions: grounding.workspaceDirective || undefined,
      history: session.messages.slice(-14).map((entry) => `${entry.role}: ${entry.text}`),
    },
  });

  const reply = data?.reply ?? result.text;
  const question = data?.question ?? "";
  const userMessage = message("user", userText);
  const mentorMessage = message("assistant", reply, {
    question,
    provider: result.provider,
    fallback: result.fallback,
    error: result.error,
    kind: intent === "hint" ? "hint" : session.mode === "scratch" ? "mentor" : "reply",
    citations: grounding.citations.length ? grounding.citations : undefined,
  });

  const findings: Finding[] = (data?.findings ?? [])
    .filter((entry) => entry && typeof entry.text === "string")
    .slice(0, 4)
    .map((entry) => ({
      kind: (["fact", "opinion", "assumption", "hypothesis", "uncertainty"].includes(entry.kind ?? "") ? entry.kind : "uncertainty") as Finding["kind"],
      text: (entry.text ?? "").slice(0, 400),
    }));

  if (data?.check?.concept) {
    const outcome = (data.check.result ?? "partial").toLowerCase();
    await recordEvidence(ctx.user.id, {
      concept: data.check.concept,
      domain: session.mode,
      kind: outcome === "incorrect" ? "explanation" : "application",
      correct: outcome !== "incorrect",
      source: `brainstorm:${session.mode}`,
      note: data.check.note ?? "",
    });
  } else {
    await recordEvidence(ctx.user.id, {
      concept: session.title,
      domain: session.mode,
      kind: "explanation",
      correct: true,
      verified: false,
      source: `brainstorm:${session.mode}`,
      note: "Reasoning attempt — not independently graded.",
    });
  }

  const completed = typeof data?.review === "string" && data.review.trim().length > 60;
  const nextStep = session.mode === "scratch" && data?.advance ? Math.min(session.currentStep + 1, SCRATCH_STEPS.length - 1) : session.currentStep;
  const steps = session.mode === "scratch"
    ? session.steps.map((step, index) => ({
        ...step,
        status: (completed || index < nextStep ? "complete" : index === nextStep ? "current" : "upcoming") as DiscoveryStep["status"],
      }))
    : session.steps;

  const [updated] = await db
    .update(brainstormSessions)
    .set({
      messages: [...session.messages, userMessage, mentorMessage],
      findings: [...session.findings, ...findings].slice(-40),
      currentStep: nextStep,
      steps,
      status: completed ? "completed" : "in_progress",
      review: completed ? (data?.review ?? null) : session.review,
      updatedAt: new Date(),
    })
    .where(eq(brainstormSessions.id, session.id))
    .returning();

  if (completed) {
    await saveDiscovery(ctx.user.id, {
      title: `Derivation: ${session.title}`,
      body: `${session.problem}\n\n${data?.review ?? ""}`,
      kind: "derivation",
      source: "From Scratch",
      tags: [session.mode],
    });
  }
  await runAgent(ctx.user.id, mode.agent, `${mode.label}: ${session.title}`, `Reviewed a turn in "${session.title}".`, Date.now() - started);
  return updated;
}

async function brainstormPatch(ctx: Ctx) {
  const session = await loadSession<ThinkRow>(ctx, brainstormSessions);
  const notes = ctx.body.notes as Partial<Notes> | undefined;
  const currentStep = typeof ctx.body.currentStep === "number" ? ctx.body.currentStep : null;
  const changes: Partial<typeof brainstormSessions.$inferInsert> = { updatedAt: new Date() };
  if (notes && typeof notes === "object") {
    const base: Notes = session.notes;
    const merged: Notes = { ...base };
    for (const key of ["known", "assumptions", "discoveries", "corrections", "questions"] as const) {
      if (Array.isArray(notes[key])) merged[key] = asStringArray(notes[key], 60);
    }
    changes.notes = merged;
  }
  if (currentStep !== null && currentStep >= 0 && currentStep < session.steps.length) {
    changes.currentStep = currentStep;
    changes.steps = session.steps.map((step, index) => ({
      ...step,
      status: (index < currentStep ? "complete" : index === currentStep ? "current" : "upcoming") as DiscoveryStep["status"],
    }));
  }
  const [updated] = await db.update(brainstormSessions).set(changes).where(eq(brainstormSessions.id, session.id)).returning();
  return updated;
}

/* ---------------------------------- forge ---------------------------------- */

async function forgeCreate(ctx: Ctx) {
  const body = parse(
    z.object({
      name: z.string().min(2).max(120),
      goal: z.string().min(3).max(2000),
      mode: z.enum(["learning", "builder"]).default("builder"),
      stack: z.string().max(80).default("TypeScript"),
      importRefs: z.unknown().optional(),
      notebookId: z.string().max(80).optional(),
      projectId: z.string().max(80).optional(),
    }),
    ctx.body,
  );
  const imported = await resolveImports(ctx, body.importRefs);
  const grounding = await loadActiveGrounding(ctx, body.notebookId, body.projectId);
  const snapshot = await learnerSnapshot(ctx.user.id);
  const started = Date.now();
  const { data, result } = await generateJson<CodePayload>({
    task: "code",
    system: `Reply ONLY with JSON: {"reply": string, "question": string, "plan": string[], "files": [{"path": string, "language": string, "content": string}], "verification": string}. Never claim code was executed or tested. In builder mode propose the smallest complete first version; in learning mode do NOT write the solution — ask the learner to write it. Ground specs in selectedSources when provided. Follow workspaceInstructions when provided.`,
    payload: {
      goal: body.goal,
      name: body.name,
      stack: body.stack,
      mode: body.mode,
      known: snapshot.strong,
      weak: snapshot.weak,
      sharedMemory: memoryBlock(imported) || undefined,
      selectedSources: grounding.notebookPrompt || undefined,
      projectContext: grounding.projectDirective || undefined,
      workspaceInstructions: grounding.workspaceDirective || undefined,
    },
  });

  let files: FileNode[] = (data?.files ?? []).flatMap((file) => {
    if (!file || typeof file.path !== "string") return [];
    return [
      {
        path: file.path.slice(0, 200),
        language: (file.language ?? body.stack).slice(0, 40),
        content: (file.content ?? "").slice(0, 20000),
      },
    ];
  });

  if (files.length === 0 && body.mode === "builder") {
    const isHtml = /html|web/i.test(body.stack);
    files = [
      isHtml
        ? {
            path: "index.html",
            language: "html",
            content: `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8" />\n  <title>${body.name}</title>\n  <style>\n    body { font-family: system-ui, sans-serif; margin: 24px; background: #0f141c; color: #f3f5f7; }\n    .card { border: 1px solid #252d38; border-radius: 12px; padding: 18px; max-width: 480px; }\n  </style>\n</head>\n<body>\n  <div class="card">\n    <h2>${body.name}</h2>\n    <p>${body.goal}</p>\n  </div>\n</body>\n</html>`,
          }
        : {
            path: /py/i.test(body.stack) ? "main.py" : "src/index.ts",
            language: body.stack,
            content: `// ${body.name}\n// Goal: ${body.goal}\n\nexport function init() {\n  return "${body.name.replace(/"/g, "")}";\n}\n`,
          },
    ];
  }

  const [project] = await db
    .insert(forgeProjects)
    .values({
      userId: ctx.user.id,
      name: body.name,
      goal: body.goal,
      mode: body.mode,
      stack: body.stack,
      files,
      history: [],
      imports: imported,
      messages: [
        message("assistant", data?.reply ?? result.text, {
          question: data?.question ?? "",
          plan: data?.plan ?? [],
          verification: data?.verification ?? "",
          provider: result.provider,
          fallback: result.fallback,
          error: result.error,
          citations: grounding.citations.length ? grounding.citations : undefined,
        }),
      ],
    })
    .returning();
  await runAgent(ctx.user.id, ENVIRONMENT_AGENT.forge_builder, `Start project ${body.name}`, `Created a ${body.mode} project scaffold.`, Date.now() - started);
  await logEvent(ctx.user.id, { type: "forge", refId: project.id, label: body.name });
  return project;
}

async function forgeRespond(ctx: Ctx) {
  const project = await loadSession<ForgeRow>(ctx, forgeProjects);
  const userText = text(ctx.body.text, 8000);
  if (!userText) throw new HttpError(400, "Describe what you want to build or ask a question first.");
  const grounding = await loadActiveGrounding(ctx, text(ctx.body.notebookId, 80), text(ctx.body.projectId, 80));
  const started = Date.now();
  const { data, result } = await generateJson<CodePayload>({
    task: "code",
    system: `Reply ONLY with JSON: {"reply": string, "question": string, "plan": string[], "files": [{"path": string, "language": string, "content": string}], "verification": string}. Inspect before changing. "files" must contain the complete new content of each file you change. "verification" lists the exact commands the USER should run to prove it works. Never state that anything was executed, tested or verified unless it truly was. Respect project personality/instructions, workspaceInstructions, and selectedSources when provided.`,
    payload: {
      goal: project.goal,
      name: project.name,
      stack: project.stack,
      mode: project.mode,
      userText,
      currentFiles: project.files,
      personality: project.personality,
      sharedMemory: memoryBlock(project.imports) || undefined,
      selectedSources: grounding.notebookPrompt || undefined,
      projectContext: grounding.projectDirective || undefined,
      workspaceInstructions: grounding.workspaceDirective || undefined,
      history: project.messages.slice(-10).map((entry) => `${entry.role}: ${entry.text}`),
    },
  });

  const proposed: FileNode[] = (data?.files ?? []).flatMap((file) => {
    if (!file || typeof file.path !== "string") return [];
    return [
      {
        path: file.path.slice(0, 200),
        language: (file.language ?? project.stack).slice(0, 40),
        content: (file.content ?? "").slice(0, 20000),
      },
    ];
  });

  let files = project.files;
  let history = project.history;
  if (proposed.length) {
    const merged = new Map(project.files.map((file) => [file.path, file]));
    for (const file of proposed) merged.set(file.path, file);
    files = [...merged.values()];
    const version: ForgeVersion = {
      id: uid(),
      label: `Version ${project.history.length + 1}`,
      note: data?.plan?.join(" · ") || data?.reply?.slice(0, 200) || "Updated files",
      createdAt: nowIso(),
      files: [...files],
    };
    history = [...project.history, version];
  }

  const userMessage = message("user", userText);
  const mentorMessage = message("assistant", data?.reply ?? result.text, {
    question: data?.question ?? "",
    plan: data?.plan ?? [],
    verification: data?.verification ?? "",
    changedFiles: proposed.map((file) => file.path),
    provider: result.provider,
    fallback: result.fallback,
    error: result.error,
    citations: grounding.citations.length ? grounding.citations : undefined,
  });

  const [updated] = await db
    .update(forgeProjects)
    .set({ files, history, messages: [...project.messages, userMessage, mentorMessage], updatedAt: new Date() })
    .where(eq(forgeProjects.id, project.id))
    .returning();
  await runAgent(ctx.user.id, project.mode === "learning" ? ENVIRONMENT_AGENT.forge_learning : ENVIRONMENT_AGENT.forge_builder, `Work on ${project.name}`, `Produced ${proposed.length} file change(s) in "${project.name}".`, Date.now() - started);
  return updated;
}

async function forgeSetMode(ctx: Ctx) {
  const project = await loadSession<ForgeRow>(ctx, forgeProjects);
  const mode = text(ctx.body.mode, 20);
  if (mode !== "builder" && mode !== "learning") throw new HttpError(400, "Unknown Forge mode.");
  const [updated] = await db
    .update(forgeProjects)
    .set({ mode, updatedAt: new Date() })
    .where(eq(forgeProjects.id, project.id))
    .returning();
  await logEvent(ctx.user.id, { type: "forge-mode", refId: project.id, label: mode });
  return updated;
}

async function forgeRestore(ctx: Ctx) {
  const project = await loadSession<ForgeRow>(ctx, forgeProjects);
  const versionId = text(ctx.body.versionId, 60);
  const version = project.history.find((entry) => entry.id === versionId);
  if (!version) throw new HttpError(404, "That version is not in this project's history.");
  const [updated] = await db
    .update(forgeProjects)
    .set({ files: version.files, updatedAt: new Date() })
    .where(eq(forgeProjects.id, project.id))
    .returning();
  await logEvent(ctx.user.id, { type: "forge-restore", refId: project.id, label: version.label });
  return updated;
}

async function forgeSaveFile(ctx: Ctx) {
  const project = await loadSession<ForgeRow>(ctx, forgeProjects);
  const path = text(ctx.body.path, 200);
  if (!path) throw new HttpError(400, "File path is required.");
  const language = text(ctx.body.language, 40) || project.stack;
  const content = typeof ctx.body.content === "string" ? ctx.body.content.slice(0, 40000) : "";
  const merged = new Map(project.files.map((file) => [file.path, file]));
  merged.set(path, { path, language, content });
  const files = [...merged.values()];
  const version: ForgeVersion = {
    id: uid(),
    label: `Manual edit ${project.history.length + 1}`,
    note: `Edited ${path}`,
    createdAt: nowIso(),
    files: [...files],
  };
  const [updated] = await db
    .update(forgeProjects)
    .set({ files, history: [...project.history, version], updatedAt: new Date() })
    .where(eq(forgeProjects.id, project.id))
    .returning();
  return updated;
}

const DEFAULT_FORGE_PERSONALITY = {
  personalityName: "default",
  personalityRole: "assistant",
  personalityTraits: "analytical",
  personalityInstructions: "",
  personalityStyle: "clear",
  personalityGoals: "",
  personalityRestrictions: "",
  personalityTechnicalPreferences: [] as string[],
};

async function forgePersonalityRoute(ctx: Ctx) {
  const targetId = ctx.id || text(ctx.body.projectId, 80);
  const [row] = targetId
    ? await db.select().from(forgeProjects).where(and(eq(forgeProjects.id, targetId), eq(forgeProjects.userId, ctx.user.id))).limit(1)
    : await db.select().from(forgeProjects).where(eq(forgeProjects.userId, ctx.user.id)).orderBy(desc(forgeProjects.updatedAt)).limit(1);

  if (ctx.action === "reset") {
    if (row) {
      await db.update(forgeProjects).set({ personality: DEFAULT_FORGE_PERSONALITY, updatedAt: new Date() }).where(eq(forgeProjects.id, row.id));
    }
    return DEFAULT_FORGE_PERSONALITY;
  }

  if (ctx.action === "update") {
    const merged = {
      ...DEFAULT_FORGE_PERSONALITY,
      ...(row?.personality ?? {}),
      ...(typeof ctx.body.personalityName === "string" ? { personalityName: ctx.body.personalityName.slice(0, 80) } : {}),
      ...(typeof ctx.body.personalityRole === "string" ? { personalityRole: ctx.body.personalityRole.slice(0, 80) } : {}),
      ...(typeof ctx.body.personalityTraits === "string" ? { personalityTraits: ctx.body.personalityTraits.slice(0, 120) } : {}),
      ...(typeof ctx.body.personalityInstructions === "string" ? { personalityInstructions: ctx.body.personalityInstructions.slice(0, 4000) } : {}),
      ...(typeof ctx.body.personalityStyle === "string" ? { personalityStyle: ctx.body.personalityStyle.slice(0, 40) } : {}),
      ...(typeof ctx.body.personalityGoals === "string" ? { personalityGoals: ctx.body.personalityGoals.slice(0, 1200) } : {}),
      ...(typeof ctx.body.personalityRestrictions === "string" ? { personalityRestrictions: ctx.body.personalityRestrictions.slice(0, 2000) } : {}),
      ...(Array.isArray(ctx.body.personalityTechnicalPreferences)
        ? { personalityTechnicalPreferences: asStringArray(ctx.body.personalityTechnicalPreferences, 24) }
        : {}),
    };
    if (row) {
      await db.update(forgeProjects).set({ personality: merged, updatedAt: new Date() }).where(eq(forgeProjects.id, row.id));
    }
    return merged;
  }

  return {
    ...DEFAULT_FORGE_PERSONALITY,
    ...(row?.personality ?? {}),
  };
}

/* ---------------------------------- review --------------------------------- */

async function reviewList(ctx: Ctx) {
  const due = await dueReviewItems(ctx.user.id);
  const all = await db.select().from(reviewItems).where(eq(reviewItems.userId, ctx.user.id)).orderBy(desc(reviewItems.dueAt));
  const nodes = await db.select().from(knowledgeNodes).where(eq(knowledgeNodes.userId, ctx.user.id));
  const mistakes = await db.select().from(misconceptions).where(eq(misconceptions.userId, ctx.user.id)).orderBy(desc(misconceptions.createdAt)).limit(10);
  return {
    due,
    all,
    mistakes,
    weak: nodes.filter((node) => node.status === "weak"),
    stats: {
      due: due.length,
      tracked: all.length,
      lapsed: all.filter((item) => item.lapses > 0).length,
      mastered: nodes.filter((node) => node.status === "strong").length,
    },
  };
}

async function reviewStart(ctx: Ctx) {
  const due = await dueReviewItems(ctx.user.id);
  const itemId = text(ctx.body.itemId, 60);
  const item = itemId ? due.find((entry) => entry.id === itemId) : due[0];
  if (!item) throw new HttpError(404, "Nothing is due for review right now.");
  const format = pickFormat(item.reps, item.lapses);
  const { data, result } = await generateJson<ReviewPayload>({
    task: "review",
    system: `Reply ONLY with JSON: {"prompt": string, "rubric": string, "key": string}. "prompt" is a retrieval-practice question about the concept that must be answerable from memory. "rubric" lists what a strong answer contains. "key" is a compact reference answer.`,
    payload: { concept: item.concept, domain: item.domain, format },
  });
  return {
    item,
    format,
    prompt: data?.prompt ?? `Without looking anything up, write down everything you remember about ${item.concept}.`,
    rubric: data?.rubric ?? "Correct definition, a rebuildable example, the boundary condition, your own words.",
    key: data?.key ?? "",
    provider: result.provider,
    fallback: result.fallback,
  };
}

async function reviewGrade(ctx: Ctx) {
  const body = parse(
    z.object({
      itemId: z.string().min(1).max(80),
      answer: z.string().max(12000),
      result: z.enum(["again", "hard", "good", "easy"]),
    }),
    ctx.body,
  );
  const updated = await recordReviewOutcome(ctx.user.id, body.itemId, body.result);
  if (!updated) throw new HttpError(404, "That review item no longer exists.");
  await logEvent(ctx.user.id, { type: "review", refId: updated.id, label: updated.concept });
  return { item: updated };
}

/* -------------------------------- assessment ------------------------------- */

async function assessCreate(ctx: Ctx) {
  const body = parse(
    z.object({
      subject: z.string().min(2).max(200),
      mode: z.enum(["assisted", "independent"]).default("assisted"),
    }),
    ctx.body,
  );
  const nodes = await db.select().from(knowledgeNodes).where(eq(knowledgeNodes.userId, ctx.user.id));
  const concepts = nodes
    .filter((node) => node.observations > 0 || node.status !== "weak")
    .sort((a, b) => b.strength - a.strength)
    .map((node) => node.name);
  const started = Date.now();
  const { data, result } = await generateJson<AssessPayload>({
    task: "assess",
    system: `Reply ONLY with JSON: {"items": [{"id": string, "type": "knowledge|application|practical|programming|cross-topic|confidence", "prompt": string, "rubric": string, "key": string, "concept": string}]}. Produce 4 to 6 items that test ability rather than recognition of phrasing.`,
    payload: { subject: body.subject, mode: body.mode, concepts },
  });
  const items: AssessmentItem[] = (data?.items ?? []).slice(0, 6).map((item, index) => ({
    id: item.id ?? `item-${index + 1}`,
    type: item.type ?? "knowledge",
    prompt: item.prompt ?? `Explain what you can currently do about ${body.subject}.`,
    rubric: item.rubric ?? "Correct mechanism, worked example, stated limit.",
    key: item.key ?? "",
    concept: item.concept ?? concepts[0] ?? body.subject,
  }));
  if (!items.length) throw new HttpError(500, "No assessment items could be produced.");
  const [assessment] = await db
    .insert(assessments)
    .values({
      userId: ctx.user.id,
      title: `${body.subject} · ${body.mode === "independent" ? "no-AI" : "assisted"}`,
      subject: body.subject,
      mode: body.mode,
      items,
      results: [],
      report: null,
      score: null,
    })
    .returning();
  await runAgent(ctx.user.id, ENVIRONMENT_AGENT.assessment, `Assessment: ${body.subject}`, `Authored ${items.length} items in ${body.mode} mode.`, Date.now() - started);
  return assessment;
}

async function assessSubmit(ctx: Ctx) {
  const body = parse(
    z.object({
      assessmentId: z.string().min(1).max(80),
      answers: z.array(z.object({ itemId: z.string().max(80), answer: z.string().max(12000) })).min(1).max(20),
      confidence: z.number().min(0).max(100).optional(),
    }),
    ctx.body,
  );
  const [assessment] = await db
    .select()
    .from(assessments)
    .where(and(eq(assessments.id, body.assessmentId), eq(assessments.userId, ctx.user.id)))
    .limit(1);
  if (!assessment) throw new HttpError(404, "Assessment not found.");
  const started = Date.now();
  const { data, result } = await generateJson<GradePayload>({
    task: "grade",
    system: `Reply ONLY with JSON: {"results": [{"itemId": string, "score": number|null, "feedback": string}], "strengths": string[], "weaknesses": string[], "nextSteps": string[], "independence": string}. Score honestly against each rubric: 0 if wrong or absent, partial if partly right, 1 if fully right. Do not inflate.`,
    payload: { items: assessment.items, answers: body.answers, mode: assessment.mode },
  });

  const results: AssessmentResult[] = assessment.items.map((item) => {
    const given = body.answers.find((answer) => answer.itemId === item.id)?.answer ?? "";
    const graded = data?.results?.find((entry) => entry.itemId === item.id);
    return {
      itemId: item.id,
      answer: given,
      score: typeof graded?.score === "number" ? graded.score : null,
      feedback: graded?.feedback ?? (given.trim().length ? "Structural review only: no model is connected, so this answer was not verified." : "No answer given."),
    };
  });

  const scored = results.filter((entry) => typeof entry.score === "number");
  const score = scored.length ? Number((scored.reduce((sum, entry) => sum + (entry.score ?? 0), 0) / scored.length).toFixed(3)) : null;

  const report: AssessmentReport = {
    strengths: data?.strengths ?? [],
    weaknesses: data?.weaknesses ?? [],
    nextSteps: data?.nextSteps ?? [],
    independence:
      assessment.mode === "independent"
        ? "Attempted with AI assistance disabled. This result counts as independent evidence."
        : "Attempted with AI assistance available. This result is not independent evidence and is recorded separately.",
  };

  const [updated] = await db
    .update(assessments)
    .set({ results, report, score })
    .where(eq(assessments.id, assessment.id))
    .returning();

  for (const entry of results) {
    const item = assessment.items.find((candidate) => candidate.id === entry.itemId);
    if (!item?.concept) continue;
    await recordEvidence(ctx.user.id, {
      concept: item.concept,
      domain: assessment.subject,
      kind: "application",
      correct: (entry.score ?? 0) >= 0.6,
      source: assessment.mode === "independent" ? "assessment:independent" : "assessment:assisted",
      note: entry.feedback.slice(0, 400),
    });
  }
  await runAgent(ctx.user.id, ENVIRONMENT_AGENT.assessment, `Grade ${assessment.title}`, `Graded ${results.length} items.`, Date.now() - started);
  await logEvent(ctx.user.id, { type: "assessment", refId: assessment.id, label: assessment.title });
  return updated;
}

/* --------------------------------- transfer -------------------------------- */

const TRANSFER_DOMAINS = ["economics", "mechanical engineering", "artificial intelligence", "biology", "sociology", "operations", "networking", "finance"];

async function transferCreate(ctx: Ctx) {
  const nodes = await db.select().from(knowledgeNodes).where(eq(knowledgeNodes.userId, ctx.user.id));
  const candidates = nodes.filter((node) => node.observations > 0 || node.attempts > 0).sort((a, b) => b.strength - a.strength);
  const concept = text(ctx.body.concept, 140) || candidates[0]?.name;
  if (!concept) throw new HttpError(400, "Learn or discuss something first, then come back to test transfer.");
  const node = candidates.find((entry) => entry.name === concept) ?? nodes.find((entry) => entry.name === concept);
  const fromDomain = node?.domain ?? "general";
  const choices = TRANSFER_DOMAINS.filter((domain) => domain !== fromDomain);
  const toDomain = text(ctx.body.toDomain, 60) || choices[Math.floor(Math.random() * choices.length)] || "economics";

  const { data, result } = await generateJson<TransferPayload>({
    task: "assess",
    system: `Reply ONLY with JSON: {"prompt": string, "rubric": string, "key": string}. Create a TRANSFER challenge: the concept must be applied in a domain the learner did not learn it in. The prompt must be solvable from first principles, and must not name the original concept.`,
    payload: { concept, fromDomain, toDomain },
  });

  const origin =
    fromDomain.toLowerCase() === concept.toLowerCase()
      ? `You studied "${concept}".`
      : `You learned about "${concept}" in the context of ${fromDomain}.`;
  const prompt =
    data?.prompt ??
    `${origin} Now work entirely inside ${toDomain}: describe a concrete situation from ${toDomain} where the same underlying idea is at work. Name the elements that map onto the idea, then state precisely where the analogy breaks down.`;

  const [challenge] = await db
    .insert(transferChallenges)
    .values({
      userId: ctx.user.id,
      concept,
      fromDomain,
      toDomain,
      prompt,
      answer: "",
      verdict: "",
    })
    .returning();
  await logEvent(ctx.user.id, { type: "transfer", refId: challenge.id, label: concept });
  return { challenge, rubric: data?.rubric ?? "", key: data?.key ?? "", provider: result.provider, fallback: result.fallback };
}

async function transferAnswer(ctx: Ctx) {
  const body = parse(z.object({ challengeId: z.string().min(1).max(80), answer: z.string().min(1).max(12000) }), ctx.body);
  const [challenge] = await db
    .select()
    .from(transferChallenges)
    .where(and(eq(transferChallenges.id, body.challengeId), eq(transferChallenges.userId, ctx.user.id)))
    .limit(1);
  if (!challenge) throw new HttpError(404, "Challenge not found.");
  const { data } = await generateJson<GradePayload>({
    task: "grade",
    system: `Reply ONLY with JSON: {"score": number|null, "feedback": string, "strengths": string[], "weaknesses": string[]}. Judge whether the answer genuinely applies the concept in the new domain, not whether it recalls the original context. 0-1 scale.`,
    payload: { answer: body.answer, concept: challenge.concept, toDomain: challenge.toDomain, prompt: challenge.prompt },
  });
  const verdict = data?.feedback ?? "Structural review only: no model is connected, so this transfer attempt was not verified.";
  const score = typeof data?.score === "number" ? data.score : null;
  const [updated] = await db
    .update(transferChallenges)
    .set({ answer: body.answer, verdict: score === null ? verdict : `${verdict} (score ${score})` })
    .where(eq(transferChallenges.id, challenge.id))
    .returning();
  await recordEvidence(ctx.user.id, {
    concept: challenge.concept,
    domain: challenge.toDomain,
    kind: "transfer",
    correct: score !== null ? score >= 0.6 : false,
    source: "transfer",
    note: verdict.slice(0, 400),
  });
  return { challenge: updated, score, strengths: data?.strengths ?? [], weaknesses: data?.weaknesses ?? [] };
}

/* ---------------------------------- goals ---------------------------------- */

async function goalsList(ctx: Ctx) {
  return db.select().from(goals).where(eq(goals.userId, ctx.user.id)).orderBy(desc(goals.updatedAt));
}

async function goalsCreate(ctx: Ctx) {
  const body = parse(z.object({ ambition: z.string().min(8).max(2000), title: z.string().max(200).optional() }), ctx.body);
  const snapshot = await learnerSnapshot(ctx.user.id);
  const started = Date.now();
  const { data, result } = await generateJson<PlanPayload>({
    task: "plan",
    system: `Reply ONLY with JSON: {"roadmap": {"summary": string, "requiredKnowledge": [{"item": string, "why": string, "status": "known|learning|unknown"}], "technicalSkills": [{"item": string, "why": string}], "practicalSkills": [{"item": string, "why": string}], "prerequisites": string[], "projects": [{"item": string, "outcome": string}], "experiences": string[], "milestones": [{"title": string, "description": string, "hint": string}]}}. Mark a requirement as "known" ONLY if it appears in the supplied evidence.`,
    payload: { ambition: body.ambition, known: snapshot.strong, weak: snapshot.weak },
  });
  const roadmap: Roadmap =
    data?.roadmap ?? {
      summary: `A first-pass roadmap for "${body.ambition}".`,
      requiredKnowledge: [],
      technicalSkills: [],
      practicalSkills: [],
      prerequisites: [],
      projects: [],
      experiences: [],
      milestones: [],
    };
  const [goal] = await db
    .insert(goals)
    .values({ userId: ctx.user.id, title: body.title?.trim() || body.ambition.slice(0, 62), ambition: body.ambition, roadmap, status: "active" })
    .returning();
  await runAgent(ctx.user.id, ENVIRONMENT_AGENT.goals, `Roadmap: ${goal.title}`, `Compiled a roadmap for "${body.ambition}".`, Date.now() - started);
  await logEvent(ctx.user.id, { type: "goal", refId: goal.id, label: goal.title });
  return goal;
}

/* -------------------------------- missions --------------------------------- */

async function missionsList(ctx: Ctx) {
  const rows = await db.select().from(missions).where(eq(missions.userId, ctx.user.id)).orderBy(desc(missions.updatedAt));
  const withProgress = [];
  for (const mission of rows) {
    const steps = await computeMissionProgress(ctx.user.id, mission);
    withProgress.push({ ...mission, steps });
  }
  return withProgress;
}

async function computeMissionProgress(userId: string, mission: typeof missions.$inferSelect): Promise<MissionStep[]> {
  const [absorb, think, forge, assessed] = await Promise.all([
    db.select().from(absorbSessions).where(eq(absorbSessions.userId, userId)),
    db.select().from(brainstormSessions).where(eq(brainstormSessions.userId, userId)),
    db.select().from(forgeProjects).where(eq(forgeProjects.userId, userId)),
    db.select().from(assessments).where(eq(assessments.userId, userId)),
  ]);
  return mission.steps.map((step) => {
    const keyword = (step.keyword ?? step.title).toLowerCase();
    let done = false;
    let evidence = "";
    if (step.environment === "absorb") {
      const match = absorb.find((session) => session.topic.toLowerCase().includes(keyword) || keyword.includes(session.topic.toLowerCase().slice(0, 12)));
      if (match) {
        done = true;
        evidence = `Learning session: ${match.topic}`;
      }
    } else if (step.environment === "brainstorm") {
      const match = think.find((session) => session.title.toLowerCase().includes(keyword) || session.problem.toLowerCase().includes(keyword));
      if (match) {
        done = true;
        evidence = `Thinking session: ${match.title}`;
      }
    } else if (step.environment === "forge") {
      const match = forge.find((project) => project.name.toLowerCase().includes(keyword) || project.goal.toLowerCase().includes(keyword));
      if (match) {
        done = true;
        evidence = `Project: ${match.name}`;
      }
    } else {
      const match = assessed.find((assessment) => assessment.title.toLowerCase().includes(keyword) || assessment.subject.toLowerCase().includes(keyword));
      if (match) {
        done = true;
        evidence = `Assessment: ${match.title}`;
      }
    }
    return { ...step, done, evidence: done ? evidence : step.evidence };
  });
}

async function missionsCreate(ctx: Ctx) {
  const body = parse(
    z.object({
      title: z.string().min(3).max(160),
      objective: z.string().min(5).max(2000),
      deliverable: z.string().min(3).max(1000),
      steps: z
        .array(
          z.object({
            title: z.string().min(2).max(120),
            environment: z.enum(["absorb", "brainstorm", "forge", "assessment"]),
            requirement: z.string().min(3).max(300),
            keyword: z.string().max(80).optional(),
          }),
        )
        .max(10)
        .optional(),
    }),
    ctx.body,
  );
  const steps: MissionStep[] = (body.steps ?? []).map((step, index) => ({
    id: uid(),
    title: step.title,
    environment: step.environment,
    requirement: step.requirement,
    keyword: step.keyword ?? step.title,
    done: false,
    evidence: "",
  }));
  const [mission] = await db
    .insert(missions)
    .values({
      userId: ctx.user.id,
      title: body.title,
      objective: body.objective,
      deliverable: body.deliverable,
      steps: steps.length
        ? steps
        : [
            { id: uid(), title: "Learn the foundations", environment: "absorb", requirement: "Complete a learning session on the core subject", keyword: body.title, done: false, evidence: "" },
            { id: uid(), title: "Think it through", environment: "brainstorm", requirement: "Work through the problem in Brainstorm", keyword: body.title, done: false, evidence: "" },
            { id: uid(), title: "Build it", environment: "forge", requirement: "Create a project in Forge", keyword: body.title, done: false, evidence: "" },
            { id: uid(), title: "Prove it independently", environment: "assessment", requirement: "Complete an independent assessment", keyword: body.title, done: false, evidence: "" },
          ],
      status: "active",
    })
    .returning();
  await logEvent(ctx.user.id, { type: "mission", refId: mission.id, label: mission.title });
  return mission;
}

/* ------------------------------ simulation --------------------------------- */

function snapshotSimulation(
  simulation: typeof generatedSimulations.$inferSelect,
  note: string,
): SimVersionSnapshot {
  return {
    version: simulation.version,
    title: simulation.title,
    note,
    spec: simulation.spec,
    viz: simulation.viz ?? null,
    verification: simulation.verification ?? null,
    createdAt: nowIso(),
  };
}

async function simRoute(ctx: Ctx) {
  const [storedPrefs] = await db.select().from(preferences).where(eq(preferences.userId, ctx.user.id)).limit(1);
  const agentConfig = storedPrefs?.agentConfig ?? {};

  // Independent per-agent execution for isolated testing and specialist inspection
  if (ctx.action === "agent-step") {
    const agent = text(ctx.body.agent, 40);
    const request = text(ctx.body.request, 1200) || "Simulate dN/dt = r*N*(1 - N/K)";
    try {
      if (agent === "sim_director") {
        const out = await runSimulationDirector({ request, agentConfig });
        await logAgentRun(ctx.user.id, { agent: "sim_director", task: `Director test: ${request.slice(0, 80)}`, status: out.fallback ? "local-fallback" : "completed", detail: out.plan.rationale, durationMs: out.durationMs });
        return { agent, output: out.plan, provider: out.provider, fallback: out.fallback };
      }
      if (agent === "domain_expert") {
        const plan = (ctx.body.plan as SimDirectorPlan | undefined) ?? (await runSimulationDirector({ request, agentConfig })).plan;
        const out = await runDomainExpert({ request, plan, agentConfig });
        await logAgentRun(ctx.user.id, { agent: "domain_expert", task: `Domain test: ${request.slice(0, 80)}`, status: out.fallback ? "local-fallback" : "completed", detail: out.analysis.domain, durationMs: out.durationMs });
        return { agent, output: out.analysis, provider: out.provider, fallback: out.fallback };
      }
      if (agent === "model_architect") {
        const plan = (ctx.body.plan as SimDirectorPlan | undefined) ?? (await runSimulationDirector({ request, agentConfig })).plan;
        const domainAnalysis = (ctx.body.domainAnalysis as SimDomainAnalysis | null | undefined) ?? null;
        const critique = Array.isArray(ctx.body.critique) ? (ctx.body.critique as string[]) : undefined;
        const out = await runModelArchitect({ request, plan, domainAnalysis, critique, agentConfig });
        await logAgentRun(ctx.user.id, { agent: "model_architect", task: `Architect test: ${request.slice(0, 80)}`, status: out.fallback ? "local-fallback" : "completed", detail: out.blueprint ? String(out.blueprint.title ?? "Blueprint") : out.unsupportedReason ?? "Unsupported", durationMs: out.durationMs });
        return { agent, output: out.blueprint, needsRelationships: out.needsRelationships, unsupportedReason: out.unsupportedReason, provider: out.provider, fallback: out.fallback };
      }
      if (agent === "sim_engineer") {
        const blueprint = (ctx.body.blueprint as Record<string, unknown> | undefined) ?? { title: "Test", kind: "function", series: [{ label: "y", expression: "sin(x)" }] };
        const out = runSimulationEngineer({ request, blueprint });
        await logAgentRun(ctx.user.id, { agent: "sim_engineer", task: `Engineer test: ${request.slice(0, 80)}`, status: out.ok ? "completed" : "rejected", detail: out.ok ? `${out.spec.series.length} series compiled` : out.errors.join("; "), durationMs: out.durationMs });
        return { agent, ok: out.ok, spec: out.spec, metrics: out.run?.metrics ?? [], sensitivity: out.sensitivity, errors: out.errors };
      }
      if (agent === "viz_designer") {
        const blueprint = (ctx.body.blueprint as Record<string, unknown> | undefined) ?? { title: "Test", kind: "ode", parameters: [{ key: "r", label: "r", min: 0.1, max: 2, default: 0.5 }], state: [{ key: "n", label: "N", default: 1 }], series: [{ key: "n", label: "N", expression: "r * n" }] };
        const eng = runSimulationEngineer({ request, blueprint });
        if (!eng.ok || !eng.run) throw new HttpError(422, eng.errors.join(" "));
        const out = await runVisualizationDesigner({ spec: eng.spec, run: eng.run, sensitivity: eng.sensitivity, assigned: true, agentConfig });
        await logAgentRun(ctx.user.id, { agent: "viz_designer", task: `Viz test: ${eng.spec.title}`, status: out.fallback ? "local-fallback" : "completed", detail: out.viz.summary, durationMs: out.durationMs });
        return { agent, output: out.viz, provider: out.provider, fallback: out.fallback };
      }
      if (agent === "sim_verifier") {
        const blueprint = (ctx.body.blueprint as Record<string, unknown> | undefined) ?? { title: "Test", kind: "function", series: [{ label: "y", expression: "sin(x)" }] };
        const eng = runSimulationEngineer({ request, blueprint });
        const out = await runVerificationAgent({ request, spec: eng.spec, run: eng.run, sensitivity: eng.sensitivity, engineerErrors: eng.errors, domainAnalysis: null, round: 1, agentConfig });
        await logAgentRun(ctx.user.id, { agent: "sim_verifier", task: `Verifier test: ${eng.spec.title}`, status: out.report.approved ? "completed" : "rejected", detail: out.report.accuracyStatement, durationMs: out.durationMs });
        return { agent, output: out.report, provider: out.provider, fallback: out.fallback };
      }
      throw new HttpError(404, `Unknown simulation agent "${agent}".`);
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(400, (err as Error).message);
    }
  }

  if (ctx.action === "generate") {
    const request = text(ctx.body.request, 1200);
    if (request.length < 8) throw new HttpError(400, "Describe what you want to simulate.");
    // Shared brain: the user may build a simulation from any of their own sessions.
    const imports = await resolveImports(ctx, ctx.body.importRefs);
    const grounding = await loadActiveGrounding(ctx, text(ctx.body.notebookId, 80));
    const shared = await sharedContextFor(ctx, imports, grounding.workspaceDirective);
    let outcome;
    try {
      outcome = await orchestrateSimulationGeneration({ userId: ctx.user.id, request, agentConfig, shared });
    } catch (err) {
      throw new HttpError(400, (err as Error).message);
    }
    if (!outcome.ok) {
      const runnable = imports.flatMap((entry) => entry.equations.filter((equation) => equation.ready));
      const importHint =
        outcome.status === "needs-relationships" && imports.length
          ? runnable.length
            ? ` Your imported sessions contain ${runnable.length} equation(s) that can run as written — pick one in the import panel to add it to your request.`
            : " The imported sessions did not contain an equation in a runnable form (for example dx/dt = … or y(x) = …), so nothing was invented."
          : "";
      return {
        status: outcome.status,
        message: outcome.message + importHint,
        verification: outcome.verification ?? null,
        collaboration: outcome.collaboration,
        provider: outcome.provider,
        fallback: outcome.fallback,
      };
    }
    const [created] = await db
      .insert(generatedSimulations)
      .values({
        userId: ctx.user.id,
        title: outcome.spec.title,
        request,
        spec: outcome.spec,
        viz: outcome.viz,
        verification: outcome.verification,
        collaboration: outcome.collaboration,
        versions: [],
        chat: [],
        imports,
        version: 1,
        modelSource: outcome.provider,
        experiments: [],
      })
      .returning();
    await logEvent(ctx.user.id, { type: "simulation", refId: created.id, label: created.title });
    return {
      status: "created",
      simulation: created,
      run: outcome.run,
      sensitivity: computeParameterSensitivity(outcome.spec),
      provider: outcome.provider,
      fallback: outcome.fallback,
    };
  }

  if (ctx.action === "regenerate") {
    const simulation = await loadById<typeof generatedSimulations.$inferSelect>(generatedSimulations, ctx.id, ctx.user.id, "Simulation");
    const shared = await sharedContextFor(ctx, simulation.imports ?? []);
    let outcome;
    try {
      outcome = await orchestrateSimulationGeneration({ userId: ctx.user.id, request: simulation.request, agentConfig, shared });
    } catch (err) {
      throw new HttpError(400, (err as Error).message);
    }
    if (!outcome.ok) {
      return {
        status: outcome.status,
        message: outcome.message,
        verification: outcome.verification ?? null,
        collaboration: outcome.collaboration,
        provider: outcome.provider,
        fallback: outcome.fallback,
      };
    }
    const prior = snapshotSimulation(simulation, "Archived before regeneration");
    const nextSpec = { ...outcome.spec, version: simulation.version + 1 };
    const [updated] = await db
      .update(generatedSimulations)
      .set({
        spec: nextSpec,
        viz: outcome.viz,
        verification: outcome.verification,
        collaboration: outcome.collaboration,
        versions: [...(simulation.versions ?? []), prior].slice(-25),
        title: nextSpec.title,
        version: simulation.version + 1,
        modelSource: outcome.provider,
        updatedAt: new Date(),
      })
      .where(eq(generatedSimulations.id, simulation.id))
      .returning();
    return {
      status: "regenerated",
      simulation: updated,
      run: outcome.run,
      sensitivity: computeParameterSensitivity(nextSpec),
      provider: outcome.provider,
      fallback: outcome.fallback,
    };
  }

  if (ctx.action === "run") {
    const simulation = await loadById<typeof generatedSimulations.$inferSelect>(generatedSimulations, ctx.id, ctx.user.id, "Simulation");
    const params = (ctx.body.params ?? {}) as Record<string, number>;
    // Pure deterministic recomputation from stored spec — zero AI agent calls.
    const run = compileAndRun(simulation.spec, params);
    const sensitivity = computeParameterSensitivity(simulation.spec, run.params);
    const viz = simulation.viz ?? buildDeterministicVizConfig(simulation.spec, run, sensitivity);
    return { simulation: { ...simulation, viz }, run, sensitivity, reused: true };
  }

  if (ctx.action === "update") {
    const simulation = await loadById<typeof generatedSimulations.$inferSelect>(generatedSimulations, ctx.id, ctx.user.id, "Simulation");
    const changes: Partial<typeof generatedSimulations.$inferInsert> = { updatedAt: new Date() };
    const title = text(ctx.body.title, 120);
    if (title) changes.title = title;

    if (ctx.body.spec && typeof ctx.body.spec === "object") {
      const candidateRaw = { ...(ctx.body.spec as Record<string, unknown>), request: simulation.request };
      const eng = runSimulationEngineer({ request: simulation.request, blueprint: candidateRaw });
      const ver = await runVerificationAgent({
        request: simulation.request,
        spec: eng.spec,
        run: eng.run,
        sensitivity: eng.sensitivity,
        engineerErrors: eng.errors,
        domainAnalysis: null,
        round: 1,
        agentConfig,
      });
      await logAgentRun(ctx.user.id, {
        agent: "sim_verifier",
        task: `Verified edit: ${simulation.title}`,
        status: ver.report.approved ? "completed" : "rejected",
        detail: ver.report.approved ? ver.report.accuracyStatement : ver.report.issues.join(" | "),
        durationMs: ver.durationMs,
      });
      if (!ver.report.approved || !eng.ok || !eng.run) {
        throw new HttpError(422, `Verification Agent blocked saving this edit: ${ver.report.issues.join(" ")}`);
      }
      const vizOut = await runVisualizationDesigner({
        spec: eng.spec,
        run: eng.run,
        sensitivity: eng.sensitivity,
        assigned: false,
        agentConfig,
      });
      const prior = snapshotSimulation(simulation, text(ctx.body.note, 160) || "Before manual model edit");
      const nextVersion = simulation.version + 1;
      changes.spec = { ...eng.spec, version: nextVersion };
      changes.viz = vizOut.viz;
      changes.verification = ver.report;
      changes.version = nextVersion;
      changes.versions = [...(simulation.versions ?? []), prior].slice(-25);
      changes.title = title || eng.spec.title;
    }

    const [updated] = await db.update(generatedSimulations).set(changes).where(eq(generatedSimulations.id, simulation.id)).returning();
    const run = compileAndRun(updated.spec, {});
    return { status: "updated", simulation: updated, run, sensitivity: computeParameterSensitivity(updated.spec) };
  }

  if (ctx.action === "restore-version") {
    const simulation = await loadById<typeof generatedSimulations.$inferSelect>(generatedSimulations, ctx.id, ctx.user.id, "Simulation");
    const targetVersion = typeof ctx.body.targetVersion === "number" ? ctx.body.targetVersion : -1;
    const found = (simulation.versions ?? []).find((v) => v.version === targetVersion);
    if (!found) throw new HttpError(404, `Version v${targetVersion} was not found in history.`);
    const prior = snapshotSimulation(simulation, `Archived before restoring v${targetVersion}`);
    const nextVersion = simulation.version + 1;
    const restoredSpec = { ...found.spec, version: nextVersion };
    const [updated] = await db
      .update(generatedSimulations)
      .set({
        title: found.title,
        spec: restoredSpec,
        viz: found.viz,
        verification: found.verification,
        version: nextVersion,
        versions: [...(simulation.versions ?? []).filter((v) => v.version !== targetVersion), prior].slice(-25),
        updatedAt: new Date(),
      })
      .where(eq(generatedSimulations.id, simulation.id))
      .returning();
    const run = compileAndRun(updated.spec, {});
    return { status: "restored", simulation: updated, run, sensitivity: computeParameterSensitivity(updated.spec) };
  }

  if (ctx.action === "ask") {
    const simulation = await loadById<typeof generatedSimulations.$inferSelect>(generatedSimulations, ctx.id, ctx.user.id, "Simulation");
    const question = text(ctx.body.question, 1500);
    if (question.length < 3) throw new HttpError(400, "Write a question or modification request for the simulation agents.");
    const intent = text(ctx.body.intent, 20) === "modify" ? "modify" : "question";
    const params = (ctx.body.params ?? {}) as Record<string, number>;

    const userMsg: SimLearningMessage = {
      id: uid(),
      role: "user",
      kind: intent === "modify" ? "modification" : "question",
      text: question,
      createdAt: nowIso(),
    };

    if (intent === "modify") {
      const grounding = await loadActiveGrounding(ctx, text(ctx.body.notebookId, 80));
      const outcome = await orchestrateSimulationGeneration({
        userId: ctx.user.id,
        request: simulation.request,
        previousSpec: simulation.spec,
        modificationPrompt: question,
        agentConfig,
        shared: await sharedContextFor(ctx, simulation.imports ?? [], grounding.workspaceDirective),
      });
      if (!outcome.ok) {
        const rejectMsg: SimLearningMessage = {
          id: uid(),
          role: "agent",
          agent: "sim_verifier",
          agentName: "Verification Agent",
          kind: "modification",
          text: `Modification was not applied so your verified simulation stays intact: ${outcome.message}`,
          createdAt: nowIso(),
        };
        const [unchanged] = await db
          .update(generatedSimulations)
          .set({ chat: [...(simulation.chat ?? []), userMsg, rejectMsg].slice(-40) })
          .where(eq(generatedSimulations.id, simulation.id))
          .returning();
        return { status: "modification-blocked", simulation: unchanged, message: rejectMsg.text, collaboration: outcome.collaboration };
      }

      const prior = snapshotSimulation(simulation, `Before agent modification: ${question.slice(0, 80)}`);
      const nextVersion = simulation.version + 1;
      const nextSpec = { ...outcome.spec, version: nextVersion };
      const confirmMsg: SimLearningMessage = {
        id: uid(),
        role: "agent",
        agent: "model_architect",
        agentName: "Model Architect",
        kind: "modification",
        text: `Updated model to v${nextVersion} and passed independent verification (${outcome.verification.status}). Equations: ${nextSpec.series.map((s) => `${s.label}: ${s.expression}`).join("; ")}. Previous state saved in version history.`,
        createdAt: nowIso(),
      };
      const [updated] = await db
        .update(generatedSimulations)
        .set({
          title: nextSpec.title,
          spec: nextSpec,
          viz: outcome.viz,
          verification: outcome.verification,
          collaboration: outcome.collaboration,
          version: nextVersion,
          versions: [...(simulation.versions ?? []), prior].slice(-25),
          chat: [...(simulation.chat ?? []), userMsg, confirmMsg].slice(-40),
          updatedAt: new Date(),
        })
        .where(eq(generatedSimulations.id, simulation.id))
        .returning();
      return {
        status: "modified",
        simulation: updated,
        run: outcome.run,
        sensitivity: computeParameterSensitivity(nextSpec),
        reply: confirmMsg,
      };
    }

    // Standard learning question / explanation grounded in deterministic numbers
    const grounding = await loadActiveGrounding(ctx, text(ctx.body.notebookId, 80));
    const answered = await answerSimulationQuestion({
      userId: ctx.user.id,
      shared: await sharedContextFor(ctx, simulation.imports ?? [], grounding.workspaceDirective),
      spec: simulation.spec,
      params,
      question,
      verification: simulation.verification,
      agentConfig,
    });
    const agentMsg: SimLearningMessage = {
      id: uid(),
      role: "agent",
      agent: answered.agent,
      agentName: answered.agentName,
      kind: "explanation",
      text: answered.answer,
      createdAt: nowIso(),
    };
    const [updated] = await db
      .update(generatedSimulations)
      .set({ chat: [...(simulation.chat ?? []), userMsg, agentMsg].slice(-40) })
      .where(eq(generatedSimulations.id, simulation.id))
      .returning();
    return {
      status: "answered",
      simulation: updated,
      reply: agentMsg,
      run: answered.run,
      provider: answered.provider,
      fallback: answered.fallback,
    };
  }

  if (ctx.action === "duplicate") {
    const simulation = await loadById<typeof generatedSimulations.$inferSelect>(generatedSimulations, ctx.id, ctx.user.id, "Simulation");
    const [copy] = await db
      .insert(generatedSimulations)
      .values({
        userId: ctx.user.id,
        title: `${simulation.title} (copy)`.slice(0, 120),
        request: simulation.request,
        spec: simulation.spec,
        viz: simulation.viz ?? null,
        verification: simulation.verification ?? null,
        collaboration: simulation.collaboration ?? null,
        versions: [],
        chat: [],
        imports: simulation.imports ?? [],
        version: 1,
        modelSource: simulation.modelSource,
        experiments: [],
      })
      .returning();
    return { status: "duplicated", simulation: copy };
  }

  if (ctx.action === "memory") {
    const simulation = await loadById<typeof generatedSimulations.$inferSelect>(generatedSimulations, ctx.id, ctx.user.id, "Simulation");
    let imports = simulation.imports ?? [];
    const removeKey = text(ctx.body.remove, 80);
    if (removeKey) imports = imports.filter((entry) => `${entry.kind}:${entry.id}` !== removeKey);
    if (ctx.body.importRefs !== undefined) {
      const incoming = await resolveImports(ctx, ctx.body.importRefs);
      imports = mergeImports(imports, incoming.filter((entry) => !(entry.kind === "simulation" && entry.id === simulation.id)));
    }
    const [updated] = await db
      .update(generatedSimulations)
      .set({ imports, updatedAt: new Date() })
      .where(eq(generatedSimulations.id, simulation.id))
      .returning();
    await logEvent(ctx.user.id, { type: "simulation-memory", refId: simulation.id, label: `${imports.length} shared source(s)` });
    return { status: "memory-updated", simulation: updated };
  }

  if (ctx.action === "delete") {
    const simulation = await loadById<typeof generatedSimulations.$inferSelect>(generatedSimulations, ctx.id, ctx.user.id, "Simulation");
    await db.delete(generatedSimulations).where(eq(generatedSimulations.id, simulation.id));
    return { status: "deleted" };
  }

  if (ctx.action === "save-experiment") {
    const simulation = await loadById<typeof generatedSimulations.$inferSelect>(generatedSimulations, ctx.id, ctx.user.id, "Simulation");
    const label = text(ctx.body.label, 80) || `Snapshot ${simulation.experiments.length + 1}`;
    const run = compileAndRun(simulation.spec, (ctx.body.params ?? {}) as Record<string, number>);
    const entry = { id: uid(), label, params: run.params, createdAt: nowIso() };
    const [updated] = await db
      .update(generatedSimulations)
      .set({ experiments: [...simulation.experiments, entry].slice(-20), updatedAt: new Date() })
      .where(eq(generatedSimulations.id, simulation.id))
      .returning();
    return { status: "saved", simulation: updated, run };
  }

  const search = text(ctx.query.get("q"), 120).toLowerCase();
  const library = await db
    .select()
    .from(generatedSimulations)
    .where(eq(generatedSimulations.userId, ctx.user.id))
    .orderBy(desc(generatedSimulations.updatedAt));
  const filtered = search
    ? library.filter((entry) => `${entry.title} ${entry.request} ${entry.spec.domain}`.toLowerCase().includes(search))
    : library;
  return { library: filtered, total: library.length };
}


/* ---------------------------------- vault ---------------------------------- */

async function vaultList(ctx: Ctx) {
  const search = text(ctx.query.get("q"), 120).toLowerCase();
  const rows = await db.select().from(vaultItems).where(eq(vaultItems.userId, ctx.user.id)).orderBy(desc(vaultItems.updatedAt));
  const filtered = search
    ? rows.filter((item) => `${item.title} ${item.body} ${item.tags.join(" ")}`.toLowerCase().includes(search))
    : rows;
  return filtered;
}

async function vaultCreate(ctx: Ctx) {
  const body = parse(
    z.object({
      title: z.string().min(2).max(200),
      body: z.string().max(12000).optional(),
      kind: z.string().max(40).default("note"),
      tags: z.array(z.string().max(40)).max(12).optional(),
      source: z.string().max(200).optional(),
    }),
    ctx.body,
  );
  const [item] = await db
    .insert(vaultItems)
    .values({
      userId: ctx.user.id,
      title: body.title,
      body: body.body ?? "",
      kind: body.kind,
      tags: body.tags ?? [],
      source: body.source ?? "",
    })
    .returning();
  const rawConnections = await suggestConnections(ctx.user.id, `${body.title} ${body.body ?? ""}`);
  const connections = rawConnections.filter((connection) => connection.id !== item.id);
  await logEvent(ctx.user.id, { type: "vault", refId: item.id, label: item.title });
  return { item, connections };
}

async function vaultUpdate(ctx: Ctx) {
  const [item] = await db.select().from(vaultItems).where(and(eq(vaultItems.id, ctx.id), eq(vaultItems.userId, ctx.user.id))).limit(1);
  if (!item) throw new HttpError(404, "Item not found.");
  const changes: Partial<typeof vaultItems.$inferInsert> = { updatedAt: new Date() };
  if (typeof ctx.body.title === "string") changes.title = ctx.body.title.slice(0, 200);
  if (typeof ctx.body.body === "string") changes.body = ctx.body.body.slice(0, 12000);
  if (Array.isArray(ctx.body.tags)) changes.tags = asStringArray(ctx.body.tags, 12);
  const [updated] = await db.update(vaultItems).set(changes).where(eq(vaultItems.id, item.id)).returning();
  return updated;
}

async function vaultDelete(ctx: Ctx) {
  const [item] = await db.select().from(vaultItems).where(and(eq(vaultItems.id, ctx.id), eq(vaultItems.userId, ctx.user.id))).limit(1);
  if (!item) throw new HttpError(404, "Item not found.");
  await db.delete(vaultItems).where(eq(vaultItems.id, item.id));
  return { ok: true };
}

/* ------------------------------- projects ---------------------------------- */

async function projectsCreate(ctx: Ctx) {
  const body = parse(
    z.object({
      name: z.string().min(2).max(200),
      goal: z.string().max(500).optional(),
      mode: z.enum(["absorb", "brainstorm", "forge"]).default("brainstorm"),
      status: z.enum(["active", "archived", "deleted"]).default("active"),
      personality_name: z.string().max(50).default("default"),
      personality_role: z.string().max(50).default("assistant"),
      personality_traits: z.string().max(50).default("analytical"),
      personality_instructions: z.string().max(2000).optional(),
      personality_style: z.enum(["clear", "concise", "detailed"]).default("clear"),
      personality_goals: z.string().max(500).optional(),
      personality_restrictions: z.string().max(2000).optional(),
      files: z.array(z.object({
        path: z.string().max(500),
        language: z.string().max(50),
        content: z.string().optional(),
      })).default([]),
      skills: z.array(z.string().max(100)).default([]),
      agents: z.array(z.string().max(50)).default([]),
      tools: z.array(z.string().max(50)).default([]),
      model_preferences: z.record(z.string(), z.string()).default({}),
    }),
    ctx.body,
  );
  const inserted = await db
    .insert(projects)
    .values({
      userId: ctx.user.id,
      name: body.name,
      goal: body.goal ?? "",
      mode: body.mode,
      status: body.status,
      personality_name: body.personality_name,
      personality_role: body.personality_role,
      personality_traits: body.personality_traits,
      personality_instructions: body.personality_instructions ?? "",
      personality_style: body.personality_style,
      personality_goals: body.personality_goals ?? "",
      personality_restrictions: body.personality_restrictions ?? "",
      files: JSON.stringify(body.files),
      skills: JSON.stringify(body.skills),
      agents: JSON.stringify(body.agents),
      tools: JSON.stringify(body.tools),
      model_preferences: JSON.stringify(body.model_preferences),
      config_version: 1,
    })
    .returning();
  return { project: inserted[0] };
}

async function projectsUpdate(ctx: Ctx) {
  const [existing] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, ctx.id), eq(projects.userId, ctx.user.id)));
  if (!existing) throw new HttpError(404, "Project not found.");

  const body = parse(
    z.object({
      name: z.string().min(2).max(200).optional(),
      goal: z.string().max(500).optional(),
      mode: z.enum(["absorb", "brainstorm", "forge"]).optional(),
      status: z.enum(["active", "archived", "deleted"]).optional(),
      personality_name: z.string().max(50).optional(),
      personality_role: z.string().max(50).optional(),
      personality_traits: z.string().max(50).optional(),
      personality_instructions: z.string().max(2000).optional(),
      personality_style: z.enum(["clear", "concise", "detailed"]).optional(),
      personality_goals: z.string().max(500).optional(),
      personality_restrictions: z.string().max(2000).optional(),
      files: z.array(z.object({
        path: z.string().max(500),
        language: z.string().max(50),
        content: z.string().optional(),
      })).optional(),
      skills: z.array(z.string().max(100)).optional(),
      agents: z.array(z.string().max(50)).optional(),
      tools: z.array(z.string().max(50)).optional(),
      model_preferences: z.record(z.string(), z.string()).optional(),
    }),
    ctx.body,
  );

  const changes: Record<string, unknown> = { updated_at: new Date() };
  if (typeof body.name === "string") changes.name = body.name;
  if (typeof body.goal === "string") changes.goal = body.goal;
  if (body.mode !== undefined) changes.mode = body.mode;
  if (body.status !== undefined) changes.status = body.status;
  if (typeof body.personality_name === "string") changes.personality_name = body.personality_name;
  if (typeof body.personality_role === "string") changes.personality_role = body.personality_role;
  if (typeof body.personality_traits === "string") changes.personality_traits = body.personality_traits;
  if (typeof body.personality_instructions === "string") changes.personality_instructions = body.personality_instructions;
  if (body.personality_style !== undefined) changes.personality_style = body.personality_style;
  if (typeof body.personality_goals === "string") changes.personality_goals = body.personality_goals;
  if (typeof body.personality_restrictions === "string") changes.personality_restrictions = body.personality_restrictions;
  if (Array.isArray(body.files)) changes.files = JSON.stringify(body.files);
  if (Array.isArray(body.skills)) changes.skills = JSON.stringify(body.skills);
  if (Array.isArray(body.agents)) changes.agents = JSON.stringify(body.agents);
  if (Array.isArray(body.tools)) changes.tools = JSON.stringify(body.tools);
  if (typeof body.model_preferences === "object") changes.model_preferences = JSON.stringify(body.model_preferences);

  const updated = await db
    .update(projects)
    .set(changes)
    .where(eq(projects.id, ctx.id))
    .returning();
  return { project: updated[0] };
}

async function projectsDelete(ctx: Ctx) {
  const [existing] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, ctx.id), eq(projects.userId, ctx.user.id)));
  if (!existing) throw new HttpError(404, "Project not found.");
  await db.delete(projects).where(eq(projects.id, ctx.id));
  return { ok: true };
}

async function projectsGet(ctx: Ctx) {
  const [project] = await db
    .select()
    .from(projects)
    .where(and(eq(projects.id, ctx.id), eq(projects.userId, ctx.user.id)));
  if (!project) throw new HttpError(404, "Project not found.");
  return { project };
}

async function projectsList(ctx: Ctx) {
  const rows = await db
    .select()
    .from(projects)
    .where(eq(projects.userId, ctx.user.id))
    .orderBy(desc(projects.updated_at))
    .limit(50);
  return { projects: rows };
}

/* --------------------------------- tasks ----------------------------------- */

async function tasksCreate(ctx: Ctx) {
  const body = parse(
    z.object({
      projectId: z.string().uuid(),
      title: z.string().min(1).max(200),
      instructions: z.string().max(2000).optional(),
      personality_name: z.string().max(50).default("default"),
      personality_role: z.string().max(50).default("assistant"),
      personality_traits: z.string().max(50).default("analytical"),
      personality_style: z.string().max(50).default("clear"),
      personality_goals: z.string().max(500).optional(),
      personality_restrictions: z.string().max(2000).optional(),
    }),
    ctx.body,
  );
  const inserted = await db
    .insert(tasks)
    .values({
      userId: ctx.user.id,
      projectId: body.projectId,
      title: body.title,
      instructions: body.instructions ?? "",
      personality_name: body.personality_name,
      personality_role: body.personality_role,
      personality_traits: body.personality_traits,
      personality_style: body.personality_style,
      personality_goals: body.personality_goals ?? "",
      personality_restrictions: body.personality_restrictions ?? "",
    })
    .returning();
  return { task: inserted[0] };
}

async function tasksList(ctx: Ctx) {
  const projectId = text(ctx.query.get("projectId"), 100);
  const rows = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.userId, ctx.user.id), projectId ? eq(tasks.projectId, projectId) : sql`true`))
    .orderBy(desc(tasks.created_at))
    .limit(50);
  return { tasks: rows };
}

/* ------------------------------- portfolio --------------------------------- */

async function portfolioRoute(ctx: Ctx) {
  const data = await portfolio(ctx.user.id);
  if (ctx.action === "export") {
    const lines: string[] = [`# gr0tr1x Capability Report — ${ctx.user.displayName}`, "", `Generated ${new Date().toLocaleDateString()}`, ""];
    for (const record of data.records) {
      lines.push(`## ${record.domain} — ${record.level}`);
      for (const statement of record.statements) lines.push(`- ${statement.statement} (${statement.source})`);
      if (record.gaps.length) lines.push(`- Gaps: ${record.gaps.join(", ")}`);
      lines.push("");
    }
    lines.push(`Totals: ${data.totals.concepts} concepts tracked, ${data.totals.evidence} evidence records, ${data.totals.projects} projects, ${data.totals.assessments} assessments.`);
    lines.push("Evidence is drawn from recorded sessions and assessments. Topics merely discussed are not counted as mastery.");
    return { markdown: lines.join("\n"), data };
  }
  return data;
}

/* --------------------------------- agents ---------------------------------- */

async function agentsRoute(ctx: Ctx) {
  if (["personal-list", "personal-create", "personal-update", "personal-delete"].includes(ctx.action)) {
    if (ctx.action !== "personal-list" && ctx.method === "GET") throw new HttpError(405, "Use a write request to change an agent.");
    return managePersonalAgent(ctx.user, ctx.action, ctx.id, ctx.body);
  }
  if (ctx.action === "config") {
    const [stored] = await db.select().from(preferences).where(eq(preferences.userId, ctx.user.id)).limit(1);
    const config = stored?.agentConfig ?? {};
    if (ctx.body.config && typeof ctx.body.config === "object") {
      const incoming = ctx.body.config as Record<string, unknown>;
      const saved: typeof config = { ...config };
      const partial = z.object({
        enabled: z.boolean().optional(), instruction: z.string().max(1200).optional(),
        tier: z.enum(["fast", "strong"]).optional(), provider: z.enum(["auto", "openai", "anthropic"]).optional(),
        model: z.string().max(100).optional(), tools: toolsSchema.optional(),
      });
      for (const agent of AGENTS) {
        const raw = incoming[agent.id];
        if (raw === undefined) continue;
        const result = partial.safeParse(raw);
        if (!result.success) throw new HttpError(400, `Invalid configuration for ${agent.name}.`);
        const entry = { ...(config[agent.id] ?? { enabled: true, instruction: "", tier: "strong" as const }), ...result.data };
        const configuredModel = modelSchema.safeParse({ provider: entry.provider ?? "auto", model: entry.model ?? "", tier: entry.tier });
        if (!configuredModel.success) throw new HttpError(400, configuredModel.error.issues.map((issue) => issue.message).join("; "));
        saved[agent.id] = { ...entry, ...configuredModel.data };
      }
      if (stored) {
        await db.update(preferences).set({ agentConfig: saved, updatedAt: new Date() }).where(eq(preferences.userId, ctx.user.id));
      } else {
        await db.insert(preferences).values({ userId: ctx.user.id, agentConfig: saved }).onConflictDoNothing();
      }
      return { config: saved, saved: true };
    }
    const resolved = await listRegisteredAgents(ctx.user);
    return {
      config: Object.fromEntries(resolved.filter((agent) => agent.origin === "prebuilt").map((agent) => [
        agent.id, { enabled: agent.enabled, instruction: config[agent.id]?.instruction ?? "", tier: agent.model.tier,
          provider: agent.model.provider, model: agent.model.model, tools: agent.tools },
      ])),
    };
  }

  if (ctx.action === "run") {
    const agent = await resolveRegisteredAgent(ctx.user, text(ctx.body.agent, 100));
    const brief = text(ctx.body.brief, 2000) || `Give one short, concrete demonstration of ${agent.name}'s specialism.`;
    const started = Date.now();
    const result = await executeRegisteredAgent(agent, "Respond to the user's brief. State which results are unverified; no external tool has run in this Studio test.", { brief }, 700);
    await logAgentRun(ctx.user.id, {
      agent: agent.id,
      task: `Studio test: ${brief.slice(0, 120)}`,
      status: result.fallback ? "local-fallback" : "completed",
      detail: `${result.provider} · ${result.model}`,
      durationMs: Date.now() - started,
    });
    return {
      agent: agent.id,
      text: result.text,
      provider: result.provider,
      model: result.model,
      fallback: result.fallback,
      error: result.error ?? null,
    };
  }

  if (ctx.action === "prompt") {
    const id = ctx.id || text(ctx.body.agent, 100);
    const agent = (await listRegisteredAgents(ctx.user)).find((item) => item.id === id);
    if (!agent) throw new HttpError(404, "Agent not found in your registry.");
    const sections = [{ label: "Registered identity & system instructions", content: agent.system }, { label: "Configured tools", content: agent.tools.join(", ") || "none" }];
    return { agent: agent.id, name: agent.name, purpose: agent.purpose, capabilities: agent.capabilities,
      task: agent.task, tier: agent.model.tier, enabled: agent.enabled, instruction: agent.system,
      system: agent.system, model: agent.model, tools: agent.tools, sections, characters: agent.system.length, lines: agent.system.split("\n").length };
  }

  if (ctx.action === "route") {
    const brief = text(ctx.body.text, 2000);
    if (brief.length < 2) throw new HttpError(400, "Describe the request you want routed.");
    const environment = text(ctx.body.environment, 40);
    const [stored] = await db.select().from(preferences).where(eq(preferences.userId, ctx.user.id)).limit(1);
    const config = stored?.agentConfig ?? {};
    const enabled = Object.fromEntries(AGENTS.map((agent) => [agent.id, config[agent.id]?.enabled !== false]));
    const decision = routeRequest({ text: brief, environment, enabled });
    const started = Date.now();
    await logAgentRun(ctx.user.id, {
      agent: "orchestrator",
      task: `Routed: ${brief.slice(0, 90)}`,
      status: "completed",
      detail: `${decision.agentName} · ${decision.techniqueName} · confidence ${decision.confidence} · ${decision.tier} tier`,
      durationMs: Date.now() - started,
    });
    return { decision, techniques: ROUTING_TECHNIQUES, environment };
  }

  if (ctx.action === "guard") {
    const access = resolvePremiumAccess(ctx.user.plan, "agentStudio");
    return { access };
  }

  const runs = await db.select().from(agentRuns).where(eq(agentRuns.userId, ctx.user.id)).orderBy(desc(agentRuns.createdAt)).limit(40);
  const activity: Record<string, number> = {};
  for (const run of runs) activity[run.agent] = (activity[run.agent] ?? 0) + 1;
  const registry = await listRegisteredAgents(ctx.user);
  return {
    agents: registry.map((agent) => ({
      ...agent,
      runs: activity[agent.id] ?? 0,
      status: runs.find((run) => run.agent === agent.id)?.status === "running" ? "active" : "idle",
      lastTask: runs.find((run) => run.agent === agent.id)?.task ?? "",
      task: agent.task,
    })),
    runs,
    environment: ENVIRONMENT_AGENT,
    techniques: ROUTING_TECHNIQUES,
  };
}

/* ------------------------------- preferences ------------------------------- */

/* -------------------------------- providers -------------------------------- */

async function providersRoute(ctx: Ctx) {
  try {
    switch (ctx.action) {
      case "create": return { provider: await createProvider(ctx.user.id, ctx.body) };
      case "update": return { provider: await updateProvider(ctx.user.id, ctx.id, ctx.body) };
      case "delete": return await deleteProvider(ctx.user.id, ctx.id);
      case "test": return await testProvider(ctx.user.id, ctx.id);
      case "model-add": {
        const modelId = typeof ctx.body.modelId === "string" ? ctx.body.modelId : "";
        const label = typeof ctx.body.label === "string" ? ctx.body.label : undefined;
        return await addManualModel(ctx.user.id, ctx.id, modelId, label);
      }
      case "model-remove": return await removeModel(ctx.user.id, ctx.id, String(ctx.body.modelId ?? ""));
      case "set-default": return await setDefaultProvider(ctx.user.id, typeof ctx.body.providerId === "string" ? ctx.body.providerId : "");
      case "set-fallbacks": return await saveFallbackOrder(ctx.user.id, ctx.body.providerIds);
      default: {
        const [providers, routing, security] = await Promise.all([listProviders(ctx.user.id), routingPreview(ctx.user.id), Promise.resolve(providerStatusNotice())]);
        return { providers, presets: PROVIDER_PRESETS, purposes: MODEL_PURPOSES, routing, security };
      }
    }
  } catch (error) {
    if (error instanceof ProviderError) throw new HttpError(error.status, error.message);
    throw error;
  }
}

async function preferencesRoute(ctx: Ctx) {
  const [existing] = await db.select().from(preferences).where(eq(preferences.userId, ctx.user.id)).limit(1);
  if (ctx.action === "update") {
    const changes: Partial<typeof preferences.$inferInsert> = { updatedAt: new Date() };
    for (const key of ["difficulty", "depth", "length", "examples", "practice"] as const) {
      const value = ctx.body[key];
      if (typeof value === "number") (changes as Record<string, unknown>)[key] = value;
    }
    for (const key of ["visuals", "socratic", "reducedMotion"] as const) {
      const value = ctx.body[key];
      if (typeof value === "boolean") (changes as Record<string, unknown>)[key] = value;
    }
    if (typeof ctx.body.style === "string") changes.style = ctx.body.style.slice(0, 40);
    if (Array.isArray(ctx.body.customLenses)) {
      changes.customLenses = ctx.body.customLenses
        .filter((entry): entry is { id: string; name: string; blurb: string; focus: string[] } =>
          Boolean(entry) && typeof entry === "object" && typeof (entry as { name?: unknown }).name === "string",
        )
        .slice(0, 12)
        .map((entry) => ({
          id: entry.id.slice(0, 60),
          name: entry.name.slice(0, 60),
          blurb: (entry.blurb ?? "").slice(0, 200),
          focus: asStringArray(entry.focus, 8),
        }));
    }
    if (typeof ctx.body.theme === "string") changes.theme = ctx.body.theme === "dark" ? "dark" : "light";
    if (ctx.body.modelRoutes && typeof ctx.body.modelRoutes === "object") {
      const owned = await db.select({ id: aiProviders.id, enabled: aiProviders.enabled }).from(aiProviders).where(eq(aiProviders.userId, ctx.user.id));
      const merged: Record<string, { providerId: string; model: string }> = { ...(existing?.modelRoutes ?? {}) };
      for (const [purpose, value] of Object.entries(ctx.body.modelRoutes as Record<string, unknown>)) {
        if (!MODEL_PURPOSES.some((entry) => entry.id === purpose)) continue;
        const providerId = typeof (value as { providerId?: unknown })?.providerId === "string" ? (value as { providerId: string }).providerId : "";
        const model = typeof (value as { model?: unknown })?.model === "string" ? (value as { model: string }).model.trim().slice(0, 140) : "";
        if (!providerId) { merged[purpose] = { providerId: "", model: "" }; continue; }
        const owner = owned.find((entry) => entry.id === providerId);
        if (!owner) throw new HttpError(400, "That provider is not in your workspace.");
        if (!owner.enabled) throw new HttpError(409, "Enable the provider before routing requests to it.");
        merged[purpose] = { providerId, model };
      }
      changes.modelRoutes = merged;
    }
    if (ctx.body.defaultProviderId !== undefined) {
      const providerId = typeof ctx.body.defaultProviderId === "string" ? ctx.body.defaultProviderId : "";
      if (providerId) {
        const [owned] = await db.select({ id: aiProviders.id }).from(aiProviders).where(and(eq(aiProviders.id, providerId), eq(aiProviders.userId, ctx.user.id))).limit(1);
        if (!owned) throw new HttpError(400, "That provider is not in your workspace.");
      }
      changes.defaultProviderId = providerId;
    }
    if (ctx.body.modes && typeof ctx.body.modes === "object") {
      const incoming = ctx.body.modes as Record<string, unknown>;
      const merged: Record<string, string> = { ...(existing?.modes ?? {}) };
      for (const targetModule of ["absorb", "brainstorm", "forge"] as const) {
        const value = incoming[targetModule];
        if (typeof value === "string" && MODES[targetModule].some((mode) => mode.id === value)) merged[targetModule] = value;
      }
      changes.modes = merged;
    }
    if (existing) {
      const [updated] = await db.update(preferences).set(changes).where(eq(preferences.userId, ctx.user.id)).returning();
      return updated;
    }
    const [created] = await db
      .insert(preferences)
      .values({
        userId: ctx.user.id,
        difficulty: typeof changes.difficulty === "number" ? changes.difficulty : 3,
        depth: typeof changes.depth === "number" ? changes.depth : 3,
        length: typeof changes.length === "number" ? changes.length : 3,
        examples: typeof changes.examples === "number" ? changes.examples : 2,
        practice: typeof changes.practice === "number" ? changes.practice : 3,
        visuals: changes.visuals ?? true,
        socratic: changes.socratic ?? true,
        reducedMotion: changes.reducedMotion ?? false,
        style: changes.style ?? "clear",
        theme: changes.theme ?? "dark",
        customLenses: changes.customLenses ?? [],
        modes: changes.modes ?? {},
        modelRoutes: changes.modelRoutes ?? {},
        defaultProviderId: changes.defaultProviderId ?? "",
      })
      .returning();
    return created;
  }
  if (existing) return existing;
  const [created] = await db.insert(preferences).values({ userId: ctx.user.id }).returning();
  return created;
}

async function lensRoute(ctx: Ctx) {
  if (ctx.action === "update") {
    const lens = text(ctx.body.lens, 60);
    if (!lens) throw new HttpError(400, "Choose a lens.");
    const [stored] = await db.select().from(preferences).where(eq(preferences.userId, ctx.user.id)).limit(1);
    const allowed = [...LENSES.map((entry) => entry.id), ...(stored?.customLenses ?? []).map((entry) => entry.id)];
    if (!allowed.includes(lens)) throw new HttpError(400, "That lens does not exist.");
    const [updated] = await db.update(users).set({ lens }).where(eq(users.id, ctx.user.id)).returning();
    return updated;
  }
  return { lens: ctx.user.lens };
}

/* --------------------------------- intel ----------------------------------- */

async function premiumRoute(ctx: Ctx) {
  return premiumOverview(ctx.user.plan);
}

async function profileRoute(ctx: Ctx) {
  if (ctx.action === "update") {
    const changes: Partial<typeof users.$inferInsert> = {};
    const displayName = text(ctx.body.displayName, 60);
    if (displayName) changes.displayName = displayName;
    if (Object.keys(changes).length) {
      const [updated] = await db.update(users).set(changes).where(eq(users.id, ctx.user.id)).returning();
      return updated;
    }
    return ctx.user;
  }
  return ctx.user;
}

async function intelRoute(ctx: Ctx) {
  if (ctx.action === "delete") {
    const [node] = await db
      .select()
      .from(knowledgeNodes)
      .where(and(eq(knowledgeNodes.id, ctx.id), eq(knowledgeNodes.userId, ctx.user.id)))
      .limit(1);
    if (!node) throw new HttpError(404, "Concept not found.");
    await db.delete(knowledgeEdges).where(eq(knowledgeEdges.userId, ctx.user.id));
    await db.delete(evidence).where(and(eq(evidence.userId, ctx.user.id), eq(evidence.concept, node.name)));
    await db.delete(knowledgeNodes).where(eq(knowledgeNodes.id, node.id));
    return { ok: true };
  }
  const nodes = await db.select().from(knowledgeNodes).where(eq(knowledgeNodes.userId, ctx.user.id)).orderBy(desc(knowledgeNodes.strength));
  const edges = await db.select().from(knowledgeEdges).where(eq(knowledgeEdges.userId, ctx.user.id));
  const evidenceRows = await db.select().from(evidence).where(eq(evidence.userId, ctx.user.id)).orderBy(desc(evidence.createdAt)).limit(60);
  const mistakes = await db.select().from(misconceptions).where(eq(misconceptions.userId, ctx.user.id)).orderBy(desc(misconceptions.createdAt)).limit(20);
  return { nodes, edges, evidence: evidenceRows, mistakes };
}

/* --------------------------------- memory ---------------------------------- */

async function memoryRoute(ctx: Ctx) {
  if (ctx.action === "purge") {
    await purgeUserData(ctx.user.id);
    return { ok: true };
  }
  return exportUserData(ctx.user.id);
}

/* --------------------------------- history --------------------------------- */

async function historyRoute(ctx: Ctx) {
  const [absorb, think, forge, assessed, missionRows, goalRows, debateRows] = await Promise.all([
    db.select().from(absorbSessions).where(eq(absorbSessions.userId, ctx.user.id)).orderBy(desc(absorbSessions.updatedAt)).limit(30),
    db.select().from(brainstormSessions).where(eq(brainstormSessions.userId, ctx.user.id)).orderBy(desc(brainstormSessions.updatedAt)).limit(30),
    db.select().from(forgeProjects).where(eq(forgeProjects.userId, ctx.user.id)).orderBy(desc(forgeProjects.updatedAt)).limit(30),
    db.select().from(assessments).where(eq(assessments.userId, ctx.user.id)).orderBy(desc(assessments.createdAt)).limit(20),
    db.select().from(missions).where(eq(missions.userId, ctx.user.id)).orderBy(desc(missions.updatedAt)).limit(20),
    db.select().from(goals).where(eq(goals.userId, ctx.user.id)).orderBy(desc(goals.updatedAt)).limit(20),
    db.select().from(debates).where(eq(debates.userId, ctx.user.id)).orderBy(desc(debates.updatedAt)).limit(30),
  ]);
  return { absorb, think, forge, assessments: assessed, missions: missionRows, goals: goalRows, debates: debateRows };
}

/* -------------------------------- dispatch --------------------------------- */

async function loadSession<T extends { id: string; userId: string }>(ctx: Ctx, table: any): Promise<T> {
  const rows = await db.select().from(table).where(and(eq(table.id, ctx.id), eq(table.userId, ctx.user.id))).limit(1);
  if (!rows[0]) throw new HttpError(404, "Session not found.");
  return rows[0] as T;
}

async function loadById<T extends { id: string; userId: string }>(table: any, id: string, userId: string, label: string): Promise<T> {
  if (!id) throw new HttpError(400, `${label} id is required.`);
  const rows = await db.select().from(table).where(and(eq(table.id, id), eq(table.userId, userId))).limit(1);
  if (!rows[0]) throw new HttpError(404, `${label} not found.`);
  return rows[0] as T;
}

type AbsorbRow = typeof absorbSessions.$inferSelect;
type ThinkRow = typeof brainstormSessions.$inferSelect;
type ForgeRow = typeof forgeProjects.$inferSelect;

/* ---------------------- notebooks, sources, canvas, story -------------------- */

function serializeNotebook(nb: typeof notebooks.$inferSelect) {
  return {
    ...nb,
    instructions: normalizeWorkspaceInstructions(nb.instructions),
    instructionsHistory: Array.isArray(nb.instructionsHistory) ? nb.instructionsHistory : [],
    archived: Boolean(nb.archived),
  };
}

async function notebooksRoute(ctx: Ctx) {
  if (ctx.action === "create") {
    const title = text(ctx.body.title, 180) || "Untitled Workspace";
    const description = text(ctx.body.description, 1000);
    const activeModuleRaw = text(ctx.body.activeModule, 20);
    const activeModule = activeModuleRaw === "brainstorm" || activeModuleRaw === "forge" ? activeModuleRaw : "absorb";
    const activeProjectId = text(ctx.body.activeProjectId, 80) || null;
    const instructions = ctx.body.instructions
      ? normalizeWorkspaceInstructions(ctx.body.instructions)
      : emptyWorkspaceInstructions();
    const [created] = await db
      .insert(notebooks)
      .values({
        userId: ctx.user.id,
        title,
        description,
        activeModule,
        activeProjectId,
        activeSessionIds: {},
        instructions,
        instructionsHistory: [],
        archived: false,
      })
      .returning();
    await logEvent(ctx.user.id, { type: "notebook", refId: created.id, label: created.title });
    return { notebook: serializeNotebook(created), sources: [] };
  }

  if (ctx.action === "update") {
    const nb = await loadById<typeof notebooks.$inferSelect>(notebooks, ctx.id, ctx.user.id, "Notebook");
    const changes: Partial<typeof notebooks.$inferInsert> = { updatedAt: new Date() };
    if (typeof ctx.body.title === "string" && ctx.body.title.trim()) changes.title = ctx.body.title.trim().slice(0, 180);
    if (typeof ctx.body.description === "string") changes.description = ctx.body.description.slice(0, 1000);
    if (typeof ctx.body.archived === "boolean") changes.archived = ctx.body.archived;
    if (ctx.body.activeModule === "absorb" || ctx.body.activeModule === "brainstorm" || ctx.body.activeModule === "forge") {
      changes.activeModule = ctx.body.activeModule;
    }
    if (ctx.body.activeProjectId !== undefined) {
      const pid = typeof ctx.body.activeProjectId === "string" && ctx.body.activeProjectId.trim() ? ctx.body.activeProjectId.trim() : null;
      if (pid) await loadById(projects, pid, ctx.user.id, "Project");
      changes.activeProjectId = pid;
    }
    if (ctx.body.activeSessionIds && typeof ctx.body.activeSessionIds === "object") {
      const incoming = ctx.body.activeSessionIds as Record<string, unknown>;
      const merged: Record<string, string> = { ...(nb.activeSessionIds ?? {}) };
      for (const [k, v] of Object.entries(incoming)) {
        if (typeof v === "string") merged[k.slice(0, 40)] = v.slice(0, 80);
      }
      changes.activeSessionIds = merged;
    }
    const currentInst = normalizeWorkspaceInstructions(nb.instructions);
    const currentHist = Array.isArray(nb.instructionsHistory) ? nb.instructionsHistory : [];

    if (typeof ctx.body.restoreVersionId === "string" && ctx.body.restoreVersionId.trim()) {
      const target = currentHist.find((h) => h.id === ctx.body.restoreVersionId);
      if (!target) throw new HttpError(404, "Instruction snapshot not found in this workspace.");
      const withBackup = createInstructionSnapshot(currentInst, currentHist, `Before restoring v${target.version}`);
      const restored = normalizeWorkspaceInstructions({ ...target.instructions, updatedAt: new Date().toISOString() });
      changes.instructions = restored;
      changes.instructionsHistory = withBackup;
    } else if (ctx.body.instructions && typeof ctx.body.instructions === "object") {
      const nextInst = normalizeWorkspaceInstructions({
        ...currentInst,
        ...(ctx.body.instructions as Record<string, unknown>),
        updatedAt: new Date().toISOString(),
      });
      changes.instructions = nextInst;
      if (ctx.body.createSnapshot === true) {
        const snapSummary = text(ctx.body.snapshotSummary, 140);
        changes.instructionsHistory = createInstructionSnapshot(nextInst, currentHist, snapSummary);
      }
    } else if (ctx.body.createSnapshot === true) {
      const snapSummary = text(ctx.body.snapshotSummary, 140);
      changes.instructionsHistory = createInstructionSnapshot(currentInst, currentHist, snapSummary);
    }

    const [updated] = await db
      .update(notebooks)
      .set(changes)
      .where(and(eq(notebooks.id, nb.id), eq(notebooks.userId, ctx.user.id)))
      .returning();
    return { notebook: serializeNotebook(updated) };
  }

  if (ctx.action === "archive" || ctx.action === "restore") {
    const nb = await loadById<typeof notebooks.$inferSelect>(notebooks, ctx.id, ctx.user.id, "Notebook");
    const archived = ctx.action === "archive";
    const [updated] = await db
      .update(notebooks)
      .set({ archived, updatedAt: new Date() })
      .where(and(eq(notebooks.id, nb.id), eq(notebooks.userId, ctx.user.id)))
      .returning();
    return { notebook: serializeNotebook(updated) };
  }

  if (ctx.action === "delete") {
    const nb = await loadById<typeof notebooks.$inferSelect>(notebooks, ctx.id, ctx.user.id, "Notebook");
    await db.delete(notebookSources).where(and(eq(notebookSources.notebookId, nb.id), eq(notebookSources.userId, ctx.user.id)));
    await db.delete(notebooks).where(and(eq(notebooks.id, nb.id), eq(notebooks.userId, ctx.user.id)));
    return { ok: true };
  }

  if (ctx.action === "get" || ctx.id) {
    const nb = await loadById<typeof notebooks.$inferSelect>(notebooks, ctx.id, ctx.user.id, "Notebook");
    const src = await getNotebookSelectedSources(ctx.user.id, nb.id);
    return { notebook: serializeNotebook(nb), sources: src };
  }

  const includeArchived = ctx.query.get("includeArchived") === "1";
  const allRows = await db.select().from(notebooks).where(eq(notebooks.userId, ctx.user.id)).orderBy(desc(notebooks.updatedAt)).limit(60);
  const list = includeArchived ? allRows : allRows.filter((n) => !n.archived);
  const allSources = await db.select().from(notebookSources).where(eq(notebookSources.userId, ctx.user.id));
  const countMap = new Map<string, { total: number; selected: number }>();
  for (const s of allSources) {
    const cur = countMap.get(s.notebookId) ?? { total: 0, selected: 0 };
    cur.total += 1;
    if (s.selected && s.extractionStatus === "ready") cur.selected += 1;
    countMap.set(s.notebookId, cur);
  }
  return {
    notebooks: list.map((n) => ({
      ...serializeNotebook(n),
      sourceCount: countMap.get(n.id)?.total ?? 0,
      selectedSourceCount: countMap.get(n.id)?.selected ?? 0,
    })),
  };
}

async function sourcesRoute(ctx: Ctx) {
  if (ctx.action === "list-sessions") {
    const items = await listImportableSessions(ctx.user.id, text(ctx.query.get("q"), 120));
    return { items };
  }

  if (ctx.action === "add-text" || ctx.action === "add-note") {
    const notebookId = text(ctx.body.notebookId, 80);
    await loadById(notebooks, notebookId, ctx.user.id, "Notebook");
    const title = text(ctx.body.title, 180) || (ctx.action === "add-note" ? "Untitled Note" : "Pasted Text");
    const rawContent = typeof ctx.body.content === "string" ? ctx.body.content.trim().slice(0, 120000) : "";
    if (!rawContent) throw new HttpError(400, "Enter some text or notes before saving.");
    const folder = text(ctx.body.folder, 80);
    const labels = asStringArray(ctx.body.labels, 12);
    const { content, chunks } = chunkText(rawContent);
    const [source] = await db
      .insert(notebookSources)
      .values({
        userId: ctx.user.id,
        notebookId,
        kind: ctx.action === "add-note" ? "note" : "text",
        displayName: title,
        sourceRef: "",
        mimeType: "text/plain",
        folder,
        labels,
        content,
        chunks,
        extractionStatus: "ready",
        processingStatus: "ready",
        errorMessage: "",
        selected: true,
        version: 1,
        importedRef: null,
        metadata: { charCount: content.length },
      })
      .returning();
    await db.update(notebooks).set({ updatedAt: new Date() }).where(eq(notebooks.id, notebookId));
    return { source };
  }

  if (ctx.action === "add-url") {
    const notebookId = text(ctx.body.notebookId, 80);
    await loadById(notebooks, notebookId, ctx.user.id, "Notebook");
    const rawUrl = text(ctx.body.url, 1500);
    if (!rawUrl) throw new HttpError(400, "Provide a valid public URL.");
    const folder = text(ctx.body.folder, 80);
    const labels = asStringArray(ctx.body.labels, 12);

    try {
      await validatePublicSourceUrl(rawUrl);
    } catch (err) {
      throw new HttpError(400, err instanceof Error ? err.message : "Invalid or blocked URL.");
    }

    const extracted = await extractFromUrl(rawUrl);
    const isReady = extracted.extractionStatus === "ready";
    const [source] = await db
      .insert(notebookSources)
      .values({
        userId: ctx.user.id,
        notebookId,
        kind: extracted.kind,
        displayName: text(ctx.body.title, 180) || extracted.displayName,
        sourceRef: rawUrl,
        mimeType: "text/html",
        folder,
        labels,
        content: extracted.content,
        chunks: extracted.chunks,
        extractionStatus: extracted.extractionStatus,
        processingStatus: extracted.extractionStatus,
        errorMessage: extracted.errorMessage,
        selected: isReady,
        version: 1,
        importedRef: null,
        metadata: extracted.metadata,
      })
      .returning();
    await db.update(notebooks).set({ updatedAt: new Date() }).where(eq(notebooks.id, notebookId));
    return { source };
  }

  if (ctx.action === "import-sessions") {
    const notebookId = text(ctx.body.notebookId, 80);
    await loadById(notebooks, notebookId, ctx.user.id, "Notebook");
    const refs = Array.isArray(ctx.body.refs) ? (ctx.body.refs as { kind?: string; id?: string }[]).slice(0, 8) : [];
    if (!refs.length) throw new HttpError(400, "Select at least one previous session to import.");
    const folder = text(ctx.body.folder, 80) || "Session Summaries";
    const created: (typeof notebookSources.$inferSelect)[] = [];

    for (const ref of refs) {
      if (!ref?.kind || !ref?.id) continue;
      if (!["absorb", "brainstorm", "forge", "story", "simulation", "vault"].includes(ref.kind)) continue;
      const snap = await buildSessionSummarySnapshot(ctx.user.id, ref.kind as "absorb" | "brainstorm" | "forge" | "story" | "simulation" | "vault", ref.id, 1);
      if (!snap) continue;
      const [row] = await db
        .insert(notebookSources)
        .values({
          userId: ctx.user.id,
          notebookId,
          kind: "session-summary",
          displayName: snap.displayName,
          sourceRef: `${ref.kind}:${ref.id}`,
          mimeType: "text/markdown",
          folder,
          labels: [ref.kind, "snapshot"],
          content: snap.content,
          chunks: snap.chunks,
          extractionStatus: "ready",
          processingStatus: "ready",
          errorMessage: "",
          selected: true,
          version: 1,
          importedRef: snap.provenance,
          metadata: { sourceKind: ref.kind, sourceId: ref.id },
        })
        .returning();
      created.push(row);
    }
    await db.update(notebooks).set({ updatedAt: new Date() }).where(eq(notebooks.id, notebookId));
    return { sources: created };
  }

  if (ctx.action === "refresh-snapshot") {
    const src = await loadById<typeof notebookSources.$inferSelect>(notebookSources, ctx.id, ctx.user.id, "Source");
    if (src.kind !== "session-summary" || !src.importedRef) {
      throw new HttpError(400, "Only imported session summaries support snapshot refresh.");
    }
    const nextVersion = (src.version ?? 1) + 1;
    const snap = await buildSessionSummarySnapshot(ctx.user.id, src.importedRef.kind, src.importedRef.id, nextVersion);
    if (!snap) throw new HttpError(404, "The original source session no longer exists.");
    const [updated] = await db
      .update(notebookSources)
      .set({
        displayName: snap.displayName,
        content: snap.content,
        chunks: snap.chunks,
        version: nextVersion,
        importedRef: snap.provenance,
        updatedAt: new Date(),
      })
      .where(eq(notebookSources.id, src.id))
      .returning();
    return { source: updated };
  }

  if (ctx.action === "toggle-select") {
    const src = await loadById<typeof notebookSources.$inferSelect>(notebookSources, ctx.id, ctx.user.id, "Source");
    const nextSelected = typeof ctx.body.selected === "boolean" ? ctx.body.selected : !src.selected;
    if (nextSelected && src.extractionStatus !== "ready") {
      throw new HttpError(409, src.errorMessage || "Only ready sources with extracted text can be selected for AI grounding.");
    }
    const [updated] = await db
      .update(notebookSources)
      .set({ selected: nextSelected, updatedAt: new Date() })
      .where(eq(notebookSources.id, src.id))
      .returning();
    return { source: updated };
  }

  if (ctx.action === "update") {
    const src = await loadById<typeof notebookSources.$inferSelect>(notebookSources, ctx.id, ctx.user.id, "Source");
    const changes: Partial<typeof notebookSources.$inferInsert> = { updatedAt: new Date() };
    if (typeof ctx.body.displayName === "string" && ctx.body.displayName.trim()) changes.displayName = ctx.body.displayName.trim().slice(0, 180);
    if (typeof ctx.body.folder === "string") changes.folder = ctx.body.folder.trim().slice(0, 80);
    if (Array.isArray(ctx.body.labels)) changes.labels = asStringArray(ctx.body.labels, 12);
    if (typeof ctx.body.content === "string" && (src.kind === "note" || src.kind === "text")) {
      const { content, chunks } = chunkText(ctx.body.content.slice(0, 120000));
      changes.content = content;
      changes.chunks = chunks;
      changes.extractionStatus = content ? "ready" : "failed";
      changes.processingStatus = changes.extractionStatus;
    }
    const [updated] = await db.update(notebookSources).set(changes).where(eq(notebookSources.id, src.id)).returning();
    return { source: updated };
  }

  if (ctx.action === "retry") {
    const src = await loadById<typeof notebookSources.$inferSelect>(notebookSources, ctx.id, ctx.user.id, "Source");
    if ((src.kind === "url" || src.kind === "youtube") && src.sourceRef) {
      const extracted = await extractFromUrl(src.sourceRef);
      const isReady = extracted.extractionStatus === "ready";
      const [updated] = await db
        .update(notebookSources)
        .set({
          displayName: extracted.displayName,
          content: extracted.content,
          chunks: extracted.chunks,
          extractionStatus: extracted.extractionStatus,
          processingStatus: extracted.extractionStatus,
          errorMessage: extracted.errorMessage,
          selected: isReady,
          metadata: extracted.metadata,
          updatedAt: new Date(),
        })
        .where(eq(notebookSources.id, src.id))
        .returning();
      return { source: updated };
    }
    return { source: src };
  }

  if (ctx.action === "delete") {
    const src = await loadById<typeof notebookSources.$inferSelect>(notebookSources, ctx.id, ctx.user.id, "Source");
    await db.delete(notebookSources).where(eq(notebookSources.id, src.id));
    return { ok: true };
  }

  const notebookId = text(ctx.query.get("notebookId"), 80) || text(ctx.body.notebookId, 80);
  if (!notebookId) throw new HttpError(400, "notebookId is required.");
  await loadById(notebooks, notebookId, ctx.user.id, "Notebook");
  const sources = await getNotebookSelectedSources(ctx.user.id, notebookId);
  return { sources };
}

async function canvasRoute(ctx: Ctx) {
  if (ctx.action === "list") {
    const notebookId = text(ctx.query.get("notebookId"), 80);
    const rows = notebookId
      ? await db.select().from(thinkingCanvases).where(and(eq(thinkingCanvases.userId, ctx.user.id), eq(thinkingCanvases.notebookId, notebookId))).orderBy(desc(thinkingCanvases.updatedAt)).limit(20)
      : await db.select().from(thinkingCanvases).where(eq(thinkingCanvases.userId, ctx.user.id)).orderBy(desc(thinkingCanvases.updatedAt)).limit(20);
    return { canvases: rows };
  }

  if (ctx.action === "save") {
    const canvas = await loadById<typeof thinkingCanvases.$inferSelect>(thinkingCanvases, ctx.id, ctx.user.id, "Thinking Canvas");
    const nextVersion = (canvas.version ?? 1) + 1;
    const nodes = Array.isArray(ctx.body.nodes) ? (ctx.body.nodes as CanvasNode[]).slice(0, 150) : canvas.nodes;
    const edges = Array.isArray(ctx.body.edges) ? (ctx.body.edges as CanvasEdge[]).slice(0, 300) : canvas.edges;
    const clusters = Array.isArray(ctx.body.clusters) ? (ctx.body.clusters as CanvasCluster[]).slice(0, 40) : canvas.clusters;
    const viewport = ctx.body.viewport && typeof ctx.body.viewport === "object" ? (ctx.body.viewport as CanvasViewport) : canvas.viewport;
    const title = typeof ctx.body.title === "string" && ctx.body.title.trim() ? ctx.body.title.trim().slice(0, 180) : canvas.title;
    const summary = text(ctx.body.summary, 200) || `Saved canvas v${nextVersion}`;
    const activity: CanvasActivityEntry[] = [
      ...(canvas.activity ?? []).slice(-29),
      { id: uid(), actor: "user", summary, createdAt: nowIso() },
    ];
    const [updated] = await db
      .update(thinkingCanvases)
      .set({ title, nodes, edges, clusters, viewport, version: nextVersion, activity, updatedAt: new Date() })
      .where(eq(thinkingCanvases.id, canvas.id))
      .returning();
    return { canvas: updated };
  }

  if (ctx.action === "ai-analyze") {
    const canvas = await loadById<typeof thinkingCanvases.$inferSelect>(thinkingCanvases, ctx.id, ctx.user.id, "Thinking Canvas");
    const notebookId = text(ctx.body.notebookId, 80) || canvas.notebookId || "";
    const selectedSources = notebookId ? await getNotebookSelectedSources(ctx.user.id, notebookId) : [];
    const grounding = notebookId ? await loadActiveGrounding(ctx, notebookId) : null;
    const prompt = text(ctx.body.prompt, 800);
    const analysis = await analyzeCanvasWithAi({
      canvas: { title: canvas.title, nodes: canvas.nodes, edges: canvas.edges },
      prompt,
      selectedSources,
      workspaceDirective: grounding?.workspaceDirective,
    });
    const nextVersion = (canvas.version ?? 1) + 1;
    const activity: CanvasActivityEntry[] = [
      ...(canvas.activity ?? []).slice(-29),
      { id: uid(), actor: "ai", summary: analysis.summary.slice(0, 200), createdAt: nowIso() },
    ];
    const [updated] = await db
      .update(thinkingCanvases)
      .set({
        nodes: [...canvas.nodes, ...analysis.nodes].slice(0, 180),
        edges: [...canvas.edges, ...analysis.edges].slice(0, 360),
        version: nextVersion,
        activity,
        updatedAt: new Date(),
      })
      .where(eq(thinkingCanvases.id, canvas.id))
      .returning();
    await runAgent(ctx.user.id, "thinker", `Co-think canvas: ${canvas.title}`, analysis.summary.slice(0, 220), 0);
    return { canvas: updated, summary: analysis.summary, proposedCount: analysis.nodes.length };
  }

  if (ctx.action === "resolve-proposal") {
    const canvas = await loadById<typeof thinkingCanvases.$inferSelect>(thinkingCanvases, ctx.id, ctx.user.id, "Thinking Canvas");
    const decision = ctx.body.decision === "approve" ? "approve" : "dismiss";
    const itemId = text(ctx.body.itemId, 80);
    const itemType = ctx.body.itemType === "edge" ? "edge" : "node";
    if (!itemId) throw new HttpError(400, "itemId is required.");

    let nodes = [...canvas.nodes];
    let edges = [...canvas.edges];

    if (itemType === "node") {
      if (decision === "approve") {
        nodes = nodes.map((n) => (n.id === itemId ? { ...n, status: "accepted" } : n));
        edges = edges.map((e) => (e.fromId === itemId || e.toId === itemId ? { ...e, status: "accepted" } : e));
      } else {
        nodes = nodes.filter((n) => n.id !== itemId);
        edges = edges.filter((e) => e.fromId !== itemId && e.toId !== itemId);
      }
    } else {
      if (decision === "approve") {
        edges = edges.map((e) => (e.id === itemId ? { ...e, status: "accepted" } : e));
      } else {
        edges = edges.filter((e) => e.id !== itemId);
      }
    }

    const nextVersion = (canvas.version ?? 1) + 1;
    const [updated] = await db
      .update(thinkingCanvases)
      .set({
        nodes,
        edges,
        version: nextVersion,
        activity: [
          ...(canvas.activity ?? []).slice(-29),
          { id: uid(), actor: "user", summary: `${decision === "approve" ? "Approved" : "Dismissed"} AI proposal`, createdAt: nowIso() },
        ],
        updatedAt: new Date(),
      })
      .where(eq(thinkingCanvases.id, canvas.id))
      .returning();
    return { canvas: updated };
  }

  // get / auto-create by id, notebookId, or sessionId
  const canvasId = ctx.id;
  if (canvasId) {
    const canvas = await loadById<typeof thinkingCanvases.$inferSelect>(thinkingCanvases, canvasId, ctx.user.id, "Thinking Canvas");
    return { canvas };
  }
  const notebookId = text(ctx.query.get("notebookId"), 80) || text(ctx.body.notebookId, 80) || null;
  const sessionId = text(ctx.query.get("sessionId"), 80) || text(ctx.body.sessionId, 80) || null;
  const topic = text(ctx.query.get("title"), 160) || text(ctx.body.title, 160) || "Reasoning Canvas";

  if (sessionId) {
    const [existing] = await db
      .select()
      .from(thinkingCanvases)
      .where(and(eq(thinkingCanvases.userId, ctx.user.id), eq(thinkingCanvases.sessionId, sessionId)))
      .limit(1);
    if (existing) return { canvas: existing };
  } else if (notebookId) {
    const [existing] = await db
      .select()
      .from(thinkingCanvases)
      .where(and(eq(thinkingCanvases.userId, ctx.user.id), eq(thinkingCanvases.notebookId, notebookId)))
      .limit(1);
    if (existing) return { canvas: existing };
  }

  const starter = starterCanvasData(topic);
  const [created] = await db
    .insert(thinkingCanvases)
    .values({
      userId: ctx.user.id,
      notebookId,
      sessionId,
      title: topic,
      version: 1,
      nodes: starter.nodes,
      edges: starter.edges,
      clusters: [],
      viewport: { x: 0, y: 0, zoom: 1 },
      activity: [{ id: uid(), actor: "system", summary: "Initialized Thinking Canvas", createdAt: nowIso() }],
    })
    .returning();
  return { canvas: created };
}

async function storyRoute(ctx: Ctx) {
  if (ctx.action === "list") {
    const notebookId = text(ctx.query.get("notebookId"), 80);
    const modFilter = text(ctx.query.get("module"), 20);
    const rows = await db
      .select()
      .from(storySessions)
      .where(
        and(
          eq(storySessions.userId, ctx.user.id),
          notebookId ? eq(storySessions.notebookId, notebookId) : sql`true`,
          modFilter ? eq(storySessions.module, modFilter) : sql`true`,
        ),
      )
      .orderBy(desc(storySessions.updatedAt))
      .limit(30);
    return { stories: rows.map(sanitizeStoryForClient), genres: STORY_GENRES };
  }

  if (ctx.action === "create") {
    const modRaw = text(ctx.body.module, 20);
    const targetMod = modRaw === "absorb" || modRaw === "forge" ? modRaw : "brainstorm";
    const genreRaw = text(ctx.body.genre, 40);
    const genre = (STORY_GENRES.some((g) => g.id === genreRaw) ? genreRaw : "mystery") as StoryGenre;
    const diffRaw = text(ctx.body.difficulty, 20);
    const difficulty = diffRaw === "accessible" || diffRaw === "rigorous" ? diffRaw : "standard";
    const notebookId = text(ctx.body.notebookId, 80) || null;
    const projectId = text(ctx.body.projectId, 80) || null;
    const customPrompt = text(ctx.body.customPrompt, 2000);
    const selectedSources = notebookId ? await getNotebookSelectedSources(ctx.user.id, notebookId) : [];
    const grounding = notebookId ? await loadActiveGrounding(ctx, notebookId) : null;

    const scenario = await createStoryScenario({
      module: targetMod,
      genre,
      difficulty,
      customPrompt,
      selectedSources,
      workspaceDirective: grounding?.workspaceDirective,
    });
    const opening = message("assistant", scenario.openingMessage, { kind: "story-opening" });
    const [created] = await db
      .insert(storySessions)
      .values({
        userId: ctx.user.id,
        notebookId,
        module: targetMod,
        projectId,
        genre,
        difficulty,
        title: scenario.title,
        premise: scenario.premise,
        objective: scenario.objective,
        status: "active",
        chapters: scenario.chapters,
        currentChapter: 0,
        canonicalTruth: scenario.canonicalTruth,
        world: scenario.world,
        state: scenario.state,
        messages: [opening],
      })
      .returning();
    await logEvent(ctx.user.id, { type: `story:${targetMod}`, refId: created.id, label: created.title });
    return { story: sanitizeStoryForClient(created) };
  }

  if (ctx.action === "turn") {
    const row = await loadById<typeof storySessions.$inferSelect>(storySessions, ctx.id, ctx.user.id, "Story");
    const userText = text(ctx.body.text, 4000);
    if (!userText) throw new HttpError(400, "Enter your action, question, or dialogue.");
    const actionTypeRaw = text(ctx.body.actionType, 20);
    const actionType =
      actionTypeRaw === "choice" || actionTypeRaw === "inspect" || actionTypeRaw === "interview" ? actionTypeRaw : "message";
    const targetId = text(ctx.body.targetId, 80);
    const selectedSources = row.notebookId ? await getNotebookSelectedSources(ctx.user.id, row.notebookId) : [];
    const grounding = row.notebookId ? await loadActiveGrounding(ctx, row.notebookId) : null;

    const turnResult = await advanceStoryTurn({
      row,
      userText,
      actionType,
      targetId: targetId || undefined,
      selectedSources,
      workspaceDirective: grounding?.workspaceDirective,
    });
    const userMsg = message("user", userText, { actionType, targetId: targetId || undefined });
    const assistantMsg = message("assistant", turnResult.reply, { provider: turnResult.provider, fallback: turnResult.fallback });

    const [updated] = await db
      .update(storySessions)
      .set({
        world: turnResult.world,
        state: turnResult.state,
        currentChapter: turnResult.currentChapter,
        chapters: turnResult.chapters,
        messages: [...row.messages, userMsg, assistantMsg],
        updatedAt: new Date(),
      })
      .where(eq(storySessions.id, row.id))
      .returning();
    return { story: sanitizeStoryForClient(updated) };
  }

  if (ctx.action === "query") {
    const row = await loadById<typeof storySessions.$inferSelect>(storySessions, ctx.id, ctx.user.id, "Story");
    const rawQuery = text(ctx.body.sql, 1200);
    const res = executeStoryQuery(row.world, row.state, rawQuery);
    const world = structuredClone(row.world) as StoryWorld;
    const state = structuredClone(row.state) as StoryState;

    for (const cid of res.newlyDiscoveredClueIds) {
      if (!state.discoveredClueIds.includes(cid)) state.discoveredClueIds.push(cid);
      const clue = world.clues.find((c) => c.id === cid);
      if (clue) clue.discovered = true;
    }

    if (!res.error) {
      state.queryHistory = [
        ...(state.queryHistory ?? []).slice(-19),
        {
          id: uid(),
          sql: rawQuery,
          rowCount: res.totalMatched,
          summary: `${res.totalMatched} row(s) returned${res.newlyDiscoveredClueIds.length ? ` · unlocked ${res.newlyDiscoveredClueIds.length} clue(s)` : ""}`,
          createdAt: nowIso(),
        },
      ];
    }

    const [updated] = await db
      .update(storySessions)
      .set({ world, state, updatedAt: new Date() })
      .where(eq(storySessions.id, row.id))
      .returning();

    return {
      story: sanitizeStoryForClient(updated),
      queryResult: res,
    };
  }

  if (ctx.action === "checkpoint") {
    const row = await loadById<typeof storySessions.$inferSelect>(storySessions, ctx.id, ctx.user.id, "Story");
    const mode = ctx.body.mode === "restore" ? "restore" : "save";
    const state = structuredClone(row.state) as StoryState;

    if (mode === "save") {
      const label = text(ctx.body.label, 80) || `Checkpoint · Turn ${state.turn}`;
      state.checkpoints = [
        ...(state.checkpoints ?? []).slice(-9),
        {
          id: uid(),
          label,
          turn: state.turn,
          location: state.currentLocation,
          discoveredClueIds: [...state.discoveredClueIds],
          hypotheses: structuredClone(state.hypotheses),
          createdAt: nowIso(),
        },
      ];
      const [updated] = await db.update(storySessions).set({ state, updatedAt: new Date() }).where(eq(storySessions.id, row.id)).returning();
      return { story: sanitizeStoryForClient(updated) };
    }

    const cpId = text(ctx.body.checkpointId, 80);
    const cp = state.checkpoints.find((c) => c.id === cpId) ?? state.checkpoints.at(-1);
    if (!cp) throw new HttpError(404, "No saved checkpoint found to rewind to.");
    state.turn = cp.turn;
    state.currentLocation = cp.location ?? state.currentLocation;
    state.discoveredClueIds = [...(cp.discoveredClueIds ?? state.discoveredClueIds)];
    state.hypotheses = structuredClone(cp.hypotheses ?? state.hypotheses);
    const world = structuredClone(row.world) as StoryWorld;
    const discoveredSet = new Set(state.discoveredClueIds);
    world.clues = world.clues.map((c) => ({ ...c, discovered: discoveredSet.has(c.id) }));
    const rewindMsg = message("assistant", `Rewound investigation to "${cp.label}" (Turn ${cp.turn}).`, { kind: "checkpoint-restore" });
    const [updated] = await db
      .update(storySessions)
      .set({ world, state, messages: [...row.messages, rewindMsg], updatedAt: new Date() })
      .where(eq(storySessions.id, row.id))
      .returning();
    return { story: sanitizeStoryForClient(updated) };
  }

  if (ctx.action === "hypothesis") {
    const row = await loadById<typeof storySessions.$inferSelect>(storySessions, ctx.id, ctx.user.id, "Story");
    const state = structuredClone(row.state) as StoryState;
    const subAction = text(ctx.body.subAction, 20) || "add";
    if (subAction === "delete") {
      const hid = text(ctx.body.hypothesisId, 80);
      state.hypotheses = state.hypotheses.filter((h) => h.id !== hid);
    } else if (subAction === "pin") {
      const hid = text(ctx.body.hypothesisId, 80);
      state.hypotheses = state.hypotheses.map((h) => (h.id === hid ? { ...h, pinned: !h.pinned } : h));
    } else {
      const hypText = text(ctx.body.text, 600);
      if (!hypText) throw new HttpError(400, "Enter your hypothesis text.");
      const confidence =
        ctx.body.confidence === "low" || ctx.body.confidence === "high" ? ctx.body.confidence : "medium";
      const next: StoryHypothesis = {
        id: uid(),
        text: hypText,
        confidence,
        supportingClueIds: asStringArray(ctx.body.supportingClueIds, 20),
        pinned: true,
        createdAt: nowIso(),
      };
      state.hypotheses = [...state.hypotheses, next].slice(-20);
    }
    const [updated] = await db.update(storySessions).set({ state, updatedAt: new Date() }).where(eq(storySessions.id, row.id)).returning();
    return { story: sanitizeStoryForClient(updated) };
  }

  if (ctx.action === "board") {
    const row = await loadById<typeof storySessions.$inferSelect>(storySessions, ctx.id, ctx.user.id, "Story");
    const state = structuredClone(row.state) as StoryState;
    state.boardNotes = typeof ctx.body.boardNotes === "string" ? ctx.body.boardNotes.slice(0, 6000) : state.boardNotes;
    const [updated] = await db.update(storySessions).set({ state, updatedAt: new Date() }).where(eq(storySessions.id, row.id)).returning();
    return { story: sanitizeStoryForClient(updated) };
  }

  if (ctx.action === "solve") {
    const row = await loadById<typeof storySessions.$inferSelect>(storySessions, ctx.id, ctx.user.id, "Story");
    const accusedOrRootCause = text(ctx.body.accusedOrRootCause, 300);
    const explanation = text(ctx.body.explanation, 2000);
    const citedClueIds = asStringArray(ctx.body.citedClueIds, 20);
    if (!accusedOrRootCause) throw new HttpError(400, "Specify the culprit, root cause, or primary fault.");
    const verdict = await verifyStorySolution({ row, accusedOrRootCause, explanation, citedClueIds });
    const state = structuredClone(row.state) as StoryState;
    state.resolution = {
      solved: verdict.solved,
      submittedAnswer: accusedOrRootCause,
      explanation,
      feedback: verdict.feedback,
      score: verdict.score,
      resolvedAt: nowIso(),
    };
    const nextStatus = verdict.solved ? "completed" : row.status;
    const verdictMsg = message("assistant", verdict.feedback, { kind: "story-verdict", solved: verdict.solved, score: verdict.score });
    const [updated] = await db
      .update(storySessions)
      .set({ status: nextStatus, state, messages: [...row.messages, verdictMsg], updatedAt: new Date() })
      .where(eq(storySessions.id, row.id))
      .returning();
    await recordEvidence(ctx.user.id, {
      concept: row.title,
      domain: `story:${row.module}`,
      kind: "application",
      correct: verdict.solved,
      verified: true,
      score: verdict.score / 100,
      source: `story:${row.genre}`,
      note: verdict.feedback.slice(0, 240),
    });
    return { story: sanitizeStoryForClient(updated), verdict };
  }

  if (ctx.action === "replay") {
    const row = await loadById<typeof storySessions.$inferSelect>(storySessions, ctx.id, ctx.user.id, "Story");
    const world = structuredClone(row.world) as StoryWorld;
    const firstLoc = world.locations[0]?.id ?? "loc-foyer";
    const firstClue = world.clues[0]?.id;
    world.locations = world.locations.map((l, idx) => ({ ...l, inspected: idx === 0 }));
    world.characters = world.characters.map((c) => ({ ...c, interviewed: false, lastStatement: undefined }));
    world.clues = world.clues.map((c, idx) => ({ ...c, discovered: idx === 0 }));
    world.timeline = world.timeline.map((t, idx) => ({ ...t, revealed: idx === 0 }));
    const resetState: StoryState = {
      currentLocation: firstLoc,
      turn: 0,
      inventory: row.state.inventory.slice(0, 1),
      discoveredClueIds: firstClue ? [firstClue] : [],
      inspectedLocations: [firstLoc],
      interviewedIds: [],
      revealedTimelineIds: world.timeline[0] ? [world.timeline[0].id] : [],
      hypotheses: [],
      choicesMade: [],
      currentChoices: [
        ...world.locations.slice(1, 3).map((l) => ({
          id: `inspect-${l.id.replace("loc-", "")}`,
          label: `Inspect ${l.name}`,
          impact: `Searches ${l.name} for evidence.`,
        })),
        ...(world.characters[0]
          ? [{ id: `interview-${world.characters[0].id.replace("char-", "")}`, label: `Interview ${world.characters[0].name}`, impact: `Questions ${world.characters[0].role}.` }]
          : []),
      ],
      checkpoints: [],
      boardNotes: "",
      queryHistory: [],
      resolution: undefined,
    };
    const [updated] = await db
      .update(storySessions)
      .set({
        status: "active",
        currentChapter: 0,
        world,
        state: resetState,
        messages: [message("assistant", `Replay initialized.\n\n${row.premise}`, { kind: "story-replay" })],
        updatedAt: new Date(),
      })
      .where(eq(storySessions.id, row.id))
      .returning();
    return { story: sanitizeStoryForClient(updated) };
  }

  const row = await loadById<typeof storySessions.$inferSelect>(storySessions, ctx.id, ctx.user.id, "Story");
  return { story: sanitizeStoryForClient(row) };
}

export async function dispatch(ctx: Ctx): Promise<unknown> {
  switch (ctx.resource) {
    case "dashboard":
      return dashboard(ctx.user.id);
    case "notebooks":
      return notebooksRoute(ctx);
    case "sources":
      return sourcesRoute(ctx);
    case "canvas":
      return canvasRoute(ctx);
    case "story":
      return storyRoute(ctx);
    case "absorb":
      if (ctx.action === "create") return absorbCreate(ctx);
      if (ctx.action === "respond") return absorbRespond(ctx);
      if (ctx.action === "experiment") return intuitiveExperiment(ctx);
      if (ctx.action === "formalize") return intuitiveFormalize(ctx);
      if (ctx.action === "assess") return intuitiveAssessment(ctx);
      if (ctx.action === "update") return intuitiveUpdate(ctx);
      if (ctx.id) return loadSession(ctx, absorbSessions);
      return db.select().from(absorbSessions).where(eq(absorbSessions.userId, ctx.user.id)).orderBy(desc(absorbSessions.updatedAt)).limit(30);
    case "brainstorm":
      if (ctx.action === "create") return brainstormCreate(ctx);
      if (ctx.action === "respond") return brainstormRespond(ctx);
      if (ctx.action === "update") return brainstormPatch(ctx);
      if (ctx.action === "delete") {
        await db.delete(brainstormSessions).where(and(eq(brainstormSessions.id, ctx.id), eq(brainstormSessions.userId, ctx.user.id)));
        return { ok: true };
      }
      if (ctx.id) return loadSession(ctx, brainstormSessions);
      return db.select().from(brainstormSessions).where(eq(brainstormSessions.userId, ctx.user.id)).orderBy(desc(brainstormSessions.updatedAt)).limit(30);
    case "forge":
      if (ctx.action === "create") return forgeCreate(ctx);
      if (ctx.action === "respond") return forgeRespond(ctx);
      if (ctx.action === "restore") return forgeRestore(ctx);
      if (ctx.action === "save-file") return forgeSaveFile(ctx);
      if (ctx.action === "mode") return forgeSetMode(ctx);
      if (ctx.id) return loadSession(ctx, forgeProjects);
      return db.select().from(forgeProjects).where(eq(forgeProjects.userId, ctx.user.id)).orderBy(desc(forgeProjects.updatedAt)).limit(30);
    case "forgePersonality":
      return forgePersonalityRoute(ctx);
    case "review":
      if (ctx.action === "start") return reviewStart(ctx);
      if (ctx.action === "grade") return reviewGrade(ctx);
      return reviewList(ctx);
    case "assess":
      if (ctx.action === "create") return assessCreate(ctx);
      if (ctx.action === "submit") return assessSubmit(ctx);
      return db.select().from(assessments).where(eq(assessments.userId, ctx.user.id)).orderBy(desc(assessments.createdAt)).limit(20);
    case "transfer":
      if (ctx.action === "create") return transferCreate(ctx);
      if (ctx.action === "answer") return transferAnswer(ctx);
      return db.select().from(transferChallenges).where(eq(transferChallenges.userId, ctx.user.id)).orderBy(desc(transferChallenges.createdAt)).limit(20);
    case "goals":
      if (ctx.action === "create") return goalsCreate(ctx);
      return goalsList(ctx);
    case "missions":
      if (ctx.action === "create") return missionsCreate(ctx);
      return missionsList(ctx);
    case "sim": {
      const access = resolvePremiumAccess(ctx.user.plan, "simulationStudio");
      if (access.locked) throw new HttpError(402, access.reason);
      return simRoute(ctx);
    }
    case "brain":
      return brainRoute(ctx);
    case "vault":
      if (ctx.action === "create") return vaultCreate(ctx);
      if (ctx.action === "update") return vaultUpdate(ctx);
      if (ctx.action === "delete") return vaultDelete(ctx);
      return vaultList(ctx);

    case "projects":
      if (ctx.action === "create") return projectsCreate(ctx);
      if (ctx.action === "update") return projectsUpdate(ctx);
      if (ctx.action === "delete") return projectsDelete(ctx);
      if (ctx.action === "get") return projectsGet(ctx);
      if (ctx.action === "list") return projectsList(ctx);
      return projectsList(ctx);
    case "tasks":
      if (ctx.action === "create") return tasksCreate(ctx);
      if (ctx.action === "list") return tasksList(ctx);
      if (ctx.id) return loadSession(ctx, tasks);
      return tasksList(ctx);
    case "portfolio":
      return portfolioRoute(ctx);
    case "agents":
      try { return await agentsRoute(ctx); }
      catch (error) { if (error instanceof AgentAccessError) throw new HttpError(error.status, error.message); throw error; }
    case "debate":
      try { return await handleDebate(ctx); }
      catch (error) { if (error instanceof DebateError) throw new HttpError(error.status, error.message); throw error; }
    case "preferences":
      return preferencesRoute(ctx);
    case "providers":
      return providersRoute(ctx);
    case "premium":
      return premiumRoute(ctx);
    case "profile":
      return profileRoute(ctx);
    case "lens":
      return lensRoute(ctx);
    case "intel":
      return intelRoute(ctx);
    case "memory":
      return memoryRoute(ctx);
    case "history":
      return historyRoute(ctx);
    default:
      throw new HttpError(404, `Unknown resource "${ctx.resource}".`);
  }
}
