import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { absorbSessions, brainstormSessions, forgeProjects, generatedSimulations, vaultItems } from "@/db/schema";
import { parseUserRelationships, validateSpec } from "@/lib/gen-sim";
import { getMode } from "@/lib/modes";
import type { ChatMessage, EquationCandidate, ImportedSource, MemoryItem, MemoryKind, MemoryRef } from "@/lib/types";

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
