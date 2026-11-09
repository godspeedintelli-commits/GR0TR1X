export type ModuleId = "absorb" | "brainstorm" | "forge";

export type ModeKind = "guided" | "discovery" | "collab" | "critical" | "planning" | "research" | "builder" | "tutor";

export type ModeDefinition = {
  id: string;
  module: ModuleId;
  label: string;
  short: string;
  description: string;
  kind: ModeKind;
  icon: "book" | "compass" | "sparkles" | "swords" | "map" | "telescope" | "hammer" | "graduation" | "atom";
  accent: string;
  /** Shown on the selector badge when the mode behaves unusually. */
  badge?: string;
};

/**
 * The complete mode registry. Exactly three modules exist; modes live inside
 * them. Every mode id is stored on its session, so switching modes never
 * mutates or discards existing work.
 *
 * Brainstorm's `normal` id is retained from the original build (it was labelled
 * "Normal Brainstorm"); it is now surfaced as "Collaborate".
 */
export const MODES: Record<ModuleId, ModeDefinition[]> = {
  absorb: [
    {
      id: "guided",
      module: "absorb",
      label: "Guided Learning",
      short: "Guided",
      description: "A tutor builds the path: explain, example, check understanding, adapt.",
      kind: "guided",
      icon: "book",
      accent: "#2f7d8c",
    },
    {
      id: "intuitive",
      module: "absorb",
      label: "Learn Intuitively",
      short: "Intuitive",
      description: "Discover it yourself first, then meet the formal version. Covers the whole topic.",
      kind: "discovery",
      icon: "compass",
      accent: "#b06a3f",
      badge: "discovery",
    },
  ],
  brainstorm: [
    {
      id: "normal",
      module: "brainstorm",
      label: "Collaborate",
      short: "Collaborate",
      description: "Open collaboration: frame the problem, options, trade-offs, next steps.",
      kind: "collab",
      icon: "sparkles",
      accent: "#74589f",
    },
    {
      id: "scratch",
      module: "brainstorm",
      label: "From Scratch",
      short: "From Scratch",
      description: "You derive it. The mentor questions and hints, never answers for you.",
      kind: "discovery",
      icon: "compass",
      accent: "#c2697f",
    },
    {
      id: "sparring",
      module: "brainstorm",
      label: "Socratic Sparring",
      short: "Sparring",
      description: "Your assumptions get tested: counterexamples, evidence, cost of error.",
      kind: "critical",
      icon: "swords",
      accent: "#b3603f",
    },
    {
      id: "strategy",
      module: "brainstorm",
      label: "Strategic Planning",
      short: "Strategy",
      description: "Ambition to sequenced plan: skills, dependencies, risks, milestones.",
      kind: "planning",
      icon: "map",
      accent: "#5f9c7d",
    },
    {
      id: "research",
      module: "brainstorm",
      label: "Research & Exploration",
      short: "Research",
      description: "Investigate a subject, organise evidence and viewpoints, stay honest.",
      kind: "research",
      icon: "telescope",
      accent: "#3f8f9c",
    },
  ],
  forge: [
    {
      id: "builder",
      module: "forge",
      label: "Builder Mode",
      short: "Builder",
      description: "Inspect, plan, implement, verify. Reviewable changes and version history.",
      kind: "builder",
      icon: "hammer",
      accent: "#3c6a8e",
    },
    {
      id: "learning",
      module: "forge",
      label: "Learning Mode",
      short: "Learning",
      description: "A programming tutor: hints and questions, you write the code.",
      kind: "tutor",
      icon: "graduation",
      accent: "#5f7d9c",
    },
  ],
};

export const MODULE_LABEL: Record<ModuleId, string> = {
  absorb: "Absorb",
  brainstorm: "Brainstorm",
  forge: "Forge",
};

export function modesFor(module: ModuleId): ModeDefinition[] {
  return MODES[module];
}

export function getMode(module: ModuleId, id: string): ModeDefinition {
  return MODES[module].find((mode) => mode.id === id) ?? MODES[module][0];
}

export function isValidMode(module: ModuleId, id: string): boolean {
  return MODES[module].some((mode) => mode.id === id);
}

export const DEFAULT_MODE: Record<ModuleId, string> = {
  absorb: "guided",
  brainstorm: "normal",
  forge: "builder",
};

/* ------------------------- Learn Intuitively stages ------------------------ */

export type DiscoveryStageDefinition = {
  key: string;
  label: string;
  directive: string;
  learnerAction: string;
};

/**
 * The discovery arc. `key` values are persisted; `label` is what the learner
 * sees. `directive` is injected into the model instructions, so the ordering is
 * enforced in code as well as in the prompt.
 */
export const DISCOVERY_STAGES: DiscoveryStageDefinition[] = [
  {
    key: "observe",
    label: "Observe",
    directive: "Ask the learner to describe a concrete observation or experience related to the topic. Do NOT explain anything yet.",
    learnerAction: "Describe what you notice.",
  },
  {
    key: "wonder",
    label: "Wonder",
    directive: "Ask what puzzles them and which question they most want answered. Do NOT answer it.",
    learnerAction: "Name what puzzles you.",
  },
  {
    key: "predict",
    label: "Predict",
    directive: "Ask for a committed prediction, with their reasoning, about what would happen. Do not confirm or correct yet.",
    learnerAction: "Commit to a prediction.",
  },
  {
    key: "experiment",
    label: "Experiment",
    directive: "Propose one safe experiment or a validated simulation they can run. Ask what they expect to see. Never invent numbers.",
    learnerAction: "Run something and report what happened.",
  },
  {
    key: "discover",
    label: "Discover",
    directive: "Ask what pattern or relationship they notice in the observations. Do not name the principle.",
    learnerAction: "Describe the pattern.",
  },
  {
    key: "hypothesize",
    label: "Hypothesize",
    directive: "Ask them to state their own explanation or rule in their own words, including when it would fail.",
    learnerAction: "State your own rule.",
  },
  {
    key: "challenge",
    label: "Challenge",
    directive: "Present a sharp counterexample or edge case and ask them to defend or revise their rule. Be exact about what breaks.",
    learnerAction: "Defend or revise.",
  },
  {
    key: "derive",
    label: "Derive",
    directive: "Ask them to derive the relationship from their rule, naming quantities and units. Do not hand over the algebra.",
    learnerAction: "Derive the relationship.",
  },
  {
    key: "formalize",
    label: "Formalize",
    directive: "The learner has derived enough. Now present the established terminology, equations, scientific explanation and evidence, and compare it explicitly with their derivation: what they got right, what needed correcting, what is still open.",
    learnerAction: "Compare your derivation with the accepted account.",
  },
  {
    key: "master",
    label: "Master",
    directive: "Ask retrieval and unfamiliar-application questions, then assess understanding honestly. This closes the loop; explanations are always allowed now.",
    learnerAction: "Retrieve, apply, and be assessed.",
  },
];

export const FORMALIZE_STAGE = DISCOVERY_STAGES.findIndex((stage) => stage.key === "formalize");
export const MASTER_STAGE = DISCOVERY_STAGES.findIndex((stage) => stage.key === "master");

export function stageAt(index: number): DiscoveryStageDefinition {
  return DISCOVERY_STAGES[Math.min(Math.max(index, 0), DISCOVERY_STAGES.length - 1)];
}

/** Learn Intuitively may always explain from Formalize onward. */
export function mayExplain(stageIndex: number): boolean {
  return stageIndex >= FORMALIZE_STAGE;
}

export const HINT_LADDER = [
  "Re-read your own last sentence: which word is doing the most work, and can you define it?",
  "Name the quantity or object involved and what units or terms it would carry.",
  "Consider an extreme case: what happens when the effect is nearly zero, or enormous?",
  "Compare two cases that differ in only one thing. What changes, and in which direction?",
  "Write the relationship as words first — 'when A doubles, B…' — before any symbols.",
  "Try the smallest possible numerical example and compute it by hand.",
  "State what your rule predicts, then look for an observation that would contradict it.",
  "You are one step from the mechanism: connect cause to effect explicitly and say why the connection holds.",
];

export function hintFor(level: number): string {
  return HINT_LADDER[Math.min(Math.max(level, 0), HINT_LADDER.length - 1)];
}
