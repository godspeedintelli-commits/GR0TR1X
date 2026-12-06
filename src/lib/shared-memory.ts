import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  absorbSessions,
  agentRuns,
  brainstormSessions,
  debates,
  events,
  evidence,
  forgeProjects,
  generatedSimulations,
  goals,
  knowledgeEdges,
  knowledgeNodes,
  misconceptions,
  notebooks,
  notebookSources,
  reviewItems,
  storySessions,
  thinkingCanvases,
  vaultItems,
} from "@/db/schema";
import { parseUserRelationships, validateSpec } from "@/lib/gen-sim";
import { getMode } from "@/lib/modes";
import { hasCustomWorkspaceInstructions } from "@/lib/workspace-instructions";
import type {
  ChatMessage,
  EquationCandidate,
  ImportedSource,
  MemoryItem,
  MemoryKind,
  MemoryRef,
  SharedBrainCanvasBranch,
  SharedBrainSourceNode,
  SharedBrainStoryBranch,
  SharedBrainTree,
  SharedBrainWorkspaceBranch,
  SourceExtractionStatus,
  SourceKind,
} from "@/lib/types";

/**
 * The shared brain. Absorb, Brainstorm, Forge and Simulation Studio all read and
 * write the same user-scoped records, and any of them can pull another's session
 * in as context. Imports are always the user's own rows, chosen explicitly, frozen
 * as a size-capped digest, and described to the model as the user's earlier work —
 * never as verified fact.
 */

export const MAX_IMPORTS = 5;
const MAX_DIGEST = 3600;
const MAX_BLOCK = 11000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class MemoryError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "MemoryError";
    this.status = status;
  }
}

export const MEMORY_KINDS: MemoryKind[] = ["absorb", "brainstorm", "forge", "simulation", "vault"];

const clip = (value: string, max: number) => {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

function section(label: string, items: string[] | undefined, max = 6, width = 220): string[] {
  const list = (items ?? []).filter((item) => typeof item === "string" && item.trim()).slice(-max);
  return list.length ? [`${label}:`, ...list.map((item) => `  - ${clip(item, width)}`)] : [];
}

function recent(messages: ChatMessage[] | undefined, count: number, width: number): string[] {
  const list = (messages ?? []).slice(-count);
  if (!list.length) return [];
  return ["Recent exchange:", ...list.map((entry) => `  ${entry.role === "user" ? "Learner" : "Assistant"}: ${clip(entry.text, width)}`)];
}

/* ------------------------------ equations --------------------------------- */

const EQUATION_LINE =
  /^(?:d\s*[A-Za-z_]\w*\s*\/\s*d\s*[A-Za-z_]\w*|[A-Za-z_]\w*\s*'|[A-Za-z_]\w*(?:\s*\(\s*[A-Za-z_]\w*\s*\))?)\s*=\s*[^=<>].{1,150}$/;

/** Derivative / function-form equations written anywhere inside a sentence (decimals allowed). */
const EMBEDDED_EQUATION =
  /(?:d\s*[A-Za-z_]\w*\s*\/\s*d\s*[A-Za-z_]\w*|\b[A-Za-z_]\w*\s*'|\b[A-Za-z_]\w*\s*\(\s*[A-Za-z_]\w*\s*\))\s*=\s*(?:[^.;\n]|\.(?=\d))+/g;

const CONNECTIVE = /\s+(?:where|for|with|when|while|since|because|and|if|so|then|which|using)\b/i;

/** Finds equations the user (or a lesson) actually wrote; never invents any. */
export function extractEquations(blobs: string[], limit = 12): EquationCandidate[] {
  const seen = new Set<string>();
  const found: EquationCandidate[] = [];
  for (const blob of blobs) {
    for (const rawSegment of blob.split(/[\n;]+/)) {
      const cleaned = rawSegment
        .replace(/[`$]/g, "")
        .replace(/[·×]/g, "*")
        .replace(/[−–]/g, "-")
        .trim()
        .replace(/^[-•*>\s]*(?:\d+[.)]\s*)?/, "");
      const candidates = [...cleaned.matchAll(EMBEDDED_EQUATION)].map((match) => match[0]);
      if (!candidates.length && EQUATION_LINE.test(cleaned)) candidates.push(cleaned);
      for (const candidate of candidates) {
        const segment = candidate.split(CONNECTIVE)[0].replace(/[\s.,:]+$/, "").trim();
        if (segment.length < 4 || segment.length > 170) continue;
        const rhs = segment.slice(segment.indexOf("=") + 1);
        if (!/[+\-*/^()]|\d/.test(rhs)) continue;
        const key = segment.toLowerCase().replace(/\s+/g, "");
        if (seen.has(key)) continue;
        seen.add(key);
        let ready = false;
        try {
          const spec = parseUserRelationships(segment);
          ready = Boolean(spec) && validateSpec(spec!).ok;
        } catch {
          ready = false;
        }
        found.push({ text: segment, ready });
        if (found.length >= limit) return found;
      }
    }
  }
  return found;
}

/* ------------------------------- listing ---------------------------------- */

export async function listMemoryItems(
  userId: string,
  options: { q?: string; kinds?: MemoryKind[]; limit?: number } = {},
): Promise<MemoryItem[]> {
  const kinds = options.kinds?.length ? options.kinds : MEMORY_KINDS;
  const per = 40;
  const items: MemoryItem[] = [];

  if (kinds.includes("absorb")) {
    const rows = await db.select().from(absorbSessions).where(eq(absorbSessions.userId, userId)).orderBy(desc(absorbSessions.updatedAt)).limit(per);
    for (const row of rows) {
      const lastBot = [...row.messages].reverse().find((entry) => entry.role !== "user");
      items.push({
        kind: "absorb",
        id: row.id,
        title: row.topic,
        subtitle: row.mode === "intuitive" ? "Lesson · Learn Intuitively" : "Lesson · Guided Learning",
        snippet: clip(row.goal || lastBot?.text || "", 140),
        updatedAt: row.updatedAt.toISOString(),
      });
    }
  }
  if (kinds.includes("brainstorm")) {
    const rows = await db.select().from(brainstormSessions).where(eq(brainstormSessions.userId, userId)).orderBy(desc(brainstormSessions.updatedAt)).limit(per);
    for (const row of rows) {
      items.push({
        kind: "brainstorm",
        id: row.id,
        title: row.title,
        subtitle: `Thinking · ${getMode("brainstorm", row.mode).label}`,
        snippet: clip(row.problem, 140),
        updatedAt: row.updatedAt.toISOString(),
      });
    }
  }
  if (kinds.includes("forge")) {
    const rows = await db.select().from(forgeProjects).where(eq(forgeProjects.userId, userId)).orderBy(desc(forgeProjects.updatedAt)).limit(per);
    for (const row of rows) {
      items.push({
        kind: "forge",
        id: row.id,
        title: row.name,
        subtitle: `Project · ${row.stack} · ${row.files.length} file${row.files.length === 1 ? "" : "s"}`,
        snippet: clip(row.goal, 140),
        updatedAt: row.updatedAt.toISOString(),
      });
    }
  }
  if (kinds.includes("simulation")) {
    const rows = await db.select().from(generatedSimulations).where(eq(generatedSimulations.userId, userId)).orderBy(desc(generatedSimulations.updatedAt)).limit(per);
    for (const row of rows) {
      items.push({
        kind: "simulation",
        id: row.id,
        title: row.title,
        subtitle: `Simulation · ${row.spec.kind === "ode" ? "ODE" : "function"} · v${row.version}`,
        snippet: clip(row.request, 140),
        updatedAt: row.updatedAt.toISOString(),
      });
    }
  }
  if (kinds.includes("vault")) {
    const rows = await db.select().from(vaultItems).where(eq(vaultItems.userId, userId)).orderBy(desc(vaultItems.updatedAt)).limit(per);
    for (const row of rows) {
      items.push({
        kind: "vault",
        id: row.id,
        title: row.title,
        subtitle: `Vault · ${row.kind}`,
        snippet: clip(row.body, 140),
        updatedAt: row.updatedAt.toISOString(),
      });
    }
  }

  const needle = (options.q ?? "").trim().toLowerCase();
  const filtered = needle ? items.filter((item) => `${item.title} ${item.subtitle} ${item.snippet}`.toLowerCase().includes(needle)) : items;
  return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, options.limit ?? 80);
}

/* ------------------------------- digests ---------------------------------- */

type Built = { title: string; subtitle: string; lines: string[]; equationBlobs: string[] };

async function buildAbsorb(userId: string, id: string): Promise<Built | null> {
  const [row] = await db.select().from(absorbSessions).where(and(eq(absorbSessions.id, id), eq(absorbSessions.userId, userId))).limit(1);
  if (!row) return null;
  const d = row.discovery;
  const lines = [
    `LESSON — ${row.topic}`,
    `Mode: ${row.mode === "intuitive" ? "Learn Intuitively (discovery-led)" : "Guided Learning"}`,
    ...(row.goal ? [`Goal: ${clip(row.goal, 240)}`] : []),
    ...section("Concepts covered", row.concepts, 10, 80),
  ];
  const blobs: string[] = [];
  if (d) {
    lines.push(
      ...section("Observations", d.observations),
      ...section("Learner's predictions", d.predictions),
      ...section("Learner's assumptions", d.assumptions),
      ...section("Learner's discoveries", d.discoveries),
      ...section("Misconceptions corrected", d.misconceptions),
      ...section("Coverage", d.objectives.map((o) => `${o.title} (${o.status})`), 9, 120),
      ...section("Experiments run", d.experiments.map((e) => `${e.modelName}${e.prediction ? ` — predicted: ${e.prediction}` : ""}`), 5, 160),
    );
    if (d.formalization) {
      lines.push(
        `Established account: ${clip(d.formalization.explanation, 700)}`,
        ...section("Terminology", d.formalization.terminology, 10, 60),
        ...section("Equations in the lesson", d.formalization.equations, 8, 160),
      );
      blobs.push(d.formalization.equations.join("\n"));
    }
    if (d.assessment?.done && d.assessment.score !== null) lines.push(`Mastery check score: ${Math.round(d.assessment.score * 100)}%`);
  }
  lines.push(...recent(row.messages, 8, 320));
  blobs.push(...row.messages.map((entry) => entry.text));
  return { title: row.topic, subtitle: row.mode === "intuitive" ? "Lesson · Learn Intuitively" : "Lesson · Guided Learning", lines, equationBlobs: blobs };
}

async function buildBrainstorm(userId: string, id: string): Promise<Built | null> {
  const [row] = await db.select().from(brainstormSessions).where(and(eq(brainstormSessions.id, id), eq(brainstormSessions.userId, userId))).limit(1);
  if (!row) return null;
  const label = getMode("brainstorm", row.mode).label;
  const lines = [
    `THINKING SESSION — ${row.title}`,
    `Mode: ${label}`,
    `Problem: ${clip(row.problem, 400)}`,
    ...section("Known", row.notes.known),
    ...section("Assumptions", row.notes.assumptions),
    ...section("Discoveries", row.notes.discoveries),
    ...section("Corrections", row.notes.corrections),
    ...section("Open questions", row.notes.questions),
    ...section("Findings", row.findings.map((f) => `[${f.kind}] ${f.text}`), 6, 200),
    ...(row.review ? [`Review: ${clip(row.review, 600)}`] : []),
    ...recent(row.messages, 8, 320),
  ];
  return {
    title: row.title,
    subtitle: `Thinking · ${label}`,
    lines,
    equationBlobs: [row.problem, ...Object.values(row.notes).flat(), ...row.messages.map((entry) => entry.text)],
  };
}

async function buildForge(userId: string, id: string): Promise<Built | null> {
  const [row] = await db.select().from(forgeProjects).where(and(eq(forgeProjects.id, id), eq(forgeProjects.userId, userId))).limit(1);
  if (!row) return null;
  const lines = [
    `PROJECT — ${row.name}`,
    `Stack: ${row.stack} · mode: ${row.mode}`,
    `Goal: ${clip(row.goal, 400)}`,
    `Files (${row.files.length}): ${row.files.slice(0, 12).map((f) => f.path).join(", ") || "none yet"}`,
    ...row.files.slice(0, 4).flatMap((f) => [`--- ${f.path}`, clip(f.content, 500)]),
    ...recent(row.messages, 6, 280),
  ];
  return { title: row.name, subtitle: `Project · ${row.stack}`, lines, equationBlobs: [row.goal, ...row.messages.map((entry) => entry.text)] };
}

async function buildSimulation(userId: string, id: string): Promise<Built | null> {
  const [row] = await db.select().from(generatedSimulations).where(and(eq(generatedSimulations.id, id), eq(generatedSimulations.userId, userId))).limit(1);
  if (!row) return null;
  const spec = row.spec;
  const equationLines = spec.series.map((s) => (spec.kind === "ode" ? `${s.key ?? s.label}' = ${s.expression}` : `${s.label}(${spec.axis.label}) = ${s.expression}`));
  const lines = [
    `SIMULATION — ${row.title} (v${row.version})`,
    `Original request: ${clip(row.request, 300)}`,
    `Domain: ${spec.domain} · ${spec.kind === "ode" ? "ODE (RK4)" : "function"} over ${spec.axis.label} ∈ [${spec.axis.min}, ${spec.axis.max}]`,
    "Equations:",
    ...equationLines.map((line) => `  ${line}`),
    ...section("Parameters", spec.parameters.map((p) => `${p.key} ∈ [${p.min}, ${p.max}], default ${p.default}${p.unit ? ` ${p.unit}` : ""}`), 10, 100),
    ...section("Initial state", spec.state.map((s) => `${s.key}(0) = ${s.default}`), 8, 60),
    ...section("Assumptions", spec.assumptions, 6, 200),
    ...section("Limitations", spec.limitations, 6, 200),
    ...(row.verification ? [`Verification: ${clip(row.verification.accuracyStatement, 260)}`] : []),
    ...section("Saved experiment snapshots", row.experiments.map((e) => e.label), 6, 60),
  ];
  return { title: row.title, subtitle: `Simulation · ${spec.kind === "ode" ? "ODE" : "function"} · v${row.version}`, lines, equationBlobs: [equationLines.join("\n")] };
}

async function buildVault(userId: string, id: string): Promise<Built | null> {
  const [row] = await db.select().from(vaultItems).where(and(eq(vaultItems.id, id), eq(vaultItems.userId, userId))).limit(1);
  if (!row) return null;
  return {
    title: row.title,
    subtitle: `Vault · ${row.kind}`,
    lines: [`SAVED ${row.kind.toUpperCase()} — ${row.title}`, clip(row.body, 1800), ...(row.tags.length ? [`Tags: ${row.tags.join(", ")}`] : [])],
    equationBlobs: [row.body],
  };
}

const BUILDERS: Record<MemoryKind, (userId: string, id: string) => Promise<Built | null>> = {
  absorb: buildAbsorb,
  brainstorm: buildBrainstorm,
  forge: buildForge,
  simulation: buildSimulation,
  vault: buildVault,
};

export function parseRefs(raw: unknown): MemoryRef[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new MemoryError(400, "Imports must be a list of sessions.");
  const refs: MemoryRef[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const kind = (entry as { kind?: unknown })?.kind;
    const id = (entry as { id?: unknown })?.id;
    if (typeof kind !== "string" || !MEMORY_KINDS.includes(kind as MemoryKind) || typeof id !== "string" || !UUID.test(id)) {
      throw new MemoryError(400, "One of the selected imports is not a valid session.");
    }
    const key = `${kind}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    refs.push({ kind: kind as MemoryKind, id });
  }
  if (refs.length > MAX_IMPORTS) throw new MemoryError(400, `Import at most ${MAX_IMPORTS} sessions at a time so the agents can read them properly.`);
  return refs;
}

/** Loads the user's own sessions and freezes them as digests. Ownership is enforced per query. */
export async function loadImportedSources(userId: string, refs: MemoryRef[]): Promise<ImportedSource[]> {
  const out: ImportedSource[] = [];
  for (const ref of refs) {
    const built = await BUILDERS[ref.kind](userId, ref.id);
    if (!built) throw new MemoryError(404, "One of the selected sessions could not be found in your workspace.");
    out.push({
      kind: ref.kind,
      id: ref.id,
      title: built.title,
      subtitle: built.subtitle,
      digest: built.lines.join("\n").slice(0, MAX_DIGEST),
      equations: extractEquations(built.equationBlobs),
      importedAt: new Date().toISOString(),
    });
  }
  return out;
}

/** Formats frozen digests for a prompt. Each digest keeps its line structure. */
export function memoryBlock(imports: ImportedSource[] | undefined | null): string {
  if (!imports?.length) return "";
  const parts = imports.map(
    (source, index) => `[${index + 1}] ${source.subtitle.toUpperCase()} — "${source.title}"\n${source.digest}`,
  );
  const body = [
    "SHARED MEMORY — the user chose to share these items from their own earlier gr0tr1x work.",
    "Treat them as context and as the user's own claims. They may contain unverified reasoning; do not present anything from them as established fact unless it was produced by a verified computation. Prefer the user's stated equations, assumptions and goals over guesses.",
    ...parts,
  ].join("\n\n");
  return body.slice(0, MAX_BLOCK);
}

/** Merges new imports into an existing list, newest wins, capped. */
export function mergeImports(existing: ImportedSource[] | undefined, incoming: ImportedSource[]): ImportedSource[] {
  const map = new Map<string, ImportedSource>();
  for (const entry of existing ?? []) map.set(`${entry.kind}:${entry.id}`, entry);
  for (const entry of incoming) map.set(`${entry.kind}:${entry.id}`, entry);
  return [...map.values()].slice(-MAX_IMPORTS);
}

function toIso(value: Date | string | null | undefined): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value.trim()) {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? new Date().toISOString() : new Date(parsed).toISOString();
  }
  return new Date().toISOString();
}

/**
 * Returns the complete user-scoped Shared Brain tree across all source branches:
 * Workspaces & uploaded/captured sources, 5 Shared Brain memory branches,
 * Thinking Canvases, Story worlds, Agent Debates, and the Knowledge Graph.
 */
export async function getSharedBrainTree(userId: string): Promise<SharedBrainTree> {
  const [
    nbRows,
    srcRows,
    canvasRows,
    storyRows,
    debateRows,
    nodeRows,
    edgeRows,
    misconceptionRows,
    goalRows,
    reviewRows,
    eventRows,
    evidenceRows,
    agentRunRows,
    memory,
  ] = await Promise.all([
    db.select().from(notebooks).where(eq(notebooks.userId, userId)).orderBy(desc(notebooks.updatedAt)).limit(60),
    db.select().from(notebookSources).where(eq(notebookSources.userId, userId)).orderBy(desc(notebookSources.updatedAt)).limit(400),
    db.select().from(thinkingCanvases).where(eq(thinkingCanvases.userId, userId)).orderBy(desc(thinkingCanvases.updatedAt)).limit(80),
    db.select().from(storySessions).where(eq(storySessions.userId, userId)).orderBy(desc(storySessions.updatedAt)).limit(80),
    db.select().from(debates).where(eq(debates.userId, userId)).orderBy(desc(debates.updatedAt)).limit(60),
    db.select().from(knowledgeNodes).where(eq(knowledgeNodes.userId, userId)).orderBy(desc(knowledgeNodes.updatedAt)).limit(120),
    db.select().from(knowledgeEdges).where(eq(knowledgeEdges.userId, userId)),
    db.select().from(misconceptions).where(eq(misconceptions.userId, userId)),
    db.select().from(goals).where(eq(goals.userId, userId)).orderBy(desc(goals.updatedAt)).limit(40),
    db.select().from(reviewItems).where(eq(reviewItems.userId, userId)),
    db.select().from(events).where(eq(events.userId, userId)).orderBy(desc(events.createdAt)).limit(250),
    db.select().from(evidence).where(eq(evidence.userId, userId)).orderBy(desc(evidence.createdAt)).limit(250),
    db.select().from(agentRuns).where(eq(agentRuns.userId, userId)).orderBy(desc(agentRuns.createdAt)).limit(150),
    listMemoryItems(userId, { limit: 150 }),
  ]);

  const sourcesByNb = new Map<string, SharedBrainSourceNode[]>();
  let readySources = 0;
  let selectedSources = 0;
  for (const s of srcRows) {
    if (s.extractionStatus === "ready") readySources += 1;
    if (s.selected && s.extractionStatus === "ready") selectedSources += 1;
    const list = sourcesByNb.get(s.notebookId) ?? [];
    list.push({
      id: s.id,
      notebookId: s.notebookId,
      kind: (s.kind || "text") as SourceKind,
      displayName: s.displayName,
      sourceRef: s.sourceRef,
      folder: s.folder || "",
      labels: Array.isArray(s.labels) ? s.labels : [],
      selected: Boolean(s.selected),
      extractionStatus: (s.extractionStatus || "ready") as SourceExtractionStatus,
      chunkCount: Array.isArray(s.chunks) ? s.chunks.length : 0,
      charCount: typeof s.content === "string" ? s.content.length : 0,
      version: s.version ?? 1,
      importedRef: s.importedRef ?? null,
      updatedAt: toIso(s.updatedAt),
    });
    sourcesByNb.set(s.notebookId, list);
  }

  const canvasesByNb = new Map<string, SharedBrainCanvasBranch[]>();
  const orphanCanvases: SharedBrainCanvasBranch[] = [];
  const nbIds = new Set(nbRows.map((nb) => nb.id));

  for (const c of canvasRows) {
    const branch: SharedBrainCanvasBranch = {
      id: c.id,
      notebookId: c.notebookId ?? null,
      title: c.title || "Thinking Canvas",
      nodeCount: Array.isArray(c.nodes) ? c.nodes.length : 0,
      edgeCount: Array.isArray(c.edges) ? c.edges.length : 0,
      clusterCount: Array.isArray(c.clusters) ? c.clusters.length : 0,
      updatedAt: toIso(c.updatedAt),
    };
    if (c.notebookId && nbIds.has(c.notebookId)) {
      const list = canvasesByNb.get(c.notebookId) ?? [];
      list.push(branch);
      canvasesByNb.set(c.notebookId, list);
    } else {
      orphanCanvases.push(branch);
    }
  }

  const storiesByNb = new Map<string, SharedBrainStoryBranch[]>();
  const orphanStories: SharedBrainStoryBranch[] = [];
  for (const st of storyRows) {
    const branch: SharedBrainStoryBranch = {
      id: st.id,
      notebookId: st.notebookId ?? null,
      module: st.module || "brainstorm",
      title: st.title,
      genre: st.genre || "mystery",
      status: st.status || "active",
      chaptersCount: Array.isArray(st.chapters) ? st.chapters.length : 0,
      updatedAt: toIso(st.updatedAt),
    };
    if (st.notebookId && nbIds.has(st.notebookId)) {
      const list = storiesByNb.get(st.notebookId) ?? [];
      list.push(branch);
      storiesByNb.set(st.notebookId, list);
    } else {
      orphanStories.push(branch);
    }
  }

  const workspaces: SharedBrainWorkspaceBranch[] = nbRows.map((nb) => {
    const nbSources = sourcesByNb.get(nb.id) ?? [];
    const activeModule = nb.activeModule === "brainstorm" || nb.activeModule === "forge" ? nb.activeModule : "absorb";
    return {
      id: nb.id,
      title: nb.title,
      description: nb.description || "",
      activeModule,
      archived: Boolean(nb.archived),
      hasCustomInstructions: hasCustomWorkspaceInstructions(nb.instructions),
      sourceCount: nbSources.length,
      selectedSourceCount: nbSources.filter((s) => s.selected && s.extractionStatus === "ready").length,
      readySourceCount: nbSources.filter((s) => s.extractionStatus === "ready").length,
      sources: nbSources,
      canvases: canvasesByNb.get(nb.id) ?? [],
      stories: storiesByNb.get(nb.id) ?? [],
      updatedAt: toIso(nb.updatedAt),
    };
  });

  const countByKind = (kind: MemoryKind) => memory.filter((item) => item.kind === kind).length;
  const now = Date.now();
  const dueReviews = reviewRows.filter((item) => new Date(item.dueAt).getTime() <= now).length;
  const openMisconceptions = misconceptionRows.filter((item) => !item.corrected).length;
  const activeGoals = goalRows.filter((g) => g.status === "active").length;

  // Real analytics aggregations
  const masteryDistribution = {
    strong: nodeRows.filter((n) => n.status === "strong").length,
    known: nodeRows.filter((n) => n.status === "known").length,
    learning: nodeRows.filter((n) => n.status === "learning").length,
    weak: nodeRows.filter((n) => n.status === "weak").length,
  };

  const nodeCount = nodeRows.length;
  const avgOf = (pick: (n: (typeof nodeRows)[number]) => number) =>
    nodeCount ? Number((nodeRows.reduce((acc, n) => acc + Number(pick(n) ?? 0), 0) / nodeCount).toFixed(3)) : 0;

  const capabilityDimensions = {
    recognition: avgOf((n) => n.recognition),
    explanation: avgOf((n) => n.explanation),
    application: avgOf((n) => n.application),
    transfer: avgOf((n) => n.transfer),
  };
  const avgStrength = avgOf((n) => n.strength);

  const domainMap = new Map<string, { count: number; totalStrength: number; needsReview: number }>();
  for (const n of nodeRows) {
    const dom = (n.domain || "general").trim() || "general";
    const cur = domainMap.get(dom) ?? { count: 0, totalStrength: 0, needsReview: 0 };
    cur.count += 1;
    cur.totalStrength += Number(n.strength ?? 0);
    if (n.needsReview) cur.needsReview += 1;
    domainMap.set(dom, cur);
  }
  const domainBreakdown = [...domainMap.entries()]
    .map(([domain, val]) => ({
      domain,
      count: val.count,
      avgStrength: Number((val.totalStrength / val.count).toFixed(3)),
      needsReview: val.needsReview,
    }))
    .sort((a, b) => b.count - a.count || b.avgStrength - a.avgStrength)
    .slice(0, 8);

  const kindMap = new Map<string, { count: number; totalChunks: number; totalChars: number }>();
  for (const s of srcRows) {
    const kind = (s.kind || "text").trim() || "text";
    const cur = kindMap.get(kind) ?? { count: 0, totalChunks: 0, totalChars: 0 };
    cur.count += 1;
    cur.totalChunks += Array.isArray(s.chunks) ? s.chunks.length : 0;
    cur.totalChars += typeof s.content === "string" ? s.content.length : 0;
    kindMap.set(kind, cur);
  }
  const sourceKindBreakdown = [...kindMap.entries()]
    .map(([kind, val]) => ({ kind, ...val }))
    .sort((a, b) => b.count - a.count);

  const dayKey = (d: Date) => d.toISOString().slice(0, 10);
  const activitySeries: { date: string; label: string; events: number; evidence: number }[] = [];
  const dayBuckets = new Map<string, { events: number; evidence: number }>();
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(now - offset * 86_400_000);
    const key = dayKey(d);
    const label = d.toLocaleDateString("en-US", { weekday: "short" });
    dayBuckets.set(key, { events: 0, evidence: 0 });
    activitySeries.push({ date: key, label, events: 0, evidence: 0 });
  }
  for (const ev of eventRows) {
    const k = dayKey(new Date(toIso(ev.createdAt)));
    const bucket = dayBuckets.get(k);
    if (bucket) bucket.events += 1;
  }
  for (const ev of evidenceRows) {
    const k = dayKey(new Date(toIso(ev.createdAt)));
    const bucket = dayBuckets.get(k);
    if (bucket) bucket.evidence += 1;
  }
  for (const entry of activitySeries) {
    const bucket = dayBuckets.get(entry.date);
    if (bucket) {
      entry.events = bucket.events;
      entry.evidence = bucket.evidence;
    }
  }

  const avgEase = reviewRows.length
    ? Number((reviewRows.reduce((acc, r) => acc + Number(r.ease ?? 2.5), 0) / reviewRows.length).toFixed(2))
    : 0;
  const verifiedEvidence = evidenceRows.filter((e) => e.verified);
  const correctEvidence = verifiedEvidence.filter((e) => e.correct);
  const accuracyRate = verifiedEvidence.length
    ? Number((correctEvidence.length / verifiedEvidence.length).toFixed(3))
    : 0;

  const agentMap = new Map<string, { runs: number; totalMs: number }>();
  for (const run of agentRunRows) {
    const key = run.agent || "orchestrator";
    const cur = agentMap.get(key) ?? { runs: 0, totalMs: 0 };
    cur.runs += 1;
    cur.totalMs += Number(run.durationMs ?? 0);
    agentMap.set(key, cur);
  }
  const agentActivity = [...agentMap.entries()]
    .map(([agent, val]) => ({
      agent,
      runs: val.runs,
      avgDurationMs: Math.round(val.totalMs / val.runs),
    }))
    .sort((a, b) => b.runs - a.runs)
    .slice(0, 6);

  return {
    summary: {
      workspaces: workspaces.filter((w) => !w.archived).length,
      archivedWorkspaces: workspaces.filter((w) => w.archived).length,
      workspaceSources: srcRows.length,
      readySources,
      selectedSources,
      absorb: countByKind("absorb"),
      brainstorm: countByKind("brainstorm"),
      forge: countByKind("forge"),
      simulation: countByKind("simulation"),
      vault: countByKind("vault"),
      canvases: canvasRows.length,
      stories: storyRows.length,
      debates: debateRows.length,
      concepts: nodeRows.length,
      edges: edgeRows.length,
      dueReviews,
      activeGoals,
      openMisconceptions,
    },
    workspaces,
    orphanCanvases,
    orphanStories,
    memory,
    debates: debateRows.map((d) => ({
      id: d.id,
      topic: d.topic,
      module: d.module,
      status: d.status,
      execution: d.execution,
      roundsCount: Array.isArray(d.rounds) ? d.rounds.length : 0,
      participantsCount: Array.isArray(d.participants) ? d.participants.length : 0,
      updatedAt: toIso(d.updatedAt),
    })),
    knowledge: {
      nodes: nodeRows.map((n) => ({
        id: n.id,
        name: n.name,
        domain: n.domain || "general",
        status: n.status || "learning",
        strength: Number(n.strength ?? 0),
        recognition: Number(n.recognition ?? 0),
        explanation: Number(n.explanation ?? 0),
        application: Number(n.application ?? 0),
        transfer: Number(n.transfer ?? 0),
        needsReview: Boolean(n.needsReview),
        observations: Number(n.observations ?? 0),
        updatedAt: toIso(n.updatedAt),
      })),
      edges: edgeRows.map((e) => ({
        id: e.id,
        fromId: e.fromId,
        toId: e.toId,
        relation: e.relation || "related-to",
        strength: Number(e.strength ?? 1),
      })),
      edgesCount: edgeRows.length,
      openMisconceptions,
      goals: goalRows.map((g) => ({
        id: g.id,
        title: g.title,
        ambition: g.ambition || "",
        status: g.status || "active",
        updatedAt: toIso(g.updatedAt),
      })),
    },
    analytics: {
      masteryDistribution,
      capabilityDimensions,
      avgStrength,
      domainBreakdown,
      sourceKindBreakdown,
      activitySeries,
      reviewReadiness: {
        total: reviewRows.length,
        dueNow: dueReviews,
        upcoming: Math.max(0, reviewRows.length - dueReviews),
        avgEase,
      },
      evidenceSummary: {
        total: evidenceRows.length,
        verified: verifiedEvidence.length,
        correct: correctEvidence.length,
        accuracyRate,
      },
      agentActivity,
      totalAgentRuns: agentRunRows.length,
    },
    maxImports: MAX_IMPORTS,
  };
}
