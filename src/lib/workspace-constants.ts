import type { CanvasNodeCategory, StoryGenre } from "@/lib/types";

export const CANVAS_CATEGORIES: {
  id: CanvasNodeCategory;
  label: string;
  accent: string;
  short: string;
}[] = [
  { id: "main_idea", label: "Main idea", accent: "#2dd4bf", short: "Core" },
  { id: "question", label: "Question", accent: "#38bdf8", short: "Ask" },
  { id: "hypothesis", label: "Hypothesis", accent: "#a78bfa", short: "Hyp" },
  { id: "fact", label: "Fact", accent: "#34d399", short: "Fact" },
  { id: "evidence", label: "Evidence", accent: "#22d3ee", short: "Evid" },
  { id: "assumption", label: "Assumption", accent: "#f59e0b", short: "Assum" },
  { id: "argument", label: "Argument", accent: "#60a5fa", short: "Arg" },
  { id: "counterargument", label: "Counterargument", accent: "#f87171", short: "Ctr" },
  { id: "alternative", label: "Alternative", accent: "#c084fc", short: "Alt" },
  { id: "decision", label: "Decision", accent: "#10b981", short: "Dec" },
  { id: "conclusion", label: "Conclusion", accent: "#2dd4bf", short: "Conc" },
  { id: "open_problem", label: "Open problem", accent: "#fb923c", short: "Open" },
];

export const STORY_GENRES: { id: StoryGenre; label: string; blurb: string }[] = [
  { id: "mystery", label: "Mystery / Detective", blurb: "Interrogate witnesses, cross-check alibis, query case tables." },
  { id: "crime", label: "Crime Investigation", blurb: "Follow financial trails, forensics, and conflicting testimony." },
  { id: "thriller", label: "Thriller", blurb: "High-stakes time pressure, hidden motives, branching consequences." },
  { id: "horror", label: "Horror / Survival", blurb: "Scarce resources, unreliable logs, isolating threat analysis." },
  { id: "scifi", label: "Science Fiction", blurb: "Orbital anomalies, telemetry logs, causal systems puzzles." },
  { id: "fantasy", label: "Fantasy", blurb: "Rule-bound arcane mechanics, treaties, witnesses & artifacts." },
  { id: "adventure", label: "Adventure", blurb: "Field navigation, expedition records, resource choices." },
  { id: "historical", label: "Historical", blurb: "Primary dispatches, diplomatic intrigue, historical causation." },
  { id: "espionage", label: "Heist / Espionage", blurb: "Cover identities, access logs, counter-intelligence." },
  { id: "political", label: "Political / Strategic", blurb: "Coalition leverage, leaked memos, competing incentives." },
  { id: "exploration", label: "Exploration / Discovery", blurb: "Observe anomalies, run tests, derive hidden laws." },
  { id: "educational", label: "Educational / Scientific", blurb: "Solve a scientific mystery through evidence and mechanism." },
  { id: "custom", label: "Custom Premise", blurb: "Your own setting, rules, and investigative objective." },
];
