import { AGENTS, AGENT_TASK, DEFAULT_AGENT_INSTRUCTION, ENVIRONMENT_AGENT } from "@/lib/agents";
import { PERSONAS, type TaskKind } from "@/lib/ai";

export type RoutingTechnique = {
  id: string;
  name: string;
  description: string;
  weight: string;
};

/**
 * These are the techniques the router actually executes, in evaluation order.
 * The UI lists this array, so the explanation can never drift from the code.
 */
export const ROUTING_TECHNIQUES: RoutingTechnique[] = [
  {
    id: "explicit-override",
    name: "Explicit override",
    description: "An @mention, or phrasing such as \"ask the tutor\", names an agent directly. It wins immediately if that agent is enabled.",
    weight: "decisive",
  },
  {
    id: "environment-affinity",
    name: "Environment affinity",
    description: "A request carries the surface it came from, so Absorb routes to the Tutor and Forge routes to the Engineer before any lexical analysis.",
    weight: "+6",
  },
  {
    id: "intent-scoring",
    name: "Intent keyword scoring",
    description: "The request is tokenised and scored against each agent's vocabulary. Multi-word phrases score higher than single tokens, minus a small penalty for very long briefs.",
    weight: "+2 / +1",
  },
  {
    id: "capability-match",
    name: "Capability matching",
    description: "The agent's declared capabilities and purpose contribute a smaller score, so an unusual request can still land with the right specialist.",
    weight: "+0.5 each",
  },
  {
    id: "availability-filter",
    name: "Availability filter",
    description: "Agents disabled in Agent Studio are removed before scoring. Disabled means unavailable, not merely hidden.",
    weight: "hard filter",
  },
  {
    id: "tier-selection",
    name: "Tier selection",
    description: "The routed task decides the model tier: reasoning-heavy work uses the strong model, routine turns use the fast one.",
    weight: "per task",
  },
  {
    id: "single-agent-default",
    name: "Single-agent default",
    description: "If no signal beats the threshold, the Orchestrator keeps the work itself instead of delegating to every agent. No theatre.",
    weight: "fallback",
  },
];

const AGENT_KEYWORDS: Record<string, string[]> = {
  orchestrator: ["which agent", "route this", "coordinate", "orchestrate", "hand off", "delegate", "who should handle"],
  tutor: ["teach me", "explain", "learn", "study", "lesson", "understand", "concept", "curriculum", "practice exercise", "tutorial", "beginner", "what is a", "how does", "base case"],
  thinker: ["brainstorm", "ideas", "options", "trade-off", "tradeoff", "decision", "compare", "analyse", "analyze", "pros and cons", "approach"],
  mentor: ["from scratch", "derive", "discover", "prove", "work it out", "figure out", "hint", "socratic", "myself", "reasoning steps"],
  challenger: ["challenge me", "argue", "argument", "assumption", "counterexample", "devil's advocate", "spar", "convince", "belief", "steelman"],
  strategist: ["roadmap", "goal", "milestone", "ambition", "plan", "sequence", "dependency", "mission", "timeline", "strategy"],
  researcher: ["research", "sources", "evidence", "investigate", "literature", "verify", "viewpoints", "citation", "find out about"],
  architect: ["architecture", "system design", "schema", "refactor", "structure", "dependency graph", "database design", "plan the code"],
  engineer: ["code", "implement", "bug", "fix", "function", "test", "build", "api", "error", "typescript", "python", "refactor the code", "compile", "broken", "not working", "crash", "stack trace", "failing", "exception"],
  examiner: ["assess", "test me", "quiz", "exam", "grade", "rubric", "assessment", "how well do i", "no-ai test"],
  judge: ["judge debate", "final judgment", "evaluate arguments", "impartial judgment"],
  curator: ["review", "revise", "revision", "remember", "forget", "forgot", "spaced", "memory", "recall", "due for review", "flashcard", "keep forgetting"],
  sim_director: ["simulate", "simulation", "simulation studio", "coordinate simulation", "plan simulation"],
  domain_expert: ["domain accuracy", "conservation law", "dimensional analysis", "scientific accuracy", "governing law", "physical constraint"],
  model_architect: ["differential equation", "ode", "design equations", "state variables", "model parameters", "coupled system", "formulate model"],
  sim_engineer: ["rk4", "numerical integration", "compile specification", "step size", "expression grammar", "simulation spec"],
  viz_designer: ["phase portrait", "phase space", "system diagram", "interactive graph", "visualization", "slider controls", "animate"],
  sim_verifier: ["verify simulation", "edge cases", "boundary test", "stress test", "parameter extremes", "check calculations"],
};

export function buildAgentPrompt(agentId: string, instruction?: string): {
  system: string;
  task: TaskKind;
  persona: string;
  sections: { label: string; content: string }[];
} {
  const agent = AGENTS.find((entry) => entry.id === agentId) ?? AGENTS[0];
  const task = AGENT_TASK[agent.id] ?? "think";
  const persona = PERSONAS[task];
  const sections = [
    { label: "Identity", content: `You are the ${agent.name} agent inside gr0tr1x.\nPurpose: ${agent.purpose}\nCapabilities: ${agent.capabilities.join(", ")}.` },
    { label: "Environment rules", content: persona },
    { label: "Non-negotiable honesty rules", content: DEFAULT_AGENT_INSTRUCTION },
    { label: "Owner instruction", content: instruction?.trim() ? instruction.trim() : "(none set — configure this in Agent Studio)" },
  ];
  return { system: sections.map((section) => `## ${section.label}\n${section.content}`).join("\n\n"), task, persona, sections };
}

export type RoutingScore = { agent: string; name: string; score: number; reasons: string[]; enabled: boolean };

export type RoutingDecision = {
  agent: string;
  agentName: string;
  task: TaskKind;
  tier: "fast" | "strong";
  technique: string;
  techniqueName: string;
  confidence: number;
  rationale: string;
  scores: RoutingScore[];
  disabled: string[];
};

const STRONG_TASKS: TaskKind[] = ["think", "mentor", "challenge", "code", "assess", "plan", "research"];

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2);
}

/**
 * Environments are addressed by their public route ("forge") while the mapping
 * table keys internal execution modes ("forge_builder"). Resolve both.
 */
export function environmentAgent(environment?: string): string | null {
  if (!environment) return null;
  if (ENVIRONMENT_AGENT[environment]) return ENVIRONMENT_AGENT[environment];
  for (const suffix of ["_builder", "_learning"]) {
    if (ENVIRONMENT_AGENT[`${environment}${suffix}`]) return ENVIRONMENT_AGENT[`${environment}${suffix}`];
  }
  return null;
}

function agentByMention(text: string): string | null {
  const lower = text.toLowerCase();
  for (const agent of AGENTS) {
    if (new RegExp(`@${agent.id}\\b`).test(lower) || new RegExp(`@${agent.name.toLowerCase().replace(/\s/g, "")}\\b`).test(lower)) {
      return agent.id;
    }
    if (lower.includes(`ask the ${agent.name.toLowerCase()}`) || lower.includes(`${agent.name.toLowerCase()} agent`)) {
      return agent.id;
    }
  }
  return null;
}

export function routeRequest(input: {
  text: string;
  environment?: string;
  enabled?: Record<string, boolean>;
}): RoutingDecision {
  const brief = input.text.trim();
  const enabled = input.enabled ?? {};
  const isEnabled = (id: string) => enabled[id] !== false;
  const wordTokens = tokens(brief);
  const lower = brief.toLowerCase();

  const disabled = AGENTS.filter((agent) => !isEnabled(agent.id)).map((agent) => agent.name);
  const affinityAgent = environmentAgent(input.environment);

  const scores: RoutingScore[] = AGENTS.map((agent) => {
    const reasons: string[] = [];
    let score = 0;
    if (!isEnabled(agent.id)) return { agent: agent.id, name: agent.name, score: 0, reasons: ["disabled in Agent Studio"], enabled: false };

    if (affinityAgent === agent.id) {
      score += 6;
      reasons.push(`environment "${input.environment}" maps here (+6)`);
    }

    for (const keyword of AGENT_KEYWORDS[agent.id] ?? []) {
      if (lower.includes(keyword)) {
        const weight = keyword.includes(" ") ? 2 : 1;
        score += weight;
        reasons.push(`matched "${keyword}" (+${weight})`);
      }
    }

    const capabilityTokens = new Set(agent.capabilities.flatMap((capability) => tokens(capability)));
    let hits = 0;
    for (const word of wordTokens) if (capabilityTokens.has(word)) hits += 1;
    if (hits) {
      const bonus = Math.min(2.5, hits * 0.5);
      score += bonus;
      reasons.push(`${hits} capability term${hits > 1 ? "s" : ""} (+${bonus.toFixed(1)})`);
    }

    if (wordTokens.length > 120) {
      score -= 1;
      reasons.push("long brief, slight penalty (−1)");
    }

    return { agent: agent.id, name: agent.name, score: Number(score.toFixed(2)), reasons: reasons.slice(0, 5), enabled: true };
  }).sort((a, b) => b.score - a.score);

  const mention = agentByMention(brief);
  let decided = scores[0];
  let technique = "single-agent-default";
  let confidence = 0.35;

  if (mention && isEnabled(mention)) {
    const target = scores.find((entry) => entry.agent === mention);
    if (target) {
      decided = target;
      technique = "explicit-override";
      confidence = 0.98;
    }
  } else if (affinityAgent && decided && decided.agent === affinityAgent) {
    technique = "environment-affinity";
    confidence = 0.9;
  } else if (decided && decided.score > 0) {
    const runnerUp = scores[1]?.score ?? 0;
    technique = decided.reasons.some((reason) => reason.includes("capability")) ? "capability-match" : "intent-scoring";
    confidence = Math.min(0.95, 0.5 + (decided.score - runnerUp) / Math.max(4, decided.score * 2));
  } else {
    decided = scores.find((entry) => entry.agent === "orchestrator") ?? scores[0];
    technique = "single-agent-default";
    confidence = 0.3;
  }

  const task = AGENT_TASK[decided.agent] ?? "think";
  const tier: "fast" | "strong" = STRONG_TASKS.includes(task) ? "strong" : "fast";
  const techniqueName = ROUTING_TECHNIQUES.find((entry) => entry.id === technique)?.name ?? "Routing";

  return {
    agent: decided.agent,
    agentName: decided.name,
    task,
    tier,
    technique,
    techniqueName,
    confidence: Number(confidence.toFixed(2)),
    rationale:
      technique === "explicit-override"
        ? `The brief names ${decided.name} directly, so the Orchestrator hands off without further scoring.`
        : technique === "environment-affinity"
          ? `The request came from an environment owned by ${decided.name}, which outweighs lexical signals.`
          : technique === "single-agent-default"
            ? "No specialist cleared the confidence threshold, so the Orchestrator keeps the work rather than delegating."
            : `Scored highest for ${decided.name} on intent and capability terms; the router passes one clear owner and the matching model tier.`,
    scores: scores.slice(0, 6),
    disabled,
  };
}
