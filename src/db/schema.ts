import { pgTable, uuid, text, timestamp, jsonb, integer, boolean, real } from "drizzle-orm/pg-core";
import type { ProviderModel } from "@/lib/providers-types";
import { sql } from "drizzle-orm";
import type { AgentConfig } from "@/lib/types";
import type { AgentModel, AgentTool, DebateParticipant, RegisteredAgent, DebateRound, ArchivedRound } from "@/lib/debate-types";
import type {
  ChatMessage,
  Notes,
  DiscoveryStep,
  Controls,
  SourceDoc,
  DiscoveryState,
  Finding,
  SimSpec,
  SimVizConfig,
  SimVerificationReport,
  SimAgentTrace,
  SimVersionSnapshot,
  SimLearningMessage,
  ImportedSource,
  Roadmap,
  FileNode,
  ForgeVersion,
  AssessmentItem,
  AssessmentResult,
  AssessmentReport,
  MissionStep,
  SimResult,
} from "@/lib/types";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  displayName: text("display_name").notNull(),
  lens: text("lens").notNull().default("general"),
  plan: text("plan").notNull().default("free"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const authSessions = pgTable("auth_sessions", {
  token: text("token").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const preferences = pgTable("preferences", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  difficulty: integer("difficulty").notNull().default(3),
  depth: integer("depth").notNull().default(3),
  length: integer("length").notNull().default(3),
  examples: integer("examples").notNull().default(2),
  visuals: boolean("visuals").notNull().default(true),
  socratic: boolean("socratic").notNull().default(true),
  practice: integer("practice").notNull().default(3),
  style: text("style").notNull().default("clear"),
  theme: text("theme").notNull().default("light"),
  reducedMotion: boolean("reduced_motion").notNull().default(false),
  modes: jsonb("modes").$type<Record<string, string>>().notNull().default(sql`'{}'::jsonb`),
  defaultProviderId: text("default_provider_id").notNull().default(""),
  providerFallbacks: jsonb("provider_fallbacks").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  modelRoutes: jsonb("model_routes").$type<Record<string, { providerId: string; model: string }>>().notNull().default(sql`'{}'::jsonb`),
  agentConfig: jsonb("agent_config")
    .$type<AgentConfig>()
    .notNull()
    .default(sql`'{}'::jsonb`),
  customLenses: jsonb("custom_lenses")
    .$type<{ id: string; name: string; blurb: string; focus: string[] }[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Provider API keys are stored only as AES-256-GCM ciphertext (see src/lib/secret-vault.ts).
export const aiProviders = pgTable("ai_providers", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  preset: text("preset").notNull().default("custom"),
  baseUrl: text("base_url").notNull(),
  keyCipher: text("key_cipher").notNull().default(""),
  status: text("status").notNull().default("untested"),
  lastError: text("last_error").notNull().default(""),
  lastTestAt: timestamp("last_test_at", { withTimezone: true }),
  latencyMs: integer("latency_ms").notNull().default(0),
  modelCount: integer("model_count").notNull().default(0),
  models: jsonb("models").$type<ProviderModel[]>().notNull().default(sql`'[]'::jsonb`),
  modelsSource: text("models_source").notNull().default("none"),
  defaultModel: text("default_model").notNull().default(""),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const goals = pgTable("goals", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  ambition: text("ambition").notNull(),
  roadmap: jsonb("roadmap").$type<Roadmap | null>(),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const knowledgeNodes = pgTable("knowledge_nodes", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  domain: text("domain").notNull().default("general"),
  summary: text("summary").notNull().default(""),
  recognition: real("recognition").notNull().default(0),
  explanation: real("explanation").notNull().default(0),
  application: real("application").notNull().default(0),
  transfer: real("transfer").notNull().default(0),
  strength: real("strength").notNull().default(0),
  observations: integer("observations").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
  status: text("status").notNull().default("learning"),
  needsReview: boolean("needs_review").notNull().default(false),
  lastReviewedAt: timestamp("last_reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const knowledgeEdges = pgTable("knowledge_edges", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  fromId: uuid("from_id").notNull(),
  toId: uuid("to_id").notNull(),
  relation: text("relation").notNull().default("related-to"),
  strength: real("strength").notNull().default(1),
});

export const evidence = pgTable("evidence", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  source: text("source").notNull(),
  concept: text("concept").notNull(),
  domain: text("domain").notNull().default("general"),
  kind: text("kind").notNull(),
  correct: boolean("correct").notNull(),
  verified: boolean("verified").notNull().default(true),
  score: real("score"),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const misconceptions = pgTable("misconceptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  concept: text("concept").notNull(),
  misconception: text("misconception").notNull(),
  corrected: boolean("corrected").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const absorbSessions = pgTable("absorb_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  topic: text("topic").notNull(),
  goal: text("goal").notNull().default(""),
  mode: text("mode").notNull().default("guided"),
  discovery: jsonb("discovery").$type<DiscoveryState | null>(),
  messages: jsonb("messages").$type<ChatMessage[]>().notNull(),
  controls: jsonb("controls").$type<Controls>().notNull(),
  sources: jsonb("sources").$type<SourceDoc[]>().notNull(),
  concepts: jsonb("concepts").$type<string[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const brainstormSessions = pgTable("brainstorm_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  mode: text("mode").notNull().default("normal"),
  title: text("title").notNull(),
  problem: text("problem").notNull(),
  status: text("status").notNull().default("in_progress"),
  currentStep: integer("current_step").notNull().default(0),
  steps: jsonb("steps").$type<DiscoveryStep[]>().notNull(),
  messages: jsonb("messages").$type<ChatMessage[]>().notNull(),
  notes: jsonb("notes").$type<Notes>().notNull(),
  findings: jsonb("findings").$type<Finding[]>().notNull(),
  imports: jsonb("imports").$type<ImportedSource[]>().notNull().default(sql`'[]'::jsonb`),
  review: text("review"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const forgeProjects = pgTable("forge_projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  goal: text("goal").notNull(),
  mode: text("mode").notNull().default("builder"),
  stack: text("stack").notNull().default("TypeScript"),
  files: jsonb("files").$type<FileNode[]>().notNull(),
  history: jsonb("history").$type<ForgeVersion[]>().notNull(),
  messages: jsonb("messages").$type<ChatMessage[]>().notNull(),
  imports: jsonb("imports").$type<ImportedSource[]>().notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const vaultItems = pgTable("vault_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("note"),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  tags: jsonb("tags").$type<string[]>().notNull(),
  source: text("source").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const assessments = pgTable("assessments", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  subject: text("subject").notNull(),
  mode: text("mode").notNull().default("assisted"),
  items: jsonb("items").$type<AssessmentItem[]>().notNull(),
  results: jsonb("results").$type<AssessmentResult[]>().notNull(),
  report: jsonb("report").$type<AssessmentReport | null>(),
  score: real("score"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const missions = pgTable("missions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  objective: text("objective").notNull(),
  deliverable: text("deliverable").notNull(),
  steps: jsonb("steps").$type<MissionStep[]>().notNull(),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reviewItems = pgTable("review_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  concept: text("concept").notNull(),
  domain: text("domain").notNull().default("general"),
  formats: jsonb("formats").$type<string[]>().notNull(),
  reps: integer("reps").notNull().default(0),
  lapses: integer("lapses").notNull().default(0),
  ease: real("ease").notNull().default(2.5),
  intervalDays: real("interval_days").notNull().default(1),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  lastResult: text("last_result").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const transferChallenges = pgTable("transfer_challenges", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  concept: text("concept").notNull(),
  fromDomain: text("from_domain").notNull(),
  toDomain: text("to_domain").notNull(),
  prompt: text("prompt").notNull(),
  answer: text("answer").notNull().default(""),
  verdict: text("verdict").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const agentRuns = pgTable("agent_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  agent: text("agent").notNull(),
  task: text("task").notNull(),
  status: text("status").notNull().default("completed"),
  detail: text("detail").notNull().default(""),
  durationMs: integer("duration_ms").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const simulations = pgTable("simulations", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  model: text("model").notNull(),
  params: jsonb("params").$type<Record<string, number>>().notNull(),
  result: jsonb("result").$type<SimResult>().notNull(),
  prediction: text("prediction").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const events = pgTable("events", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  refId: text("ref_id").notNull().default(""),
  label: text("label").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const generatedSimulations = pgTable("generated_simulations", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  request: text("request").notNull(),
  spec: jsonb("spec").$type<SimSpec>().notNull(),
  viz: jsonb("viz").$type<SimVizConfig | null>(),
  verification: jsonb("verification").$type<SimVerificationReport | null>(),
  collaboration: jsonb("collaboration").$type<SimAgentTrace | null>(),
  versions: jsonb("versions").$type<SimVersionSnapshot[]>().notNull().default(sql`'[]'::jsonb`),
  chat: jsonb("chat").$type<SimLearningMessage[]>().notNull().default(sql`'[]'::jsonb`),
  imports: jsonb("imports").$type<ImportedSource[]>().notNull().default(sql`'[]'::jsonb`),
  version: integer("version").notNull().default(1),
  modelSource: text("model_source").notNull().default("generated"),
  experiments: jsonb("experiments")
    .$type<{ id: string; label: string; params: Record<string, number>; createdAt: string }[]>()
    .notNull()
    .default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Personal agents extend the central registry; access is always owner-scoped.
export const personalAgents = pgTable("personal_agents", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  purpose: text("purpose").notNull(),
  instructions: text("instructions").notNull(),
  capabilities: jsonb("capabilities").$type<string[]>().notNull().default([]),
  tools: jsonb("tools").$type<AgentTool[]>().notNull().default([]),
  model: jsonb("model").$type<AgentModel>().notNull(),
  accent: text("accent").notNull().default("#7e9d9a"),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const debates = pgTable("debates", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  module: text("module").notNull(),
  topic: text("topic").notNull(),
  context: text("context").notNull().default(""),
  participants: jsonb("participants").$type<DebateParticipant[]>().notNull(),
  judge: jsonb("judge").$type<RegisteredAgent>().notNull(),
  imports: jsonb("imports").$type<ImportedSource[]>().notNull().default([]),
  execution: text("execution").notNull().default("live"),
  status: text("status").notNull().default("ready"),
  currentRound: integer("current_round").notNull().default(0),
  rounds: jsonb("rounds").$type<DebateRound[]>().notNull(),
  archive: jsonb("archive").$type<ArchivedRound[]>().notNull().default([]),
  error: text("error"),
  leaseToken: uuid("lease_token"),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});


export const projects = pgTable("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  goal: text("goal").notNull().default(""),
  mode: text("mode").notNull().default("builder"),
  status: text("status").notNull().default("active"),
  personality_name: text("personality_name").notNull().default("default"),
  personality_role: text("personality_role").notNull().default("assistant"),
  personality_traits: text("personality_traits").notNull().default("analytical"),
  personality_instructions: text("personality_instructions").notNull().default(""),
  personality_style: text("personality_style").notNull().default("clear"),
  personality_goals: text("personality_goals").notNull().default(""),
  personality_restrictions: text("personality_restrictions").notNull().default(""),
  files: jsonb("files").notNull().default([]),
  skills: jsonb("skills").notNull().default([]),
  agents: jsonb("agents").notNull().default([]),
  tools: jsonb("tools").notNull().default([]),
  model_preferences: jsonb("model_preferences").notNull().default({}),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  config_version: integer("config_version").notNull().default(1)
});
// Tasks table — per-project work items with inherited project context
export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  instructions: text("instructions").notNull().default(""),
  personality_name: text("personality_name").notNull().default("default"),
  personality_role: text("personality_role").notNull().default("assistant"),
  personality_traits: text("personality_traits").notNull().default("analytical"),
  personality_style: text("personality_style").notNull().default("clear"),
  personality_goals: text("personality_goals").notNull().default(""),
  personality_restrictions: text("personality_restrictions").notNull().default(""),
  status: text("status").notNull().default("active"),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
