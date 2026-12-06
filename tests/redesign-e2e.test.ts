import test, { after } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { db, pool } from "../src/db/index";
import { absorbSessions, brainstormSessions, knowledgeNodes, notebooks, users, vaultItems } from "../src/db/schema";
import {
  compileWorkspaceDirective,
  createInstructionSnapshot,
  emptyWorkspaceInstructions,
  normalizeWorkspaceInstructions,
} from "../src/lib/workspace-instructions";
import { dispatch } from "../src/lib/api/handlers";
import { handleDebate } from "../src/lib/api/debate-handlers";
import type { DebateRecord } from "../src/lib/debate-types";
import type { NotebookRecord, SharedBrainTree } from "../src/lib/types";

test("workspace instructions normalization, directive compilation, and snapshot history", () => {
  const raw = {
    purpose: "Master distributed consensus algorithms",
    context: "Studying Raft and Paxos for fault-tolerant state replication",
    goals: "Compare leader election edge cases and split-vote recovery",
    aiBehavior: "Act like a demanding distributed systems reviewer",
    responseStyle: "custom",
    customStyle: "Concise tables followed by formal invariants",
    rules: "Never skip failure modes.",
    sourceUsage: "strict_selected",
    specialInstructions: "Highlight split-brain scenarios.",
    masterText: "Focus on safety before liveness.",
  };

  const normalized = normalizeWorkspaceInstructions(raw);
  assert.equal(normalized.responseStyle, "custom");
  assert.equal(normalized.sourceUsage, "strict_selected");
  assert.equal(normalized.customStyle, "Concise tables followed by formal invariants");

  const fallback = normalizeWorkspaceInstructions({
    responseStyle: "nonexistent_style",
    sourceUsage: "invalid_policy",
  });
  assert.equal(fallback.responseStyle, "analytical");
  assert.equal(fallback.sourceUsage, "combine_general");

  const directive = compileWorkspaceDirective({
    workspaceTitle: "Consensus Lab",
    instructions: normalized,
  });
  assert.match(directive, /Workspace: Consensus Lab/);
  assert.match(directive, /Master distributed consensus algorithms/);
  assert.match(directive, /Rely Primarily on Selected Sources/);
  assert.match(directive, /Integrity Guardrail:/);

  const emptyDirective = compileWorkspaceDirective({
    workspaceTitle: "Blank Workspace",
    instructions: emptyWorkspaceInstructions(),
  });
  assert.equal(emptyDirective, "");

  const h1 = createInstructionSnapshot(normalized, [], "Initial consensus framing");
  assert.equal(h1.length, 1);
  assert.equal(h1[0].version, 1);
  assert.equal(h1[0].summary, "Initial consensus framing");
});

test("workspace persistence, snapshots, restore, archive filtering, and user isolation", async () => {
  const createdUserIds: string[] = [];
  try {
    const [u1] = await db
      .insert(users)
      .values({
        email: `redesign-owner-${crypto.randomUUID()}@test.invalid`,
        passwordHash: "not-a-login",
        displayName: "Workspace Owner",
        plan: "premium",
      })
      .returning();
    createdUserIds.push(u1.id);

    const [u2] = await db
      .insert(users)
      .values({
        email: `redesign-other-${crypto.randomUUID()}@test.invalid`,
        passwordHash: "not-a-login",
        displayName: "Other User",
        plan: "premium",
      })
      .returning();
    createdUserIds.push(u2.id);

    const callAs = (
      user: typeof users.$inferSelect,
      resource: string,
      action: string,
      id = "",
      body: Record<string, unknown> = {},
      queryStr = "",
    ) =>
      dispatch({
        user,
        resource,
        action,
        id,
        body,
        query: new URLSearchParams(queryStr),
        method: action ? "POST" : "GET",
      });

    // Create two isolated workspaces for u1
    const resA = (await callAs(u1, "notebooks", "create", "", {
      title: "Thermodynamics Study",
      activeModule: "absorb",
    })) as { notebook: NotebookRecord };
    const resB = (await callAs(u1, "notebooks", "create", "", {
      title: "Rust Compiler Scratchpad",
      activeModule: "forge",
    })) as { notebook: NotebookRecord };

    const nbA = resA.notebook;
    const nbB = resB.notebook;
    assert.equal(nbA.archived, false);
    assert.equal(nbB.archived, false);

    // Update instructions on workspace A with snapshot
    const updatedA1 = (await callAs(u1, "notebooks", "update", nbA.id, {
      instructions: {
        purpose: "Derive entropy inequalities from first principles",
        responseStyle: "socratic",
        sourceUsage: "separate_explicit",
        rules: "Always ask for units first.",
      },
      createSnapshot: true,
      snapshotSummary: "Socratic thermodynamics rules",
    })) as { notebook: NotebookRecord };

    assert.equal(updatedA1.notebook.instructions.purpose, "Derive entropy inequalities from first principles");
    assert.equal(updatedA1.notebook.instructions.responseStyle, "socratic");
    assert.equal(updatedA1.notebook.instructionsHistory.length, 1);
    const snapV1Id = updatedA1.notebook.instructionsHistory[0].id;

    // Workspace B stays completely isolated
    const fetchedB = (await callAs(u1, "notebooks", "get", nbB.id)) as { notebook: NotebookRecord };
    assert.equal(fetchedB.notebook.instructions.purpose, "");
    assert.equal(fetchedB.notebook.instructions.responseStyle, "analytical");

    // Mutate workspace A instructions again, then restore v1
    const updatedA2 = (await callAs(u1, "notebooks", "update", nbA.id, {
      instructions: {
        purpose: "Quick formula lookup only",
        responseStyle: "concise",
      },
    })) as { notebook: NotebookRecord };
    assert.equal(updatedA2.notebook.instructions.responseStyle, "concise");

    const restoredA = (await callAs(u1, "notebooks", "update", nbA.id, {
      restoreVersionId: snapV1Id,
    })) as { notebook: NotebookRecord };
    assert.equal(restoredA.notebook.instructions.responseStyle, "socratic");
    assert.equal(restoredA.notebook.instructions.purpose, "Derive entropy inequalities from first principles");
    assert.equal(restoredA.notebook.instructionsHistory.length, 2);

    // Archive & restore filtering
    await callAs(u1, "notebooks", "archive", nbB.id);
    const activeList = (await callAs(u1, "notebooks", "list")) as { notebooks: NotebookRecord[] };
    assert(activeList.notebooks.some((n) => n.id === nbA.id));
    assert(!activeList.notebooks.some((n) => n.id === nbB.id));

    const allList = (await callAs(u1, "notebooks", "list", "", {}, "includeArchived=1")) as {
      notebooks: NotebookRecord[];
    };
    const archivedNb = allList.notebooks.find((n) => n.id === nbB.id);
    assert(archivedNb && archivedNb.archived === true);

    await callAs(u1, "notebooks", "restore", nbB.id);
    const activeAfterRestore = (await callAs(u1, "notebooks", "list")) as { notebooks: NotebookRecord[] };
    assert(activeAfterRestore.notebooks.some((n) => n.id === nbB.id && !n.archived));

    // Ownership isolation: u2 cannot view, update, archive, or attach u1's workspace
    await assert.rejects(callAs(u2, "notebooks", "get", nbA.id), /not found/i);
    await assert.rejects(
      callAs(u2, "notebooks", "update", nbA.id, { title: "Hijacked" }),
      /not found/i,
    );
    await assert.rejects(callAs(u2, "notebooks", "archive", nbA.id), /not found/i);

    // Debate integration injects owned workspace instructions into debate context
    // and never leaks another user's workspace instructions.
    const debateCreated = (await handleDebate({
      user: u1,
      action: "create",
      id: "",
      body: {
        notebookId: nbA.id,
        module: "brainstorm",
        topic: "Is adiabatic reversible expansion always isentropic?",
        execution: "preview",
        participants: [
          { agentId: "thinker", role: "Theorist", perspective: "Ground claims in state functions." },
          { agentId: "challenger", role: "Skeptic", perspective: "Test boundary conditions." },
        ],
      },
      query: new URLSearchParams(),
      method: "POST",
    })) as { debate: DebateRecord };
    assert.match(debateCreated.debate.context, /\[Workspace Instructions\]/);
    assert.match(debateCreated.debate.context, /Derive entropy inequalities from first principles/);

    const crossDebate = (await handleDebate({
      user: u2,
      action: "create",
      id: "",
      body: {
        notebookId: nbA.id,
        module: "brainstorm",
        topic: "Cross-tenant isolation check",
        execution: "preview",
        participants: [
          { agentId: "thinker", role: "Advocate", perspective: "Focus on reasoning carefully." },
          { agentId: "challenger", role: "Skeptic", perspective: "Focus on edge cases carefully." },
        ],
      },
      query: new URLSearchParams(),
      method: "POST",
    })) as { debate: DebateRecord };
    assert(!crossDebate.debate.context.includes("Derive entropy inequalities"));

    const [persistedNb] = await db.select().from(notebooks).where(eq(notebooks.id, nbA.id));
    assert.equal(persistedNb.id, nbA.id);
  } finally {
    for (const id of createdUserIds) {
      await db.delete(users).where(eq(users.id, id));
    }
  }
});

test("shared brain branches endpoint surfaces all source branches with strict ownership isolation", async () => {
  const createdUserIds: string[] = [];
  try {
    const [owner] = await db
      .insert(users)
      .values({
        email: `brain-owner-${crypto.randomUUID()}@test.invalid`,
        passwordHash: "not-a-login",
        displayName: "Brain Owner",
        plan: "premium",
      })
      .returning();
    createdUserIds.push(owner.id);

    const [stranger] = await db
      .insert(users)
      .values({
        email: `brain-stranger-${crypto.randomUUID()}@test.invalid`,
        passwordHash: "not-a-login",
        displayName: "Brain Stranger",
        plan: "premium",
      })
      .returning();
    createdUserIds.push(stranger.id);

    const callAs = (
      user: typeof users.$inferSelect,
      resource: string,
      action: string,
      body: Record<string, unknown> = {},
    ) =>
      dispatch({
        user,
        resource,
        action,
        id: "",
        body,
        query: new URLSearchParams(),
        method: action ? "POST" : "GET",
      });

    // Seed Shared Brain memory across Absorb, Brainstorm, Vault, and Knowledge Graph
    const [lesson] = await db
      .insert(absorbSessions)
      .values({
        userId: owner.id,
        topic: "Bayesian Updating",
        goal: "Derive posterior odds from priors and likelihoods",
        mode: "intuitive",
        discovery: null,
        messages: [{ id: "m1", role: "user", text: "P(H|D) = P(D|H) * P(H) / P(D)", createdAt: new Date().toISOString() }],
        controls: { difficulty: 3, depth: 3, length: 3, examples: 2, visuals: true, socratic: true, practice: 3, style: "clear" },
        sources: [],
        concepts: ["Bayes Theorem"],
      })
      .returning();

    await db.insert(brainstormSessions).values({
      userId: owner.id,
      mode: "sparring",
      title: "Prior Sensitivity Check",
      problem: "When do weak priors dominate sparse evidence?",
      steps: [],
      messages: [],
      notes: { known: [], assumptions: [], discoveries: [], corrections: [], questions: [] },
      findings: [],
    });

    await db.insert(vaultItems).values({
      userId: owner.id,
      kind: "discovery",
      title: "Odds Form Shortcut",
      body: "Posterior odds = prior odds * Bayes factor",
      tags: ["probability"],
      source: "absorb",
    });

    await db.insert(knowledgeNodes).values({
      userId: owner.id,
      name: "Bayes Theorem",
      domain: "probability",
      strength: 0.72,
      status: "known",
      needsReview: false,
    });

    // Create a workspace, attach a foldered text source AND import the Absorb lesson from Shared Brain
    const { notebook } = (await callAs(owner, "notebooks", "create", {
      title: "Inference Lab",
      activeModule: "absorb",
    })) as { notebook: NotebookRecord };

    await callAs(owner, "sources", "add-text", {
      notebookId: notebook.id,
      title: "Likelihood Notes",
      content: "Likelihood ratio measures evidence strength across competing hypotheses.",
      folder: "Reading",
      labels: ["core"],
    });

    await callAs(owner, "sources", "import-sessions", {
      notebookId: notebook.id,
      refs: [{ kind: "absorb", id: lesson.id }],
      folder: "Shared Brain",
    });

    const tree = (await callAs(owner, "brain", "branches")) as SharedBrainTree;
    assert.equal(tree.summary.workspaces, 1);
    assert.equal(tree.summary.workspaceSources, 2);
    assert.equal(tree.summary.absorb, 1);
    assert.equal(tree.summary.brainstorm, 1);
    assert.equal(tree.summary.vault, 1);
    assert.equal(tree.summary.concepts, 1);
    assert.equal(tree.analytics.masteryDistribution.known, 1);
    assert.equal(tree.analytics.domainBreakdown[0]?.domain, "probability");
    assert.equal(tree.analytics.activitySeries.length, 7);
    assert(Array.isArray(tree.knowledge.edges));
    assert(tree.analytics.sourceKindBreakdown.some((k) => k.kind === "text" && k.count === 1));
    assert(tree.analytics.sourceKindBreakdown.some((k) => k.kind === "session-summary" && k.count === 1));

    const ws = tree.workspaces.find((w) => w.id === notebook.id);
    assert(ws, "Expected created workspace in branches tree");
    assert.equal(ws.sources.length, 2);
    assert(ws.sources.some((s) => s.folder === "Reading" && s.displayName === "Likelihood Notes"));
    const imported = ws.sources.find((s) => s.folder === "Shared Brain" && s.importedRef?.id === lesson.id);
    assert(imported, "Expected Shared Brain imported session source with provenance");
    assert.equal(imported.importedRef?.kind, "absorb");

    // Stranger receives empty tree with zero leakage
    const strangerTree = (await callAs(stranger, "brain", "branches")) as SharedBrainTree;
    assert.equal(strangerTree.summary.workspaces, 0);
    assert.equal(strangerTree.summary.workspaceSources, 0);
    assert.equal(strangerTree.memory.length, 0);
    assert.equal(strangerTree.knowledge.nodes.length, 0);
  } finally {
    for (const id of createdUserIds) {
      await db.delete(users).where(eq(users.id, id));
    }
  }
});

after(async () => {
  if (pool) await pool.end();
});

