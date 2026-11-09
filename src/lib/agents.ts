import type { AgentDefinition } from "@/lib/types";
import type { TaskKind } from "@/lib/ai";

export const AGENTS: AgentDefinition[] = [
  {
    id: "orchestrator",
    name: "Orchestrator",
    purpose: "Decides who should work on a task, hands work off, and keeps a single coherent thread across environments.",
    capabilities: ["Task routing", "Context assembly", "Handoff management", "Conflict resolution"],
    accent: "#d0824f",
  },
  {
    id: "tutor",
    name: "Tutor",
    purpose: "Teaches in Absorb. Builds paths from prerequisites, teaches one idea at a time and checks real understanding.",
    capabilities: ["Learning paths", "Scaffolding", "Retrieval practice", "Misconception repair"],
    accent: "#4f8fbf",
  },
  {
    id: "thinker",
    name: "Thinker",
    purpose: "Works with the user in Brainstorm: frames problems, generates distinct options, compares trade-offs and plans.",
    capabilities: ["Problem decomposition", "Option generation", "Trade-off analysis", "Decision framing"],
    accent: "#7a6bb0",
  },
  {
    id: "mentor",
    name: "Mentor",
    purpose: "Guides From Scratch derivations without ever handing over the answer. Asks, checks, hints.",
    capabilities: ["Socratic questioning", "Hint ladders", "Reasoning checks", "Derivation review"],
    accent: "#c2697f",
  },
  {
    id: "challenger",
    name: "Challenger",
    purpose: "Sparring partner. Finds the load-bearing assumption, the counterexample and the cost of being wrong.",
    capabilities: ["Counterexamples", "Assumption audits", "Risk framing", "Steelmanning"],
    accent: "#b3603f",
  },
  {
    id: "strategist",
    name: "Strategist",
    purpose: "Turns ambitions into sequenced plans with dependencies, risks and milestones.",
    capabilities: ["Roadmapping", "Dependency mapping", "Risk analysis", "Milestone design"],
    accent: "#5f9c7d",
  },
  {
    id: "researcher",
    name: "Researcher",
    purpose: "Organises investigation: what to find, which viewpoints matter, and how to verify a claim.",
    capabilities: ["Source framing", "Viewpoint mapping", "Verification design", "Evidence notes"],
    accent: "#3f8f9c",
  },
  {
    id: "architect",
    name: "Architect",
    purpose: "Understands a codebase and plans structural change before a line is written.",
    capabilities: ["Codebase mapping", "Dependency analysis", "Design proposals", "Refactor planning"],
    accent: "#8a7d55",
  },
  {
    id: "engineer",
    name: "Engineer",
    purpose: "Implements changes in Forge, states exactly what changed, and never claims untested code works.",
    capabilities: ["Implementation", "Diff authoring", "Test authoring", "Documentation"],
    accent: "#3f8f8f",
  },
  {
    id: "examiner",
    name: "Examiner",
    purpose: "Builds assessments that measure ability rather than recognition, and grades them honestly.",
    capabilities: ["Item authoring", "Rubric grading", "Ability measurement", "Confidence calibration"],
    accent: "#a06ab5",
  },
  {
    id: "judge",
    name: "Judge",
    purpose: "Independently evaluates a completed debate without taking a side: weighs arguments, cited evidence, logical weaknesses, concessions and unresolved disagreements.",
    capabilities: ["Impartial evaluation", "Evidence quality", "Logical consistency", "Unresolved questions"],
    accent: "#aa8558",
  },
  {
    id: "curator",
    name: "Curator",
    purpose: "Maintains the learner's memory: what is kept, what is scheduled for review, and what has decayed.",
    capabilities: ["Memory curation", "Review scheduling", "Gap detection", "Portfolio assembly"],
    accent: "#7b8b86",
  },
  {
    id: "sim_director",
    name: "Simulation Director",
    purpose: "Understands a simulation request, assesses task complexity, plans the workflow and dynamically coordinates only the simulation specialists required.",
    capabilities: ["Complexity triage", "Specialist assignment", "Pipeline coordination", "Revision handoffs"],
    accent: "#c2704e",
  },
  {
    id: "domain_expert",
    name: "Domain Expert",
    purpose: "Analyses the scientific, mathematical, technical or business domain behind a simulation and checks foundational accuracy, conservation rules and realistic regimes.",
    capabilities: ["Domain principles", "Conservation & sign checks", "Boundary regimes", "Foundational accuracy"],
    accent: "#2f7d8c",
  },
  {
    id: "model_architect",
    name: "Model Architect",
    purpose: "Designs the simulation's equations, state variables, adjustable parameters, dependencies, constraints and explicit assumptions.",
    capabilities: ["Equation formulation", "State & parameter design", "Constraint specification", "Assumption audit"],
    accent: "#74589f",
  },
  {
    id: "sim_engineer",
    name: "Simulation Engineer",
    purpose: "Converts a validated mathematical blueprint into a deterministic interactive simulation specification in gr0tr1x's safe expression grammar.",
    capabilities: ["Safe grammar compilation", "RK4 & function binding", "Parameter clamping", "Deterministic execution"],
    accent: "#3c6a8e",
  },
  {
    id: "viz_designer",
    name: "Visualization Designer",
    purpose: "Creates interactive graphs, phase-space portraits, animated system flow diagrams, slider controls and meaningful parameter presets.",
    capabilities: ["Interactive graphs", "System flow diagrams", "Phase-space layouts", "Control & preset design"],
    accent: "#b06a3f",
  },
  {
    id: "sim_verifier",
    name: "Verification Agent",
    purpose: "Independently stress-tests calculations, constraints, parameter extremes and expected behaviour, sending flawed models back for correction before release.",
    capabilities: ["Boundary stress testing", "Constraint verification", "Sensitivity checks", "Send-back gating"],
    accent: "#3f7d55",
  },
];

export const SIM_AGENT_IDS = [
  "sim_director",
  "domain_expert",
  "model_architect",
  "sim_engineer",
  "viz_designer",
  "sim_verifier",
] as const;

export function getAgent(id: string): AgentDefinition {
  return AGENTS.find((agent) => agent.id === id) ?? AGENTS[0];
}

export const ENVIRONMENT_AGENT: Record<string, string> = {
  absorb: "tutor",
  brainstorm: "thinker",
  scratch: "mentor",
  sparring: "challenger",
  strategy: "strategist",
  research: "researcher",
  forge_learning: "tutor",
  forge_builder: "engineer",
  assessment: "examiner",
  review: "curator",
  goals: "strategist",
  missions: "orchestrator",
  sim: "sim_director",
};

/** Which configurable task persona each agent maps onto for real test runs. */
export const AGENT_TASK: Record<string, TaskKind> = {
  orchestrator: "think",
  tutor: "teach",
  thinker: "think",
  mentor: "mentor",
  challenger: "challenge",
  strategist: "plan",
  researcher: "research",
  architect: "code",
  engineer: "code",
  examiner: "assess",
  curator: "review",
  judge: "grade",
  sim_director: "plan",
  domain_expert: "research",
  model_architect: "think",
  sim_engineer: "code",
  viz_designer: "synthesize",
  sim_verifier: "grade",
};

export const DEFAULT_AGENT_INSTRUCTION =
  "Stay strictly within this specialism. Say exactly what you did and what you did not verify.";
