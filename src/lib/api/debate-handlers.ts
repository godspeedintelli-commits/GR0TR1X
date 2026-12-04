import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { agentRuns, debates, events, notebooks } from "@/db/schema";
import { AgentAccessError, canUsePersonalAgents, listRegisteredAgents, providerConfigured, resolveRegisteredAgent, type AgentUser } from "@/lib/agent-runtime";
import { freshRounds, generateDebateTurn, nextTurn, roundTurnCount, turnCursor } from "@/lib/debate-engine";
import { DEBATE_STAGES, type DebateParticipant, type DebateRecord } from "@/lib/debate-types";
import { isPremiumTestMode } from "@/lib/premium";
import { loadImportedSources, MemoryError, parseRefs } from "@/lib/shared-memory";
import { compileWorkspaceDirective } from "@/lib/workspace-instructions";

export class DebateError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = "DebateError"; }
}

type Row = typeof debates.$inferSelect;
type Input = { user: AgentUser; action: string; id: string; body: Record<string, unknown>; query: URLSearchParams; method?: string };
const asRecord = (row: Row): DebateRecord => JSON.parse(JSON.stringify(row)) as DebateRecord;
const uuid = z.string().uuid();
const moduleSchema = z.enum(["absorb", "brainstorm", "forge"]);
function inputBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new DebateError(400, parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "));
  return parsed.data;
}
async function own(userId: string, id: string) {
  if (!uuid.safeParse(id).success) throw new DebateError(400, "Choose a valid debate ID.");
  const [row] = await db.select().from(debates).where(and(eq(debates.id, id), eq(debates.userId, userId))).limit(1);
  if (!row) throw new DebateError(404, "Debate not found in your workspace.");
  return row;
}
async function authorizeParticipants(user: AgentUser, row: Row) {
  // Repeat access checks at execution time: ownership, deletion, disabled agents
  // and a downgraded subscription cannot be bypassed using a saved snapshot.
  for (const agent of [...row.participants, row.judge]) {
    const current = await resolveRegisteredAgent(user, agent.id);
    if (agent.tools.some((tool) => !current.tools.includes(tool))) {
      throw new DebateError(403, `${agent.name}'s tool permissions changed in Agent Studio. Restore its permissions or start a new debate with the updated configuration. Saved contributions remain available.`);
    }
  }
  if (row.judge.id !== "judge" || row.participants.some((agent) => agent.id === row.judge.id)) throw new DebateError(422, "The Judge must be independent from every participant.");
}

async function createDebate({ user, body }: Input) {
  const parsed = inputBody(z.object({
    module: moduleSchema, topic: z.string().trim().min(8).max(1000), context: z.string().trim().max(6000).default(""),
    execution: z.enum(["live", "preview"]).default("live"),
    participants: z.array(z.object({ agentId: z.string().min(1).max(100), role: z.string().trim().min(3).max(100), perspective: z.string().trim().min(8).max(700) })).min(2).max(4),
    importRefs: z.unknown().optional(),
    notebookId: z.string().max(80).optional(),
  }), body);
  const unique = new Set(parsed.participants.map((entry) => entry.agentId));
  if (unique.size !== parsed.participants.length) throw new DebateError(400, "Each debate seat must use a different registered agent.");
  if (unique.has("judge")) throw new DebateError(400, "The independent Judge cannot occupy a participant seat.");
  const participants: DebateParticipant[] = [];
  for (const selected of parsed.participants) {
    const agent = await resolveRegisteredAgent(user, selected.agentId);
    participants.push({ ...agent, role: selected.role, perspective: selected.perspective });
  }
  const judge = await resolveRegisteredAgent(user, "judge");
  const imports = await loadImportedSources(user.id, parseRefs(parsed.importRefs));

  let workspaceDirective = "";
  if (parsed.notebookId?.trim()) {
    const [nb] = await db
      .select()
      .from(notebooks)
      .where(and(eq(notebooks.id, parsed.notebookId.trim()), eq(notebooks.userId, user.id)))
      .limit(1);
    if (nb) {
      workspaceDirective = compileWorkspaceDirective({
        workspaceTitle: nb.title,
        instructions: nb.instructions,
      });
    }
  }
  const combinedContext = [
    parsed.context,
    workspaceDirective ? `[Workspace Instructions]\n${workspaceDirective}` : "",
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 12000);

  const [created] = await db.insert(debates).values({
    userId: user.id, module: parsed.module, topic: parsed.topic, context: combinedContext,
    execution: parsed.execution, participants, judge, imports, rounds: freshRounds(), archive: [],
  }).returning();
  await db.insert(events).values({ userId: user.id, type: "debate", refId: created.id, label: created.topic.slice(0, 200) });
  return { debate: asRecord(created) };
}

/** One durable turn per request. No background daemon or simulated activity. */
async function stepDebate(input: Input) {
  const { user, id, body } = input;
  const initial = await own(user.id, id);
  await authorizeParticipants(user, initial);
  const { cursor } = inputBody(z.object({ cursor: z.string().regex(/^\d+:\d+:\d+$/) }), body);
  const reservation = await db.transaction(async (tx) => {
    const [row] = await tx.select().from(debates).where(and(eq(debates.id, id), eq(debates.userId, user.id))).for("update");
    if (!row) throw new DebateError(404, "Debate not found.");
    const record = asRecord(row);
    if (row.status !== "running" || turnCursor(record) !== cursor || row.rounds[row.currentRound].status !== "active") return { row, token: null, busy: false };
    if (row.leaseToken && row.leaseUntil && row.leaseUntil.getTime() > Date.now()) return { row, token: null, busy: true };
    const token = crypto.randomUUID();
    const [reserved] = await tx.update(debates).set({ leaseToken: token, leaseUntil: new Date(Date.now() + 300000), error: null, updatedAt: new Date() })
      .where(eq(debates.id, id)).returning();
    return { row: reserved, token, busy: false };
  });
  if (!reservation.token) return { debate: asRecord(reservation.row), busy: reservation.busy };
  const reservedRecord = asRecord(reservation.row);
  const started = Date.now();
  try {
    const contribution = await generateDebateTurn(reservedRecord);
    const final = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(debates).where(and(eq(debates.id, id), eq(debates.userId, user.id))).for("update");
      if (!current) throw new DebateError(404, "Debate was deleted.");
      // Skip/repeat cancel the lease. A late provider result cannot enter a new attempt.
      if (current.leaseToken !== reservation.token || turnCursor(asRecord(current)) !== cursor) return current;
      const rounds = current.rounds.map((round) => ({ ...round, contributions: [...round.contributions] }));
      const round = rounds[current.currentRound];
      round.contributions.push(contribution);
      const complete = round.contributions.length >= roundTurnCount(current.currentRound, current.participants.length);
      if (complete) { round.status = "completed"; round.completedAt = new Date().toISOString(); }
      const status = complete && current.currentRound === 5 ? "completed" : current.status === "paused" ? "paused" : complete ? "ready" : "running";
      const [updated] = await tx.update(debates).set({ rounds, status, leaseToken: null, leaseUntil: null, error: null, updatedAt: new Date() }).where(eq(debates.id, id)).returning();
      await tx.insert(agentRuns).values({ userId: user.id, agent: contribution.agentId, task: `Debate · ${DEBATE_STAGES[current.currentRound].title}`,
        status: contribution.preview ? "protocol-preview" : "completed", detail: `${current.topic.slice(0, 180)} · attempt ${round.attempt} · ${contribution.provider}/${contribution.model} · turn ${round.contributions.length}`, durationMs: Date.now() - started });
      if (complete) await tx.insert(events).values({ userId: user.id, type: "debate-round", refId: id, label: `${DEBATE_STAGES[current.currentRound].title}: ${current.topic}`.slice(0, 200) });
      return updated;
    });
    return { debate: asRecord(final) };
  } catch (reason) {
    const error = reason instanceof Error ? reason.message : "The agent could not finish this turn.";
    const updated = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(debates).where(and(eq(debates.id, id), eq(debates.userId, user.id))).for("update");
      if (!current || current.leaseToken !== reservation.token) return current;
      const [row] = await tx.update(debates).set({ status: current.status === "paused" ? "paused" : "error", error: error.slice(0, 1000), leaseToken: null, leaseUntil: null, updatedAt: new Date() }).where(eq(debates.id, id)).returning();
      await tx.insert(agentRuns).values({ userId: user.id, agent: nextTurn(reservedRecord).agent.id, task: `Debate · ${DEBATE_STAGES[current.currentRound].title}`, status: "failed", detail: error.slice(0, 800), durationMs: Date.now() - started });
      return row;
    });
    if (!updated) throw new DebateError(404, "Debate not found.");
    return { debate: asRecord(updated) };
  }
}

async function controlDebate(input: Input) {
  const { user, id, action, body } = input;
  const initial = await own(user.id, id);
  if (["continue", "resume", "repeat"].includes(action)) await authorizeParticipants(user, initial);
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(debates).where(and(eq(debates.id, id), eq(debates.userId, user.id))).for("update");
    if (!row) throw new DebateError(404, "Debate not found.");
    if (typeof body.cursor === "string" && action !== "pause" && body.cursor !== turnCursor(asRecord(row))) throw new DebateError(409, "The debate changed in another tab. Refresh before using that control.");
    const rounds = row.rounds.map((round) => ({ ...round, contributions: [...round.contributions] }));
    let currentRound = row.currentRound;
    let status = row.status;
    let token = row.leaseToken;
    let until = row.leaseUntil;
    let archive = [...row.archive];
    let error: string | null = null;
    const now = new Date().toISOString();
    if (action === "pause") {
      if (status !== "completed") status = "paused";
      // An in-flight turn can finish and be saved, but no following turn starts.
      error = row.error;
    } else if (action === "continue" || action === "resume") {
      if (row.status === "completed") throw new DebateError(409, "This debate is complete. Repeat a stage to explore it again.");
      if (rounds[currentRound].status === "completed" || rounds[currentRound].status === "skipped") {
        currentRound++;
        if (currentRound >= DEBATE_STAGES.length) throw new DebateError(409, "No upcoming stages remain.");
      }
      rounds[currentRound].status = "active";
      rounds[currentRound].startedAt ??= now;
      status = "running";
      if (!until || until.getTime() <= Date.now()) { token = null; until = null; }
    } else if (action === "skip") {
      if (row.status === "completed") throw new DebateError(409, "The debate is already complete.");
      if (rounds[currentRound].status === "completed") throw new DebateError(409, "This stage is completed; continue to the next stage instead.");
      rounds[currentRound].status = "skipped";
      rounds[currentRound].completedAt = now;
      rounds[currentRound].note = "Skipped explicitly by the user; existing contributions retained.";
      token = null; until = null;
      if (currentRound === 5) status = "completed";
      else { currentRound++; rounds[currentRound].status = "active"; status = "ready"; }
    } else if (action === "repeat") {
      const { roundIndex } = inputBody(z.object({ roundIndex: z.number().int().min(0).max(5) }), body);
      if (roundIndex > row.currentRound) throw new DebateError(400, "Only current or earlier stages can be repeated.");
      if (archive.length >= 120) throw new DebateError(400, "This debate has reached its repeat-history limit. Start a new debate to continue exploring.");
      archive = [...archive, ...rounds.slice(roundIndex).filter((round) => round.status !== "upcoming" || round.contributions.length).map((round) => ({ ...round, archivedAt: now, reason: `Repeated ${DEBATE_STAGES[roundIndex].title}; dependent later rounds superseded.` }))];
      for (let index = roundIndex; index < rounds.length; index++) rounds[index] = { ...freshRounds()[index], status: index === roundIndex ? "active" : "upcoming", attempt: rounds[index].attempt + 1 };
      currentRound = roundIndex; status = "ready"; token = null; until = null;
    } else throw new DebateError(400, "Unknown debate control.");
    const [updated] = await tx.update(debates).set({ rounds, archive, currentRound, status, leaseToken: token, leaseUntil: until, error, updatedAt: new Date() }).where(eq(debates.id, id)).returning();
    await tx.insert(events).values({ userId: user.id, type: `debate-${action}`, refId: id, label: row.topic.slice(0, 200) });
    return { debate: asRecord(updated) };
  });
}

export async function handleDebate(input: Input): Promise<unknown> {
  try {
    const read = input.action === "catalogue" || !input.action;
    if (!read && input.method && !["POST", "PATCH", "DELETE"].includes(input.method)) throw new DebateError(405, "Use a write request for debate controls.");
    if (input.action === "catalogue") return {
      agents: await listRegisteredAgents(input.user), customAccess: canUsePersonalAgents(input.user),
      testAccess: isPremiumTestMode(), providerConfigured: providerConfigured(),
    };
    if (input.action === "create") return await createDebate(input);
    if (input.action === "step") return await stepDebate(input);
    if (["pause", "resume", "continue", "repeat", "skip"].includes(input.action)) return await controlDebate(input);
    if (input.action === "delete") {
      await own(input.user.id, input.id);
      await db.delete(debates).where(and(eq(debates.id, input.id), eq(debates.userId, input.user.id)));
      return { ok: true };
    }
    if (input.action) throw new DebateError(400, "Unknown debate action.");
    if (input.id) return { debate: asRecord(await own(input.user.id, input.id)) };
    const targetModule = input.query.get("module");
    if (targetModule && !moduleSchema.safeParse(targetModule).success) throw new DebateError(400, "Unknown module.");
    const rows = await db.select().from(debates).where(targetModule ? and(eq(debates.userId, input.user.id), eq(debates.module, targetModule)) : eq(debates.userId, input.user.id)).orderBy(desc(debates.updatedAt)).limit(80);
    return { debates: rows.map(asRecord) };
  } catch (error) {
    if (error instanceof AgentAccessError || error instanceof MemoryError) throw new DebateError(error.status, error.message);
    throw error;
  }
}
