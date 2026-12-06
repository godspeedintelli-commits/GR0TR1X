export type ChatRole = "user" | "assistant" | "mentor" | "system";

export type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  meta?: Record<string, unknown>;
  createdAt: string;
};

export type LessonPart = {
  id: string;
  title: string;
  content: string;
  explanation: string;
  example: string;
  diagram?: string;
};

export type QuizQuestion = {
  id: string;
  type: "application" | "prediction" | "calculation" | "diagnosis" | "real-world";
  prompt: string;
  options?: string[];
  correct?: string;
  explanation: string;
  category: string;
};

export type QuizResult = {
  questionId: string;
  userAnswer: string;
  isCorrect: boolean;
  feedback: string;
};

export type LearnedPart = {
  partId: string;
  mastered: boolean;
  quizResult?: QuizResult;
};

export type AbsorbRoadmap = {
  parts: LessonPart[];
  currentPartIndex: number;
};

export type DiscoveryStep = { title: string; status: "current" | "complete" | "upcoming"; note?: string };

export type Notes = {
  known: string[];
  assumptions: string[];
  discoveries: string[];
  corrections: string[];
  questions: string[];
};

export type Controls = {
  difficulty: number;
  depth: number;
  length: number;
  examples: number;
  visuals: boolean;
  socratic: boolean;
  practice: number;
  style: string;
};

export type SourceDoc = { id: string; name: string; kind: string; excerpt: string };

export type Finding = { kind: "fact" | "opinion" | "assumption" | "hypothesis" | "uncertainty"; text: string };

export type Roadmap = {
  summary: string;
  requiredKnowledge: { item: string; why: string; status: string }[];
  technicalSkills: { item: string; why: string }[];
  practicalSkills: { item: string; why: string }[];
  prerequisites: string[];
  projects: { item: string; outcome: string }[];
  experiences: string[];
  milestones: { title: string; description: string; hint: string }[];
};

export type FileNode = { path: string; language: string; content: string };

export type ForgeVersion = { id: string; label: string; note: string; createdAt: string; files: FileNode[] };

export type AssessmentItem = { id: string; type: string; prompt: string; rubric: string; key: string; concept?: string };

export type AssessmentResult = { itemId: string; answer: string; score: number | null; feedback: string };

export type AssessmentReport = {
  strengths: string[];
  weaknesses: string[];
  nextSteps: string[];
  independence: string;
};

export type MissionStep = {
  id: string;
  title: string;
  environment: "absorb" | "brainstorm" | "forge" | "assessment";
  requirement: string;
  keyword?: string;
  done: boolean;
  evidence: string;
};

export type SimSeries = { label: string; points: { x: number; y: number }[] };

export type SimResult = {
  model: string;
  summary: string;
  equation: string;
  series: SimSeries[];
  metrics: { label: string; value: string }[];
};

export type AgentDefinition = {
  id: string;
  name: string;
  purpose: string;
  capabilities: string[];
  accent: string;
};

export type AgentConfigEntry = {
  enabled: boolean;
  instruction: string;
  tier: "fast" | "strong";
  provider?: "auto" | "openai" | "anthropic";
  providerId?: string;
  model?: string;
  tools?: ("transcript" | "shared-memory" | "calculator")[];
};

export type AgentConfig = Record<string, AgentConfigEntry>;

export type CoverageObjective = {
  id: string;
  title: string;
  essential: boolean;
  status: "unexplored" | "exploring" | "derived" | "formalized";
};

export type DiscoveryExperiment = {
  id: string;
  model: string;
  modelName: string;
  params: Record<string, number>;
  summary: string;
  metrics: { label: string; value: string }[];
  prediction: string;
  createdAt: string;
};

export type Formalization = {
  terminology: string[];
  equations: string[];
  explanation: string;
  evidence: string[];
  comparison: string;
  at: string;
};

export type DiscoveryAssessment = {
  retrieval: string[];
  applications: string[];
  rubric: string;
  answers: { prompt: string; answer: string; feedback: string }[];
  done: boolean;
  score: number | null;
};

export type DiscoveryState = {
  stage: number;
  hintLevel: number;
  objectives: CoverageObjective[];
  prerequisites: { item: string; status: "unknown" | "ready" | "needs-work"; note: string }[];
  observations: string[];
  predictions: string[];
  assumptions: string[];
  discoveries: string[];
  misconceptions: string[];
  experiments: DiscoveryExperiment[];
  verdicts: { verdict: string; note: string; stage: number; at: string }[];
  formalization: Formalization | null;
  assessment: DiscoveryAssessment | null;
};

export type AbsorbSessionRecord = {
  id: string;
  topic: string;
  goal: string;
  mode: string;
  messages: ChatMessage[];
  controls: Controls;
  sources: SourceDoc[];
  concepts: string[];
  discovery: DiscoveryState | null;
  roadmap: AbsorbRoadmap;
  learnedParts: LearnedPart[];
  updatedAt: string;
};

export type SimSpecVariable = {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
  unit?: string;
};

export type SimSpecSeries = { key?: string; label: string; expression: string; unit?: string };

export type SimConstraint = {
  target: string;
  nonNegative?: boolean;
  min?: number;
  max?: number;
  note?: string;
};

export type SimSpec = {
  version: number;
  title: string;
  request: string;
  domain: string;
  summary: string;
  kind: "function" | "ode";
  axis: { label: string; min: number; max: number; samples: number };
  parameters: SimSpecVariable[];
  state: SimSpecVariable[];
  series: SimSpecSeries[];
  constraints?: SimConstraint[];
  explanation: string;
  assumptions: string[];
  limitations: string[];
  unsupported: boolean;
  unsupportedReason: string;
};

export type SimComplexity = "simple" | "standard" | "complex";

export type SimAgentId =
  | "sim_director"
  | "domain_expert"
  | "model_architect"
  | "sim_engineer"
  | "viz_designer"
  | "sim_verifier";

export type SimDirectorPlan = {
  complexity: SimComplexity;
  objective: string;
  domain: string;
  assignedAgents: SimAgentId[];
  skippedAgents: { agent: SimAgentId; reason: string }[];
  rationale: string;
};

export type SimDomainAnalysis = {
  domain: string;
  principles: string[];
  governingRelationships: string[];
  constraints: SimConstraint[];
  edgeCases: string[];
  expectedBehavior: string;
};

export type SimVizView = "curve" | "phase" | "diagram" | "sensitivity";

export type SimVizNode = {
  id: string;
  label: string;
  kind: "state" | "parameter" | "output";
  unit?: string;
};

export type SimVizLink = {
  from: string;
  to: string;
  polarity: "positive" | "negative" | "nonlinear";
  label?: string;
};

export type SimVizPreset = {
  label: string;
  description: string;
  params: Record<string, number>;
};

export type SimVizAnnotation = {
  label: string;
  axis: "x" | "y";
  value: number;
};

export type SimVizConfig = {
  defaultView: SimVizView;
  views: SimVizView[];
  phaseAxes?: { x: string; y: string } | null;
  nodes: SimVizNode[];
  links: SimVizLink[];
  presets: SimVizPreset[];
  annotations: SimVizAnnotation[];
  summary: string;
};

export type SimVerificationCheck = {
  name: string;
  passed: boolean;
  detail: string;
};

export type SimVerificationReport = {
  approved: boolean;
  status: "verified" | "mathematically-verified" | "rejected";
  scientificAccuracyVerified: boolean;
  accuracyStatement: string;
  checks: SimVerificationCheck[];
  issues: string[];
  sendBackTo?: "model_architect" | "sim_engineer" | null;
  revisionRounds: number;
  verifiedAt: string;
};

export type SimAgentStepRecord = {
  step: number;
  round: number;
  agent: SimAgentId;
  agentName: string;
  role: string;
  status: "completed" | "skipped" | "sent-back" | "rejected" | "local-fallback";
  summary: string;
  output: Record<string, unknown>;
  durationMs: number;
  provider: string;
};

export type SimAgentTrace = {
  complexity: SimComplexity;
  assignedAgents: SimAgentId[];
  skippedAgents: { agent: SimAgentId; reason: string }[];
  revisionRounds: number;
  steps: SimAgentStepRecord[];
};

export type SimVersionSnapshot = {
  version: number;
  title: string;
  note: string;
  spec: SimSpec;
  viz: SimVizConfig | null;
  verification: SimVerificationReport | null;
  createdAt: string;
};

export type SimLearningMessage = {
  id: string;
  role: "user" | "agent";
  agent?: string;
  agentName?: string;
  kind?: "question" | "explanation" | "modification";
  text: string;
  createdAt: string;
};

export type SimExperimentConfig = { id: string; label: string; params: Record<string, number>; createdAt: string };

export type GeneratedSimulationRecord = {
  id: string;
  userId: string;
  title: string;
  request: string;
  spec: SimSpec;
  viz?: SimVizConfig | null;
  verification?: SimVerificationReport | null;
  collaboration?: SimAgentTrace | null;
  versions?: SimVersionSnapshot[];
  chat?: SimLearningMessage[];
  imports?: ImportedSource[];
  version: number;
  modelSource: string;
  experiments: SimExperimentConfig[];
  createdAt: string;
  updatedAt: string;
};

/* ----------------------- shared memory ("shared brain") ----------------------- */

export type MemoryKind = "absorb" | "brainstorm" | "forge" | "simulation" | "vault";

export type MemoryRef = { kind: MemoryKind; id: string };

export type MemoryItem = {
  kind: MemoryKind;
  id: string;
  title: string;
  subtitle: string;
  snippet: string;
  updatedAt: string;
};

export type EquationCandidate = {
  text: string;
  /** true when the equation compiles on its own in the safe simulation grammar */
  ready: boolean;
};

/** A frozen, size-capped digest of one of the user's own sessions, kept as provenance. */
export type ImportedSource = {
  kind: MemoryKind;
  id: string;
  title: string;
  subtitle: string;
  digest: string;
  equations: EquationCandidate[];
  importedAt: string;
};

/* --------------------- source-first notebooks & citations ----------------- */

export type SourceKind = "file" | "text" | "note" | "url" | "youtube" | "session-summary";
export type SourceExtractionStatus = "loading" | "ready" | "failed" | "unsupported";

export type SourceChunk = {
  id: string;
  label: string;
  excerpt: string;
  location?: string;
  startOffset: number;
  endOffset: number;
};

export type SessionSummaryProvenance = {
  kind: MemoryKind | "story";
  id: string;
  title: string;
  subtitle?: string;
  summaryVersion: number;
  sourceCreatedAt?: string;
  snapshotAt: string;
  concepts?: string[];
  findings?: string[];
  decisions?: string[];
  questions?: string[];
  conclusions?: string[];
  artifacts?: string[];
  sourceRefs?: string[];
};

export type NotebookSourceRecord = {
  id: string;
  notebookId: string;
  kind: SourceKind;
  displayName: string;
  sourceRef: string;
  mimeType: string;
  folder: string;
  labels: string[];
  content: string;
  chunks: SourceChunk[];
  extractionStatus: SourceExtractionStatus;
  processingStatus: SourceExtractionStatus;
  errorMessage: string;
  selected: boolean;
  version: number;
  importedRef: SessionSummaryProvenance | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type WorkspaceResponseStyle =
  | "detailed"
  | "concise"
  | "socratic"
  | "analytical"
  | "exploratory"
  | "tutorial"
  | "custom";

export type WorkspaceSourcePolicy = "strict_selected" | "combine_general" | "separate_explicit";

export type WorkspaceInstructions = {
  purpose: string;
  context: string;
  goals: string;
  aiBehavior: string;
  responseStyle: WorkspaceResponseStyle;
  customStyle: string;
  rules: string;
  sourceUsage: WorkspaceSourcePolicy;
  specialInstructions: string;
  masterText: string;
  updatedAt: string;
};

export type WorkspaceInstructionSnapshot = {
  id: string;
  version: number;
  summary: string;
  instructions: WorkspaceInstructions;
  savedAt: string;
};

export type NotebookRecord = {
  id: string;
  title: string;
  description: string;
  activeModule: "absorb" | "brainstorm" | "forge";
  activeProjectId: string | null;
  activeSessionIds: Record<string, string>;
  instructions: WorkspaceInstructions;
  instructionsHistory: WorkspaceInstructionSnapshot[];
  archived: boolean;
  sourceCount?: number;
  selectedSourceCount?: number;
  createdAt: string;
  updatedAt: string;
};

export type CitationRef = {
  index: number;
  sourceId: string;
  sourceName: string;
  chunkId?: string;
  location?: string;
  excerpt: string;
};

/* ------------------------- brainstorm thinking canvas --------------------- */

export type CanvasNodeCategory =
  | "main_idea"
  | "question"
  | "hypothesis"
  | "fact"
  | "evidence"
  | "assumption"
  | "argument"
  | "counterargument"
  | "alternative"
  | "decision"
  | "conclusion"
  | "open_problem";

export type CanvasSourceRef = {
  sourceId: string;
  sourceName: string;
  chunkId?: string;
  location?: string;
  excerpt: string;
};

export type CanvasNode = {
  id: string;
  category: CanvasNodeCategory;
  title: string;
  body: string;
  x: number;
  y: number;
  width?: number;
  clusterId?: string | null;
  sourceRefs: CanvasSourceRef[];
  status: "accepted" | "ai-proposed";
  author: "user" | "ai";
  rationale?: string;
  createdAt: string;
};

export type CanvasEdge = {
  id: string;
  fromId: string;
  toId: string;
  label: string;
  status: "accepted" | "ai-proposed";
  author: "user" | "ai";
};

export type CanvasCluster = {
  id: string;
  label: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type CanvasViewport = {
  x: number;
  y: number;
  zoom: number;
};

export type CanvasActivityEntry = {
  id?: string;
  at?: string;
  createdAt?: string;
  actor: "user" | "ai" | "system";
  summary: string;
};

export type ThinkingCanvasRecord = {
  id: string;
  notebookId: string | null;
  sessionId: string | null;
  title: string;
  version: number;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  clusters: CanvasCluster[];
  viewport: CanvasViewport;
  activity: CanvasActivityEntry[];
  updatedAt: string;
};

/* ------------------------------- story mode ------------------------------- */

export type StoryGenre =
  | "mystery"
  | "crime"
  | "thriller"
  | "horror"
  | "scifi"
  | "fantasy"
  | "adventure"
  | "historical"
  | "espionage"
  | "political"
  | "exploration"
  | "educational"
  | "custom";

export type StoryClue = {
  id: string;
  title: string;
  kind: "document" | "testimony" | "log" | "observation" | "artifact" | "experiment";
  location: string;
  summary: string;
  detail: string;
  discovered: boolean;
  pinned?: boolean;
  sourceRef?: string;
  timestamp?: string;
};

export type StoryCharacter = {
  id: string;
  name: string;
  role: string;
  motive: string;
  location: string;
  trustworthy: boolean;
  knowledgeBoundary: string[];
  knownFacts: string[];
  secretFacts: string[];
  interviewed: boolean;
  lastStatement?: string;
};

export type StoryLocation = {
  id: string;
  name: string;
  description: string;
  inspected: boolean;
  clueIds: string[];
};

export type StoryTimelineEntry = {
  id: string;
  time: string;
  event: string;
  revealed: boolean;
  source?: string;
};

export type StoryChoice = {
  id: string;
  label: string;
  impact: string;
  irreversible?: boolean;
};

export type StoryHypothesis = {
  id: string;
  text: string;
  confidence: "low" | "medium" | "high" | number;
  status?: "active" | "supported" | "refuted";
  supportingClueIds?: string[];
  pinned?: boolean;
  createdAt?: string;
};

export type StoryQueryTable = {
  table: string;
  description: string;
  columns: string[];
  rows: Record<string, string | number | boolean>[];
};

export type StoryCanonicalTruth = {
  culpritOrRootCause: string;
  acceptedAliases: string[];
  mechanism: string;
  essentialEvidenceIds: string[];
  summary: string;
};

export type StoryWorld = {
  setting: string;
  locations: StoryLocation[];
  characters: StoryCharacter[];
  timeline: StoryTimelineEntry[];
  clues: StoryClue[];
  queryTables: StoryQueryTable[];
};

export type StoryState = {
  currentLocation: string;
  turn: number;
  inventory: string[];
  discoveredClueIds: string[];
  inspectedLocations: string[];
  interviewedIds: string[];
  revealedTimelineIds: string[];
  hypotheses: StoryHypothesis[];
  choicesMade: string[];
  currentChoices: StoryChoice[];
  checkpoints: {
    id: string;
    label: string;
    turn: number;
    createdAt: string;
    location?: string;
    discoveredClueIds?: string[];
    hypotheses?: StoryHypothesis[];
    snapshot?: Record<string, unknown>;
  }[];
  boardNotes: string;
  queryHistory: { id: string; query?: string; sql?: string; rowCount: number; summary: string; at?: string; createdAt?: string }[];
  resolution?: {
    solved: boolean;
    accusedOrRootCause?: string;
    submittedAnswer?: string;
    explanation?: string;
    feedback: string;
    score: number;
    verifiedAt?: string;
    resolvedAt?: string;
  };
};

export type StoryRecord = {
  id: string;
  notebookId: string | null;
  module: "absorb" | "brainstorm" | "forge";
  projectId: string | null;
  genre: StoryGenre;
  difficulty: "accessible" | "standard" | "rigorous";
  title: string;
  premise: string;
  objective: string;
  status: "active" | "completed" | "failed";
  chapters: { index: number; title: string; summary: string; unlocked: boolean }[];
  currentChapter: number;
  world: {
    setting: string;
    locations: StoryLocation[];
    characters: Omit<StoryCharacter, "secretFacts" | "knowledgeBoundary">[];
    timeline: StoryTimelineEntry[];
    clues: StoryClue[];
    queryTables: StoryQueryTable[];
  };
  state: StoryState;
  messages: ChatMessage[];
  canonicalReveal?: { culpritOrRootCause: string; mechanism: string; summary: string } | null;
  createdAt: string;
  updatedAt: string;
};

/* --------------------- genesis & shared brain branch tree ----------------- */

export type SharedBrainSourceNode = {
  id: string;
  notebookId: string;
  kind: SourceKind;
  displayName: string;
  sourceRef: string;
  folder: string;
  labels: string[];
  selected: boolean;
  extractionStatus: SourceExtractionStatus;
  chunkCount: number;
  charCount: number;
  version: number;
  importedRef: SessionSummaryProvenance | null;
  updatedAt: string;
};

export type SharedBrainCanvasBranch = {
  id: string;
  notebookId: string | null;
  title: string;
  nodeCount: number;
  edgeCount: number;
  clusterCount: number;
  updatedAt: string;
};

export type SharedBrainStoryBranch = {
  id: string;
  notebookId: string | null;
  module: string;
  title: string;
  genre: string;
  status: string;
  chaptersCount: number;
  updatedAt: string;
};

export type SharedBrainWorkspaceBranch = {
  id: string;
  title: string;
  description: string;
  activeModule: "absorb" | "brainstorm" | "forge";
  archived: boolean;
  hasCustomInstructions: boolean;
  sourceCount: number;
  selectedSourceCount: number;
  readySourceCount: number;
  sources: SharedBrainSourceNode[];
  canvases: SharedBrainCanvasBranch[];
  stories: SharedBrainStoryBranch[];
  updatedAt: string;
};

export type SharedBrainDebateBranch = {
  id: string;
  topic: string;
  module: string;
  status: string;
  execution: string;
  roundsCount: number;
  participantsCount: number;
  updatedAt: string;
};

export type SharedBrainKnowledgeNode = {
  id: string;
  name: string;
  domain: string;
  status: string;
  strength: number;
  recognition: number;
  explanation: number;
  application: number;
  transfer: number;
  needsReview: boolean;
  observations: number;
  updatedAt: string;
};

export type SharedBrainKnowledgeEdge = {
  id: string;
  fromId: string;
  toId: string;
  relation: string;
  strength: number;
};

export type SharedBrainGoalBranch = {
  id: string;
  title: string;
  ambition: string;
  status: string;
  updatedAt: string;
};

export type SharedBrainAnalytics = {
  masteryDistribution: {
    strong: number;
    known: number;
    learning: number;
    weak: number;
  };
  capabilityDimensions: {
    recognition: number;
    explanation: number;
    application: number;
    transfer: number;
  };
  avgStrength: number;
  domainBreakdown: {
    domain: string;
    count: number;
    avgStrength: number;
    needsReview: number;
  }[];
  sourceKindBreakdown: {
    kind: string;
    count: number;
    totalChunks: number;
    totalChars: number;
  }[];
  activitySeries: {
    date: string;
    label: string;
    events: number;
    evidence: number;
  }[];
  reviewReadiness: {
    total: number;
    dueNow: number;
    upcoming: number;
    avgEase: number;
  };
  evidenceSummary: {
    total: number;
    verified: number;
    correct: number;
    accuracyRate: number;
  };
  agentActivity: {
    agent: string;
    runs: number;
    avgDurationMs: number;
  }[];
  totalAgentRuns: number;
};

export type SharedBrainTree = {
  summary: {
    workspaces: number;
    archivedWorkspaces: number;
    workspaceSources: number;
    readySources: number;
    selectedSources: number;
    absorb: number;
    brainstorm: number;
    forge: number;
    simulation: number;
    vault: number;
    canvases: number;
    stories: number;
    debates: number;
    concepts: number;
    edges: number;
    dueReviews: number;
    activeGoals: number;
    openMisconceptions: number;
  };
  workspaces: SharedBrainWorkspaceBranch[];
  orphanCanvases: SharedBrainCanvasBranch[];
  orphanStories: SharedBrainStoryBranch[];
  memory: MemoryItem[];
  debates: SharedBrainDebateBranch[];
  knowledge: {
    nodes: SharedBrainKnowledgeNode[];
    edges: SharedBrainKnowledgeEdge[];
    edgesCount: number;
    openMisconceptions: number;
    goals: SharedBrainGoalBranch[];
  };
  analytics: SharedBrainAnalytics;
  maxImports: number;
};
