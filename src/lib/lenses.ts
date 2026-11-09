export type Lens = {
  id: string;
  name: string;
  blurb: string;
  accent: string;
  focus: string[];
  terminology: string[];
  assignments: string[];
  objectives: string[];
};

export const LENSES: Lens[] = [
  {
    id: "general",
    name: "General explorer",
    blurb: "No specialisation. Useful when you are still deciding what to focus on.",
    accent: "#7b8b86",
    focus: ["Fundamentals before specialisation", "Broad, curiosity-led study", "Cross-domain connections"],
    terminology: [],
    assignments: ["Explain a concept you just learned to someone outside your field", "Find one idea from another discipline that changes how you see your topic"],
    objectives: ["Build a broad base", "Notice links between fields"],
  },
  {
    id: "software-developer",
    name: "Software developer",
    blurb: "Engineering practice: architecture, code quality, testing, debugging and review.",
    accent: "#4f8fbf",
    focus: ["Language and runtime fundamentals", "Data structures and algorithms", "Testing, debugging and code review", "System design and trade-offs"],
    terminology: ["idempotent", "invariant", "coupling", "blast radius", "regression"],
    assignments: ["Refactor one duplicated block into a tested function", "Explain an algorithm's complexity and where it breaks down"],
    objectives: ["Write code you can defend in review", "Diagnose failures from evidence"],
  },
  {
    id: "entrepreneur",
    name: "Entrepreneur",
    blurb: "Finding a real problem worth solving, then proving it with customers and numbers.",
    accent: "#d0824f",
    focus: ["Problem discovery and customer interviews", "Business models and unit economics", "Go-to-market and iteration", "Risk and capital planning"],
    terminology: ["unit economics", "retention", "runway", "hypotheses", "wedge"],
    assignments: ["Interview one potential user about a problem they actually have", "Rewrite a business idea as a falsifiable hypothesis"],
    objectives: ["Validate before building", "Understand your numbers"],
  },
  {
    id: "researcher",
    name: "Researcher",
    blurb: "Formulating questions that can be answered, and knowing the limits of your evidence.",
    accent: "#7a6bb0",
    focus: ["Question formulation", "Literature and evidence discipline", "Experimental design", "Calibration and uncertainty"],
    terminology: ["confound", "operationalise", "null hypothesis", "effect size", "replication"],
    assignments: ["Turn a broad interest into a question with a measurable outcome", "List what would falsify your current hypothesis"],
    objectives: ["Separate evidence from belief", "State uncertainty honestly"],
  },
  {
    id: "designer",
    name: "Designer",
    blurb: "Form, hierarchy, systems thinking and designing for real human behaviour.",
    accent: "#c2697f",
    focus: ["Visual hierarchy and typography", "Interaction and interface patterns", "Systems and design consistency", "Critique and iteration"],
    terminology: ["affordance", "visual weight", "rhythm", "content model", "heuristic"],
    assignments: ["Redesign one screen with a single dominant hierarchy", "Critique an interface using three explicit principles"],
    objectives: ["Make intent visible", "Design for behaviour, not preference"],
  },
  {
    id: "teacher",
    name: "Teacher",
    blurb: "Instruction design, assessment, and the craft of making understanding stick.",
    accent: "#5f9c7d",
    focus: ["Learning objectives and sequencing", "Retrieval and feedback practice", "Differentiation", "Assessment design"],
    terminology: ["objective", "scaffold", "feedback loop", "formative", "misconception"],
    assignments: ["Write one question that reveals a misconception", "Design a 10-minute lesson with a retrieval check"],
    objectives: ["Make learning visible", "Design for understanding, not coverage"],
  },
  {
    id: "scientist",
    name: "Scientist",
    blurb: "Models, mechanisms, measurement and honest uncertainty.",
    accent: "#3f8f9c",
    focus: ["Mathematical modelling", "Experimental design", "Quantitative reasoning", "Mechanism over correlation"],
    terminology: ["scaling", "perturbation", "dimensional analysis", "noise floor", "robustness"],
    assignments: ["Derive a scaling relationship from first principles", "Identify what your model cannot predict"],
    objectives: ["Build models, not just results", "Know where the evidence stops"],
  },
  {
    id: "business-analyst",
    name: "Business analyst",
    blurb: "Turning messy organisational problems into decisions, options and measurable outcomes.",
    accent: "#8a7d55",
    focus: ["Problem framing and constraints", "Data literacy", "Options and trade-offs", "Stakeholder communication"],
    terminology: ["constraint", "trade-off", "baseline", "assumption", "decision criterion"],
    assignments: ["Turn a vague complaint into a decision with options", "Name the metric that would show success"],
    objectives: ["Frame before solving", "Make trade-offs explicit"],
  },
  {
    id: "product-manager",
    name: "Product manager",
    blurb: "Outcome focus: problems, users, sequencing, and shipping something that changes behaviour.",
    accent: "#b3603f",
    focus: ["User and problem discovery", "Prioritisation frameworks", "Product analytics", "Cross-functional delivery"],
    terminology: ["outcome", "hypothesis", "MVP", "funnel", "retention"],
    assignments: ["Write a one-sentence problem statement with evidence", "Cut a feature and justify it with a metric"],
    objectives: ["Ship outcomes, not features", "Let evidence reprioritise"],
  },
  {
    id: "independent-creator",
    name: "Independent creator",
    blurb: "Craft, consistency, audience and turning your work into a sustainable practice.",
    accent: "#a06ab5",
    focus: ["Deliberate practice and craft", "Project pipelines", "Audience and distribution", "Sustainable practice"],
    terminology: ["deliberate practice", "portfolio", "cadence", "style", "iteration"],
    assignments: ["Ship one finished piece instead of ten drafts", "Analyse one piece of work you admire structurally"],
    objectives: ["Finish things", "Build a repeatable practice"],
  },
];

export function getLens(id: string): Lens {
  return LENSES.find((lens) => lens.id === id) ?? LENSES[0];
}

export function lensContext(lens: Lens): string {
  if (lens.id === "general") return "";
  return [
    `The learner's profession lens is "${lens.name}".`,
    `Focus areas: ${lens.focus.join(", ")}.`,
    `Useful terminology for this lens: ${lens.terminology.join(", ")}.`,
    `Typical assignments for this lens: ${lens.assignments.join(" | ")}.`,
  ].join("\n");
}
