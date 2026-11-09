import test, { after } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { db, pool } from "../src/db/index";
import { users, personalAgents, preferences } from "../src/db/schema";
import { AGENTS } from "../src/lib/agents";
import { buildAgentPrompt } from "../src/lib/routing";
import { canUsePersonalAgents, executeAgentTool, listRegisteredAgents, managePersonalAgent, resolveRegisteredAgent } from "../src/lib/agent-runtime";
import { freshRounds, nextTurn, generateDebateTurn, previewTurn, roundTurnCount, turnCursor, validateTurnOutput, debatePrompt } from "../src/lib/debate-engine";
import { handleDebate } from "../src/lib/api/debate-handlers";
import type { AgentUser } from "../src/lib/agent-runtime";
import type { DebateRecord, RegisteredAgent, Judgment } from "../src/lib/debate-types";

function agent(id: string): RegisteredAgent {
  const definition = AGENTS.find((item) => item.id === id)!;
  const prompt = buildAgentPrompt(id);
  return { ...definition, system: prompt.system, task: prompt.task, tools: ["transcript", "calculator"], model: { provider: "openai", model: "model-test-id", tier: "strong" }, ownerId: null, origin: "prebuilt", enabled: true };
}
function fixture(): DebateRecord {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), userId: crypto.randomUUID(), module: "forge", topic: "Monolith or microservices for a two-person project?", context: "One small service, no regulatory requirement.",
    participants: [{ ...agent("architect"), role: "Maintainability advocate", perspective: "Prioritize long-term boundaries and reliable operation." }, { ...agent("engineer"), role: "Pragmatic implementer", perspective: "Prioritize simplicity and a low operational burden." }],
    judge: agent("judge"), imports: [], execution: "live", status: "running", currentRound: 0, rounds: freshRounds(), archive: [], error: null, leaseToken: null, leaseUntil: null, createdAt: now, updatedAt: now };
}
function finishOpening(d: DebateRecord) {
  d.execution = "preview";
  for (let i = 0; i < d.participants.length; i++) d.rounds[0].contributions.push(previewTurn(d));
  d.rounds[0].status = "completed";
  d.execution = "live";
}
const mockResult = (text: string) => ({ text, provider: "test-double", model: "model-test-id", fallback: false });

// Unit tests never contact an external provider.
test("six stages, canonical Judge, unique registry ids", () => {
  const d = fixture(); assert.equal(d.rounds.length, 6); assert.equal(new Set(AGENTS.map((a) => a.id)).size, AGENTS.length);
  assert.equal(d.judge.id, "judge"); assert(!d.participants.some((a) => a.id === "judge"));
});
test("agent identity/config and preceding contributions reach live executor", async () => {
  const d = fixture(); finishOpening(d); d.currentRound = 1;
  const opponent = d.rounds[0].contributions[1];
  const c = await generateDebateTurn(d, async (resolved, directive, input) => {
    assert.equal(resolved.name, "Architect"); assert.equal(resolved.model.model, "model-test-id");
    assert.match(resolved.system, /Architect/); assert.match(directive, /Rebut/);
    const data = input as { transcript: { id: string; text: string }[] };
    assert.equal(data.transcript.length, 2); assert.equal(data.transcript[1].id, opponent.id);
    return mockResult(JSON.stringify({ text: `Engineer, your claim in “${opponent.text.slice(0, 80)}” needs a failure-boundary argument, not only a delivery-cost argument.`, respondsTo: [opponent.id] }));
  });
  assert.equal(c.preview, false); assert.equal(c.provider, "test-double"); assert.deepEqual(c.respondsTo, [opponent.id]);
});
test("rejects independent non-responsive replies and fabricated reference IDs", () => {
  const d = fixture(); finishOpening(d); d.currentRound = 1;
  assert.throws(() => validateTurnOutput({ text: "An unrelated answer that ignores the actual transcript.", respondsTo: [] }, d), /directly reference/);
  assert.throws(() => validateTurnOutput({ text: "A claim about a contribution that was never made.", respondsTo: [crypto.randomUUID()] }, d), /not in this debate/);
});
test("cross-examination uses distinct question and answer turns", () => {
  const d = fixture(); finishOpening(d); d.currentRound = 2; d.execution = "preview";
  d.rounds[2].contributions.push(previewTurn(d));
  d.rounds[2].contributions.push(previewTurn(d));
  const next = nextTurn(d); const question = d.rounds[2].contributions[1];
  assert.equal(next.kind, "answer"); assert.equal(next.agent.id, "architect"); assert.equal(next.requiredQuestionId, question.id);
  assert.throws(() => validateTurnOutput({ text: "This is a long answer that fails to address the assigned question.", respondsTo: [d.rounds[0].contributions[1].id] }, d), /assigned cross-examination/);
});
test("tools are actually permission-checked and calculated", async () => {
  const d = fixture(); let calls = 0;
  const c = await generateDebateTurn(d, async (_agent, _directive, input) => {
    calls++;
    if (calls === 1) return mockResult(JSON.stringify({ toolRequests: [{ tool: "calculator", input: "2 * (3 + 4)" }] }));
    const data = input as { toolResults: { result: string }[] };
    assert.match(data.toolResults[0].result, /14/);
    return mockResult(JSON.stringify({ text: "The calculator establishes that 2 times the sum of 3 and 4 is 14, but it does not establish the economic assumption in the debate.", respondsTo: [] }));
  });
  assert.equal(calls, 2); assert.equal(c.tools[0].result, "2 * (3 + 4) = 14");
  assert.throws(() => executeAgentTool({ ...agent("architect"), tools: [] }, "calculator", "2+2", { transcript: "", memory: "" }), /permission/);
  assert.throws(() => executeAgentTool(agent("architect"), "calculator", "process.exit(1)", { transcript: "", memory: "" }));
});
test("unavailable provider never becomes a fabricated live argument", async () => {
  const d = fixture();
  await assert.rejects(generateDebateTurn(d, async () => ({ text: "A local template", provider: "local-engine", model: "none", fallback: true, error: "No model available" })), /No model available/);
  assert.equal(d.rounds[0].contributions.length, 0);
});
test("Judge requires independent evaluations of every participant", () => {
  const d = fixture(); finishOpening(d); d.currentRound = 5;
  assert.throws(() => validateTurnOutput({ text: "An unsupported verdict without participant analysis.", respondsTo: [d.rounds[0].contributions[0].id] }, d), /incomplete/);
  const output = previewTurn(d); assert.equal(output.agentId, "judge");
  assert.equal(output.judgment?.evaluations.length, 2); assert.match(output.judgment!.conclusion, /No substantive verdict/);
  assert.match(debatePrompt(d).directive, /independent Judge/);
});
test("all three modules get distinct role framing and no extra primary module", () => {
  const d = fixture(); const found = new Set<string>();
  for (const module of ["absorb", "brainstorm", "forge"] as const) { d.module = module; found.add(debatePrompt(d).directive); }
  assert.equal(found.size, 3);
});

test("database lifecycle, ownership, custom access and concurrency", async () => {
  const old = process.env.PREMIUM_TEST_MODE;
  process.env.PREMIUM_TEST_MODE = "0";
  const ids: string[] = [];
  try {
    const [u1] = await db.insert(users).values({ email: `debate-test-${crypto.randomUUID()}@test.invalid`, passwordHash: "not-a-login", displayName: "Debate test owner", plan: "premium" }).returning();
    ids.push(u1.id);
    const [u2] = await db.insert(users).values({ email: `debate-test-${crypto.randomUUID()}@test.invalid`, passwordHash: "not-a-login", displayName: "Other test owner" }).returning();
    ids.push(u2.id);
    const user: AgentUser = u1; const other: AgentUser = u2;
    assert(canUsePersonalAgents(user)); assert(!canUsePersonalAgents(other));
    const created = await managePersonalAgent(user, "personal-create", "", { name: "My Risk Analyst", purpose: "Tests risk and uncertainty in technical decisions.", instructions: "Challenge unsupported assumptions. Prefer reversible choices. Name failure modes precisely.", capabilities: ["Risk analysis"], tools: ["transcript", "calculator"], model: { provider: "openai", model: "model-test-id", tier: "fast" }, accent: "#557788" }) as { agent: { id: string } };
    const personal = await resolveRegisteredAgent(user, created.agent.id);
    assert.equal(personal.ownerId, user.id); assert.equal(personal.model.model, "model-test-id"); assert(personal.system.includes("Prefer reversible"));
    assert((await listRegisteredAgents(user)).some((a) => a.id === personal.id));
    await assert.rejects(resolveRegisteredAgent(other, personal.id), /not found/);
    await assert.rejects(resolveRegisteredAgent({ id: user.id, plan: "free" }, personal.id), /Premium/);
    await assert.rejects(managePersonalAgent(other, "personal-create", "", {}), /Premium/);
    async function action(action: string, body: Record<string, unknown> = {}, id = "", asUser = user) {
      return await handleDebate({ user: asUser, action, id, body, query: new URLSearchParams(), method: action ? "POST" : "GET" }) as { debate: DebateRecord; busy?: boolean };
    }
    const createdDebate = await action("create", { module: "forge", topic: "Is a monolith suitable for a two-person team?", execution: "preview", participants: [
      { agentId: personal.id, role: "Risk analyst", perspective: "Favor reversible decisions and explain the risks." },
      { agentId: "engineer", role: "Delivery advocate", perspective: "Favor simple operations and short feedback cycles." },
    ] });
    let d = createdDebate.debate; const id = d.id;
    assert.equal(d.participants[0].system, personal.system);
    assert.equal(d.participants[0].model.tier, "fast");
    await assert.rejects(action("", {}, id, other), /not found/);
    d = (await action("continue", {}, id)).debate;
    const cursor = turnCursor(d);
    const concurrent = await Promise.all([action("step", { cursor }, id), action("step", { cursor }, id)]);
    d = (await action("", {}, id)).debate;
    assert.equal(d.rounds[0].contributions.length, 1, "concurrent requests must save only one turn");
    assert(concurrent.some((r) => r.busy || r.debate.rounds[0].contributions.length === 1));
    d = (await action("pause", {}, id)).debate;
    const firstId = d.rounds[0].contributions[0].id;
    await action("step", { cursor: turnCursor(d) }, id);
    assert.equal((await action("", {}, id)).debate.rounds[0].contributions.length, 1);
    d = (await action("resume", {}, id)).debate;
    d = (await action("step", { cursor: turnCursor(d) }, id)).debate;
    assert.equal(d.rounds[0].contributions[0].id, firstId);
    for (let index = 1; index < 6; index++) {
      d = (await action("continue", {}, id)).debate;
      while (d.status === "running") d = (await action("step", { cursor: turnCursor(d) }, id)).debate;
      assert.equal(d.rounds[index].contributions.length, roundTurnCount(index, 2));
    }
    assert.equal(d.status, "completed"); assert.equal(d.rounds[5].contributions[0].agentId, "judge");
    d = (await action("repeat", { roundIndex: 1 }, id)).debate;
    assert.equal(d.archive.length, 5); assert.equal(d.rounds[0].contributions[0].id, firstId);
    d = (await action("skip", {}, id)).debate;
    assert.equal(d.currentRound, 2); assert.equal(d.rounds[1].status, "skipped");
    await db.update(personalAgents).set({ tools: ["transcript"] }).where(eq(personalAgents.id, personal.id));
    await assert.rejects(action("continue", {}, id), /tool permissions changed/);
    await db.update(personalAgents).set({ tools: ["transcript", "calculator"] }).where(eq(personalAgents.id, personal.id));
    await db.update(personalAgents).set({ enabled: false }).where(eq(personalAgents.id, personal.id));
    await assert.rejects(action("continue", {}, id), /disabled/);
    // Deleting an owned agent leaves saved contributions intact but blocks future turns.
    await managePersonalAgent(user, "personal-delete", personal.id, {});
    assert.equal((await action("", {}, id)).debate.rounds[0].contributions.length, 2);
    await assert.rejects(action("continue", {}, id), /not found/);
  } finally {
    for (const id of ids) await db.delete(users).where(eq(users.id, id));
    if (old === undefined) delete process.env.PREMIUM_TEST_MODE; else process.env.PREMIUM_TEST_MODE = old;
  }
});

test("in-flight pause saves the pending turn; skip discards a late response", async () => {
  const originalFetch = globalThis.fetch;
  const oldKey = process.env.OPENAI_API_KEY;
  const oldProvider = process.env.AI_PROVIDER;
  let userId = "";
  try {
    const [user] = await db.insert(users).values({ email: `inflight-test-${crypto.randomUUID()}@test.invalid`, passwordHash: "not-a-login", displayName: "In-flight test" }).returning();
    userId = user.id;
    await db.insert(preferences).values({ userId, agentConfig: { tutor: { enabled: true, instruction: "Keep claims testable.", tier: "fast", provider: "openai", model: "unit-pinned-model", tools: ["transcript"] } } });
    process.env.OPENAI_API_KEY = "test-only-placeholder";
    process.env.AI_PROVIDER = "openai";
    let release: () => void = () => {};
    let started: () => void = () => {};
    let signal = new Promise<void>((resolve) => { started = resolve; });
    let gate = new Promise<void>((resolve) => { release = resolve; });
    globalThis.fetch = async (input, init) => {
      assert.equal(String(input), "https://api.openai.com/v1/responses");
      const payload = JSON.parse(String(init?.body)) as { instructions: string; input: string; model: string };
      assert.match(payload.instructions, /registered gr0tr1x agent/);
      if (payload.instructions.includes("You are the Tutor agent")) assert.equal(payload.model, "unit-pinned-model");
      started();
      await gate;
      return new Response(JSON.stringify({ output: [{ content: [{ type: "output_text", text: JSON.stringify({ text: "Controlled model response for an in-flight lifecycle test; this is not a real external model argument.", respondsTo: [] }) }] }] }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    async function act(action: string, body: Record<string, unknown> = {}, id = "") {
      return await handleDebate({ user, action, id, body, query: new URLSearchParams(), method: "POST" }) as { debate: DebateRecord };
    }
    let d = (await act("create", { module: "absorb", topic: "Compare explanations of how a simple phenomenon works", execution: "live", participants: [
      { agentId: "tutor", role: "Explain", perspective: "Teach a clear account based on fundamentals." },
      { agentId: "challenger", role: "Challenge", perspective: "Test the explanation with counterexamples." },
    ] })).debate;
    const id = d.id;
    d = (await act("continue", {}, id)).debate;
    const pending = act("step", { cursor: turnCursor(d) }, id);
    await signal;
    await act("pause", {}, id);
    release();
    d = (await pending).debate;
    assert.equal(d.status, "paused"); assert.equal(d.rounds[0].contributions.length, 1);
    assert.equal(d.rounds[0].contributions[0].model, "unit-pinned-model");
    signal = new Promise<void>((resolve) => { started = resolve; });
    gate = new Promise<void>((resolve) => { release = resolve; });
    d = (await act("resume", {}, id)).debate;
    const late = act("step", { cursor: turnCursor(d) }, id);
    await signal;
    const skipped = (await act("skip", {}, id)).debate;
    assert.equal(skipped.rounds[0].status, "skipped");
    release();
    d = (await late).debate;
    assert.equal(d.rounds[0].contributions.length, 1, "late turn from skipped round must not be stored");
    assert.equal(d.currentRound, 1); assert.equal(d.rounds[1].contributions.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (oldKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldKey;
    if (oldProvider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = oldProvider;
    if (userId) await db.delete(users).where(eq(users.id, userId));
  }
});

after(async () => { await pool.end(); });
