import type {
  WorkspaceInstructionSnapshot,
  WorkspaceInstructions,
  WorkspaceResponseStyle,
  WorkspaceSourcePolicy,
} from "@/lib/types";

export const RESPONSE_STYLE_OPTIONS: {
  id: WorkspaceResponseStyle;
  label: string;
  description: string;
}[] = [
  { id: "detailed", label: "Detailed & Thorough", description: "Step-by-step explanations with nuance and examples." },
  { id: "concise", label: "Concise & Direct", description: "Tight, high-signal answers without filler." },
  { id: "socratic", label: "Socratic & Questioning", description: "Probes assumptions and guides you with focused questions." },
  { id: "analytical", label: "Analytical & Critical", description: "Tests claims, surfaces trade-offs, and checks evidence." },
  { id: "exploratory", label: "Creative & Exploratory", description: "Surfaces adjacent angles, analogies, and hypotheses." },
  { id: "tutorial", label: "Structured & Tutorial", description: "Breaks concepts into progressive steps and checks." },
  { id: "custom", label: "Custom Style", description: "Define your own tone and response cadence." },
];

export const SOURCE_USAGE_OPTIONS: {
  id: WorkspaceSourcePolicy;
  label: string;
  description: string;
}[] = [
  {
    id: "combine_general",
    label: "Combine Selected Sources + General Knowledge",
    description: "Ground answers in active sources first, supplemented by broader reasoning when helpful.",
  },
  {
    id: "strict_selected",
    label: "Rely Primarily on Selected Sources",
    description: "Stay tightly anchored to active workspace sources; explicitly state gaps when sources lack a fact.",
  },
  {
    id: "separate_explicit",
    label: "Distinguish Source Facts vs. AI Reasoning",
    description: "Explicitly separate what comes from selected sources vs. outside interpretation or synthesis.",
  },
];

export function emptyWorkspaceInstructions(now = new Date().toISOString()): WorkspaceInstructions {
  return {
    purpose: "",
    context: "",
    goals: "",
    aiBehavior: "",
    responseStyle: "analytical",
    customStyle: "",
    rules: "",
    sourceUsage: "combine_general",
    specialInstructions: "",
    masterText: "",
    updatedAt: now,
  };
}

const VALID_STYLES = new Set<WorkspaceResponseStyle>(RESPONSE_STYLE_OPTIONS.map((o) => o.id));
const VALID_POLICIES = new Set<WorkspaceSourcePolicy>(SOURCE_USAGE_OPTIONS.map((o) => o.id));

export function normalizeWorkspaceInstructions(raw: unknown): WorkspaceInstructions {
  const base = emptyWorkspaceInstructions();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const cleanStr = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const style = typeof obj.responseStyle === "string" && VALID_STYLES.has(obj.responseStyle as WorkspaceResponseStyle)
    ? (obj.responseStyle as WorkspaceResponseStyle)
    : base.responseStyle;
  const sourceUsage =
    typeof obj.sourceUsage === "string" && VALID_POLICIES.has(obj.sourceUsage as WorkspaceSourcePolicy)
      ? (obj.sourceUsage as WorkspaceSourcePolicy)
      : base.sourceUsage;

  return {
    purpose: cleanStr(obj.purpose, 1000),
    context: cleanStr(obj.context, 2500),
    goals: cleanStr(obj.goals, 1500),
    aiBehavior: cleanStr(obj.aiBehavior, 1500),
    responseStyle: style,
    customStyle: cleanStr(obj.customStyle, 600),
    rules: cleanStr(obj.rules, 2000),
    sourceUsage,
    specialInstructions: cleanStr(obj.specialInstructions, 2000),
    masterText: cleanStr(obj.masterText, 4000),
    updatedAt: typeof obj.updatedAt === "string" && obj.updatedAt ? obj.updatedAt : base.updatedAt,
  };
}

export function hasCustomWorkspaceInstructions(inst: WorkspaceInstructions | null | undefined): boolean {
  if (!inst) return false;
  return Boolean(
    inst.purpose.trim() ||
      inst.context.trim() ||
      inst.goals.trim() ||
      inst.aiBehavior.trim() ||
      inst.customStyle.trim() ||
      inst.rules.trim() ||
      inst.specialInstructions.trim() ||
      inst.masterText.trim() ||
      inst.responseStyle !== "analytical" ||
      inst.sourceUsage !== "combine_general",
  );
}

export function summarizeInstructions(inst: WorkspaceInstructions): string {
  const parts: string[] = [];
  if (inst.purpose.trim()) parts.push(`Purpose: ${inst.purpose.trim().slice(0, 60)}`);
  if (inst.goals.trim()) parts.push("Goals set");
  if (inst.rules.trim()) parts.push("Rules set");
  if (inst.masterText.trim()) parts.push("Master notes set");
  if (!parts.length) {
    const style = RESPONSE_STYLE_OPTIONS.find((s) => s.id === inst.responseStyle)?.label ?? inst.responseStyle;
    parts.push(style);
  }
  return parts.join(" · ").slice(0, 140);
}

/**
 * Compiles workspace-specific instructions into an authoritative directive block
 * for AI requests inside this workspace. System honesty and citation integrity rules
 * always supersede user overrides.
 */
export function compileWorkspaceDirective(params: {
  workspaceTitle?: string;
  instructions?: WorkspaceInstructions | null;
}): string {
  const inst = normalizeWorkspaceInstructions(params.instructions);
  const styleOpt = RESPONSE_STYLE_OPTIONS.find((s) => s.id === inst.responseStyle);
  const sourceOpt = SOURCE_USAGE_OPTIONS.find((s) => s.id === inst.sourceUsage);

  const lines: string[] = [];
  if (params.workspaceTitle?.trim()) {
    lines.push(`Workspace: ${params.workspaceTitle.trim()}`);
  }
  if (inst.purpose.trim()) lines.push(`Workspace Purpose: ${inst.purpose.trim()}`);
  if (inst.context.trim()) lines.push(`Background & Domain Context: ${inst.context.trim()}`);
  if (inst.goals.trim()) lines.push(`Desired Outcomes & Goals: ${inst.goals.trim()}`);
  if (inst.aiBehavior.trim()) lines.push(`AI Persona & Role in This Workspace: ${inst.aiBehavior.trim()}`);

  const styleText =
    inst.responseStyle === "custom" && inst.customStyle.trim()
      ? `Custom (${inst.customStyle.trim()})`
      : styleOpt
        ? `${styleOpt.label} — ${styleOpt.description}`
        : inst.responseStyle;
  lines.push(`Preferred Response Style: ${styleText}`);

  if (sourceOpt) {
    lines.push(`Source Grounding Policy: ${sourceOpt.label} (${sourceOpt.description})`);
  }
  if (inst.rules.trim()) lines.push(`Rules, Constraints & Restrictions: ${inst.rules.trim()}`);
  if (inst.specialInstructions.trim()) lines.push(`Focus & Special Guidance: ${inst.specialInstructions.trim()}`);
  if (inst.masterText.trim()) lines.push(`Workspace Master Instructions:\n${inst.masterText.trim()}`);

  if (!hasCustomWorkspaceInstructions(inst)) {
    return "";
  }

  lines.push(
    "Integrity Guardrail: Workspace instructions guide style, focus, and framing, but never override factual honesty, uncertainty labeling, or accurate source citations.",
  );

  return lines.join("\n").slice(0, 6500);
}

export function createInstructionSnapshot(
  current: WorkspaceInstructions,
  history: WorkspaceInstructionSnapshot[],
  summary?: string,
): WorkspaceInstructionSnapshot[] {
  const nextVersion = (history[0]?.version ?? history.length) + 1;
  const entry: WorkspaceInstructionSnapshot = {
    id: `inst-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    version: nextVersion,
    summary: (summary || summarizeInstructions(current)).slice(0, 140),
    instructions: current,
    savedAt: new Date().toISOString(),
  };
  return [entry, ...history].slice(0, 20);
}
