import type { TaskKind } from "@/lib/ai";
import type { ModuleId } from "@/lib/modes";
import type { ImportedSource } from "@/lib/types";

export type AgentProvider = "auto" | "openai" | "anthropic";
export type AgentTool = "transcript" | "shared-memory" | "calculator";
export type AgentModel = {
  provider: AgentProvider;
  /** A provider record created in Settings → AI Providers. */
  providerId?: string;
  model: string;
  tier: "fast" | "strong";
};
export type RegisteredAgent = {
  id: string; name: string; purpose: string; capabilities: string[]; accent: string;
  system: string; task: TaskKind; tools: AgentTool[]; model: AgentModel;
  ownerId: string | null; origin: "prebuilt" | "personal"; enabled: boolean;
};
export type DebateParticipant = RegisteredAgent & { role: string; perspective: string };
export type StageId = "opening" | "rebuttal" | "cross" | "revision" | "closing" | "judgment";
export const DEBATE_STAGES: { id: StageId; title: string; short: string; description: string }[] = [
  { id: "opening", title: "Opening Arguments", short: "Opening", description: "Establish positions, assumptions and the evidence each would need." },
  { id: "rebuttal", title: "Rebuttal", short: "Rebuttal", description: "Challenge a specific claim made by another participant." },
  { id: "cross", title: "Cross-Examination", short: "Cross-exam", description: "Ask one another direct questions, then defend the reasoning." },
  { id: "revision", title: "Revision", short: "Revision", description: "Revise or defend positions in response to the strongest objections." },
  { id: "closing", title: "Closing Arguments", short: "Closing", description: "State the strongest surviving argument and its remaining limitations." },
  { id: "judgment", title: "Final Judgment", short: "Judgment", description: "An independent Judge weighs reasoning, evidence and unresolved disagreements." },
];
export type Judgment = {
  summary: string;
  evaluations: { agentId: string; strengths: string[]; weaknesses: string[]; evidence: string }[];
  agreements: string[]; disagreements: string[]; gaps: string[]; conclusion: string;
};
export type DebateContribution = {
  id: string; agentId: string; agentName: string; role: string; text: string;
  turn: "argument" | "question" | "answer" | "judgment"; targetAgentId: string | null;
  respondsTo: string[]; provider: string; model: string; preview: boolean; createdAt: string;
  judgment?: Judgment;
  tools: { tool: AgentTool; input: string; result: string }[];
};
export type DebateRound = {
  id: StageId; attempt: number; status: "upcoming" | "active" | "completed" | "skipped";
  contributions: DebateContribution[]; startedAt: string | null; completedAt: string | null;
  note?: string;
};
export type ArchivedRound = DebateRound & { archivedAt: string; reason: string };
export type DebateRecord = {
  id: string; userId: string; module: ModuleId; topic: string; context: string;
  participants: DebateParticipant[]; judge: RegisteredAgent; imports: ImportedSource[];
  execution: "live" | "preview"; status: "ready" | "running" | "paused" | "completed" | "error";
  currentRound: number; rounds: DebateRound[]; archive: ArchivedRound[];
  error: string | null; leaseToken: string | null; leaseUntil: string | null;
  createdAt: string; updatedAt: string;
};
export type AgentCatalogue = { agents: RegisteredAgent[]; customAccess: boolean; testAccess: boolean; providerConfigured: boolean };
export const MODULE_DEBATE = {
  absorb: { title: "Understand both sides.", description: "Let distinct teaching perspectives test a concept, theory or explanation.", topicPlaceholder: "Which explanation or theory do you want to understand more deeply?", defaults: ["tutor", "challenger"], roles: ["Explain the strongest account", "Test the explanation"], perspectives: ["Build a clear explanation from principles and examples.", "Look for counterexamples, misconceptions and missing evidence."], context: "Teach the learner why the explanations differ. Make prerequisites explicit; distinguish a useful analogy from a literal mechanism. Do not equate persuasive argument with established science." },
  brainstorm: { title: "Give your idea a worthy opponent.", description: "Bring different agents to the same question. Follow what changes when their reasoning meets.", topicPlaceholder: "What idea, assumption or strategy should the agents debate?", defaults: ["thinker", "challenger"], roles: ["Make the strongest case", "Challenge the assumptions"], perspectives: ["Develop the strongest defensible case for the idea.", "Challenge the load-bearing assumptions and propose alternatives."], context: "Compare real alternatives, risks, constraints and incentives. Challenge weak premises and distinguish facts from assumptions. Treat positions as provisional, not instructions to blindly agree." },
  forge: { title: "Pressure-test the technical decision.", description: "Debate architectures and implementation trade-offs before committing to a direction.", topicPlaceholder: "Which architecture or implementation decision should be debated?", defaults: ["architect", "engineer"], roles: ["Design for the long term", "Defend practical delivery"], perspectives: ["Prioritize maintainability, sound abstractions and architectural constraints.", "Prioritize simple implementation, delivery cost, testability and operational failure modes."], context: "Inspect only the project context actually supplied. Compare engineering trade-offs and failure modes. Never claim code was executed, dependencies inspected or tests passed without actual tool results." },
} satisfies Record<ModuleId, { title: string; description: string; topicPlaceholder: string; defaults: string[]; roles: string[]; perspectives: string[]; context: string }>;
