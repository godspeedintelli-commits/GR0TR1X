import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  absorbSessions,
  agentRuns,
  assessments,
  brainstormSessions,
  debates,
  personalAgents,
  evidence,
  events,
  forgeProjects,
  goals,
  knowledgeEdges,
  knowledgeNodes,
  misconceptions,
  missions,
  preferences,
  reviewItems,
  simulations,
  transferChallenges,
  vaultItems,
} from "@/db/schema";
import { ensureReviewItem } from "@/lib/pedagogy";

export type EvidenceKind =
  | "recognition"
  | "explanation"
  | "application"
  | "transfer"
  | "problem-solving"
  | "practice"
  | "recall";

export type EvidenceInput = {
  concept: string;
  domain?: string;
  kind: EvidenceKind;
  correct: boolean;
  source: string;
  note?: string;
  score?: number;
  /** Unverified attempts are recorded as activity but never raise ability scores. */
  verified?: boolean;
};

type NodeShape = typeof knowledgeNodes.$inferSelect;

const DIMENSIONS = ["recognition", "explanation", "application", "transfer"] as const;
type Dimension = (typeof DIMENSIONS)[number];

function dimensionFor(kind: EvidenceKind): Dimension {
  if (kind === "recognition" || kind === "practice" || kind === "recall") return "recognition";
  if (kind === "explanation") return "explanation";
  if (kind === "transfer") return "transfer";
  return "application";
}

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 3);
}

function overlap(a: string, b: string): number {
  const setA = new Set(tokens(a));
  const setB = new Set(tokens(b));
  if (!setA.size || !setB.size) return 0;
  let shared = 0;
  for (const word of setA) if (setB.has(word)) shared += 1;
  return shared / Math.min(setA.size, setB.size);
}

async function findNode(userId: string, concept: string): Promise<NodeShape | undefined> {
  const rows = await db
    .select()
    .from(knowledgeNodes)
    .where(and(eq(knowledgeNodes.userId, userId), sql`lower(${knowledgeNodes.name}) = lower(${concept})`))
    .limit(1);
  return rows[0];
}

async function upsertNode(userId: string, concept: string, domain: string): Promise<NodeShape> {
  const existing = await findNode(userId, concept);
  if (existing) return existing;
  const [created] = await db
    .insert(knowledgeNodes)
    .values({
      userId,
      name: concept.slice(0, 140),
      domain: domain || "general",
      summary: "",
      recognition: 0,
      explanation: 0,
      application: 0,
      transfer: 0,
      strength: 0,
      observations: 0,
      status: "learning",
      needsReview: true,
    })
    .returning();
  await linkRelated(userId, created);
  return created;
}

async function linkRelated(userId: string, node: NodeShape) {
  const others = await db
    .select()
    .from(knowledgeNodes)
    .where(and(eq(knowledgeNodes.userId, userId), sql`${knowledgeNodes.id} <> ${node.id}`))
    .limit(120);
  for (const other of others) {
    const score = overlap(node.name, other.name);
    if (score < 0.34) continue;
    const existing = await db
      .select()
      .from(knowledgeEdges)
      .where(
        and(
          eq(knowledgeEdges.userId, userId),
          eq(knowledgeEdges.fromId, node.id),
          eq(knowledgeEdges.toId, other.id),
        ),
      )
      .limit(1);
    if (existing[0]) continue;
    await db.insert(knowledgeEdges).values({
      userId,
      fromId: node.id,
      toId: other.id,
      relation: "related-to",
      strength: Number(score.toFixed(3)),
    });
  }
}

export async function recordEvidence(userId: string, input: EvidenceInput) {
  const concept = input.concept.trim().slice(0, 140);
  if (!concept) return null;
  const domain = (input.domain ?? "general").trim() || "general";
  const node = await upsertNode(userId, concept, domain);
  const verified = input.verified !== false;

  if (!verified) {
    await db
      .update(knowledgeNodes)
      .set({ attempts: node.attempts + 1, needsReview: true, updatedAt: new Date() })
      .where(eq(knowledgeNodes.id, node.id));
    await db.insert(evidence).values({
      userId,
      source: input.source,
      concept,
      domain,
      kind: input.kind,
      correct: input.correct,
      verified: false,
      note: (input.note ?? "").slice(0, 600),
    });
    await ensureReviewItem(userId, concept, domain);
    await logEvent(userId, { type: "attempt", refId: node.id, label: concept });
    return { concept, dimension: "recognition", strength: node.strength, status: node.status, verified: false };
  }

  const dimension = dimensionFor(input.kind);
  const observations = node.observations + 1;
  const previous = node[dimension];
  const next = input.correct
    ? Number((((previous * (observations - 1) + 1) / observations)).toFixed(4))
    : Number((previous * 0.6).toFixed(4));

  const scores = { ...node, [dimension]: next };
  const strength = Number(
    (scores.recognition * 0.2 + scores.explanation * 0.3 + scores.application * 0.3 + scores.transfer * 0.2).toFixed(4),
  );
  const status =
    strength >= 0.85 && scores.application >= 0.5
      ? "strong"
      : strength >= 0.6
        ? "known"
        : strength >= 0.35
          ? "learning"
          : "weak";

  await db
    .update(knowledgeNodes)
    .set({
      [dimension]: next,
      strength,
      observations,
      status,
      needsReview: strength < 0.8,
      updatedAt: new Date(),
    })
    .where(eq(knowledgeNodes.id, node.id));

  await db.insert(evidence).values({
    userId,
    source: input.source,
    concept,
    domain,
    kind: input.kind,
    correct: input.correct,
    verified: true,
    score: input.score ?? null,
    note: (input.note ?? "").slice(0, 600),
  });

  if (!input.correct && input.note) {
    await db.insert(misconceptions).values({ userId, concept, misconception: input.note.slice(0, 600) });
  }

  await ensureReviewItem(userId, concept, domain);
  await logEvent(userId, { type: "evidence", refId: node.id, label: concept });
  return { concept, dimension, strength, status };
}

export async function logEvent(userId: string, event: { type: string; refId?: string; label?: string }) {
  await db.insert(events).values({
    userId,
    type: event.type,
    refId: event.refId ?? "",
    label: (event.label ?? "").slice(0, 200),
  });
}

export async function logAgentRun(userId: string, run: { agent: string; task: string; status?: string; detail?: string; durationMs?: number }) {
  await db.insert(agentRuns).values({
    userId,
    agent: run.agent,
    task: run.task.slice(0, 200),
    status: run.status ?? "completed",
    detail: (run.detail ?? "").slice(0, 800),
    durationMs: run.durationMs ?? 0,
  });
}

export async function saveDiscovery(
  userId: string,
  item: { title: string; body?: string; kind?: string; tags?: string[]; source?: string },
) {
  const [created] = await db
    .insert(vaultItems)
    .values({
      userId,
      kind: item.kind ?? "discovery",
      title: item.title.slice(0, 200),
      body: (item.body ?? "").slice(0, 8000),
      tags: item.tags ?? [],
      source: item.source ?? "",
    })
    .returning();
  await logEvent(userId, { type: "discovery", refId: created.id, label: created.title });
  return created;
}

export async function suggestConnections(userId: string, text: string) {
  const nodes = await db
    .select()
    .from(knowledgeNodes)
    .where(eq(knowledgeNodes.userId, userId))
    .limit(150);
  const items = await db
    .select()
    .from(vaultItems)
    .where(eq(vaultItems.userId, userId))
    .limit(150);
  const scored = [
    ...nodes.map((node) => ({ id: node.id, label: node.name, detail: `Concept · ${node.domain}`, score: overlap(text, `${node.name} ${node.summary}`) })),
    ...items.map((item) => ({ id: item.id, label: item.title, detail: `Vault · ${item.kind}`, score: overlap(text, `${item.title} ${item.body}`) })),
  ]
    .filter((entry) => entry.score > 0.16)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  return scored;
}

export async function learnerSnapshot(userId: string) {
  const nodes = await db.select().from(knowledgeNodes).where(eq(knowledgeNodes.userId, userId)).orderBy(desc(knowledgeNodes.strength));
  const weak = nodes.filter((node) => node.status === "weak" || node.status === "learning").slice(0, 8);
  const strong = nodes.filter((node) => node.status === "strong" || node.status === "known").slice(0, 8);
  const mistakes = await db
    .select()
    .from(misconceptions)
    .where(eq(misconceptions.userId, userId))
    .orderBy(desc(misconceptions.createdAt))
    .limit(6);
  const activeGoals = await db.select().from(goals).where(and(eq(goals.userId, userId), eq(goals.status, "active"))).limit(5);
  return {
    weak: weak.map((node) => `${node.name} (${node.status}, strength ${node.strength.toFixed(2)})`),
    strong: strong.map((node) => `${node.name} (strength ${node.strength.toFixed(2)})`),
    mistakes: mistakes.map((item) => `${item.concept}: ${item.misconception}`),
    goals: activeGoals.map((goal) => goal.title),
  };
}

export async function dashboard(userId: string) {
  const [learning] = await db
    .select()
    .from(absorbSessions)
    .where(eq(absorbSessions.userId, userId))
    .orderBy(desc(absorbSessions.updatedAt))
    .limit(1);
  const [thinking] = await db
    .select()
    .from(brainstormSessions)
    .where(eq(brainstormSessions.userId, userId))
    .orderBy(desc(brainstormSessions.updatedAt))
    .limit(1);
  const [building] = await db
    .select()
    .from(forgeProjects)
    .where(eq(forgeProjects.userId, userId))
    .orderBy(desc(forgeProjects.updatedAt))
    .limit(1);
  const projects = await db
    .select()
    .from(forgeProjects)
    .where(eq(forgeProjects.userId, userId))
    .orderBy(desc(forgeProjects.updatedAt))
    .limit(6);
  const activeGoals = await db
    .select()
    .from(goals)
    .where(and(eq(goals.userId, userId), eq(goals.status, "active")))
    .orderBy(desc(goals.updatedAt))
    .limit(5);
  const nodes = await db.select().from(knowledgeNodes).where(eq(knowledgeNodes.userId, userId));
  const needsRevision = nodes
    .filter((node) => node.needsReview || node.status === "weak")
    .sort((a, b) => a.strength - b.strength)
    .slice(0, 6);
  const dueReviews = await db
    .select()
    .from(reviewItems)
    .where(and(eq(reviewItems.userId, userId), sql`${reviewItems.dueAt} <= now()`));
  const savedIdeas = await db
    .select()
    .from(vaultItems)
    .where(eq(vaultItems.userId, userId))
    .orderBy(desc(vaultItems.updatedAt))
    .limit(6);
  const recent = await db
    .select()
    .from(events)
    .where(eq(events.userId, userId))
    .orderBy(desc(events.createdAt))
    .limit(10);
  const assessmentsList = await db
    .select()
    .from(assessments)
    .where(eq(assessments.userId, userId))
    .orderBy(desc(assessments.createdAt))
    .limit(4);

  const recommendations: { title: string; reason: string; href: string; kind: string }[] = [];
  if (dueReviews.length) {
    recommendations.push({
      title: `Review ${dueReviews.length} concept${dueReviews.length > 1 ? "s" : ""} due today`,
      reason: "Scheduled from your own performance history, not a generic list.",
      href: "/review",
      kind: "review",
    });
  }
  if (needsRevision.length) {
    recommendations.push({
      title: `Strengthen ${needsRevision[0].name}`,
      reason: `Weakest evidence in your model (strength ${needsRevision[0].strength.toFixed(2)}).`,
      href: `/absorb?topic=${encodeURIComponent(needsRevision[0].name)}`,
      kind: "learn",
    });
  }
  if (activeGoals.length) {
    recommendations.push({
      title: `Next milestone for "${activeGoals[0].title}"`,
      reason: "Your roadmap is waiting on the earliest unproven step.",
      href: "/goals",
      kind: "goal",
    });
  }
  if (projects.length) {
    recommendations.push({
      title: `Continue ${projects[0].name}`,
      reason: "Project context is restored automatically when you return.",
      href: "/forge",
      kind: "build",
    });
  }
  if (thinking && thinking.mode === "scratch") {
    recommendations.push({
      title: `Return to "${thinking.title}"`,
      reason: "A derivation is still open and your notes are saved.",
      href: "/brainstorm?mode=scratch",
      kind: "think",
    });
  }
  if (!recommendations.length) {
    recommendations.push({
      title: "Start with one honest question",
      reason: "No evidence yet — gr0tr1x will meet you where you actually are.",
      href: "/absorb",
      kind: "learn",
    });
  }

  return {
    continueLearning: learning ?? null,
    continueThinking: thinking ?? null,
    continueBuilding: building ?? null,
    goals: activeGoals,
    projects,
    needsRevision,
    dueReviews: dueReviews.length,
    savedIdeas,
    recent,
    assessments: assessmentsList,
    recommendations,
    stats: {
      concepts: nodes.length,
      strong: nodes.filter((node) => node.status === "strong").length,
      known: nodes.filter((node) => node.status === "known").length,
      weak: nodes.filter((node) => node.status === "weak").length,
    },
  };
}

export async function portfolio(userId: string) {
  const nodes = await db.select().from(knowledgeNodes).where(eq(knowledgeNodes.userId, userId));
  const evidenceRows = await db.select().from(evidence).where(eq(evidence.userId, userId));
  const projects = await db.select().from(forgeProjects).where(eq(forgeProjects.userId, userId));
  const assessed = await db.select().from(assessments).where(eq(assessments.userId, userId));
  const reviews = await db.select().from(reviewItems).where(eq(reviewItems.userId, userId));

  const domains = new Map<string, NodeShape[]>();
  for (const node of nodes) {
    const list = domains.get(node.domain) ?? [];
    list.push(node);
    domains.set(node.domain, list);
  }

  const records = [...domains.entries()].map(([domain, list]) => {
    const demonstrated = list.filter((node) => node.status === "strong" || node.status === "known");
    const developing = list.filter((node) => node.status === "learning");
    const weak = list.filter((node) => node.status === "weak");
    const domainEvidence = evidenceRows.filter((row) => row.domain === domain);
    const independent = domainEvidence.filter((row) => row.source === "assessment" || row.source === "transfer");
    const statements: { statement: string; source: string; refId: string }[] = [];
    for (const node of demonstrated.slice(0, 5)) {
      statements.push({
        statement: `Demonstrated understanding of ${node.name} (strength ${node.strength.toFixed(2)})`,
        source: node.status === "strong" ? "Independent evidence" : "Session evidence",
        refId: node.id,
      });
    }
    for (const project of projects.filter((p) => overlap(p.goal + p.name, domain) > 0.1).slice(0, 3)) {
      statements.push({ statement: `Built project: ${project.name}`, source: "Project", refId: project.id });
    }
    for (const assessment of assessed.filter((a) => overlap(a.subject, domain) > 0.2).slice(0, 2)) {
      statements.push({
        statement: `Assessment: ${assessment.title} (score ${assessment.score ?? 0})`,
        source: assessment.mode === "independent" ? "Independent assessment" : "Assisted assessment",
        refId: assessment.id,
      });
    }
    const level = independent.length
      ? "independently demonstrated"
      : demonstrated.length
        ? "demonstrated with support"
        : developing.length
          ? "developing"
          : "not yet evidenced";
    return {
      domain,
      level,
      concepts: list.length,
      statements,
      gaps: weak.slice(0, 4).map((node) => node.name),
      next: developing.slice(0, 3).map((node) => node.name),
    };
  });

  return {
    records,
    totals: {
      concepts: nodes.length,
      evidence: evidenceRows.length,
      projects: projects.length,
      assessments: assessed.length,
      reviews: reviews.length,
    },
  };
}

export async function exportUserData(userId: string) {
  const [absorb, think, forge, vault, assesses, missionRows, review, nodes, ev, mistakes, runs, goalRows, debateRows, ownedAgents] = await Promise.all([
    db.select().from(absorbSessions).where(eq(absorbSessions.userId, userId)),
    db.select().from(brainstormSessions).where(eq(brainstormSessions.userId, userId)),
    db.select().from(forgeProjects).where(eq(forgeProjects.userId, userId)),
    db.select().from(vaultItems).where(eq(vaultItems.userId, userId)),
    db.select().from(assessments).where(eq(assessments.userId, userId)),
    db.select().from(events).where(eq(events.userId, userId)),
    db.select().from(reviewItems).where(eq(reviewItems.userId, userId)),
    db.select().from(knowledgeNodes).where(eq(knowledgeNodes.userId, userId)),
    db.select().from(evidence).where(eq(evidence.userId, userId)),
    db.select().from(misconceptions).where(eq(misconceptions.userId, userId)),
    db.select().from(agentRuns).where(eq(agentRuns.userId, userId)),
    db.select().from(goals).where(eq(goals.userId, userId)),
    db.select().from(debates).where(eq(debates.userId, userId)),
    db.select().from(personalAgents).where(eq(personalAgents.userId, userId)),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    absorb,
    brainstorm: think,
    forge,
    vault,
    assessments: assesses,
    goals: goalRows,
    review,
    knowledge: nodes,
    evidence: ev,
    misconceptions: mistakes,
    agentRuns: runs,
    events: missionRows,
    debates: debateRows,
    personalAgents: ownedAgents,
  };
}

export async function purgeUserData(userId: string) {
  await db.delete(debates).where(eq(debates.userId, userId));
  await db.delete(personalAgents).where(eq(personalAgents.userId, userId));
  await db.delete(events).where(eq(events.userId, userId));
  await db.delete(agentRuns).where(eq(agentRuns.userId, userId));
  await db.delete(simulations).where(eq(simulations.userId, userId));
  await db.delete(transferChallenges).where(eq(transferChallenges.userId, userId));
  await db.delete(reviewItems).where(eq(reviewItems.userId, userId));
  await db.delete(evidence).where(eq(evidence.userId, userId));
  await db.delete(misconceptions).where(eq(misconceptions.userId, userId));
  await db.delete(knowledgeEdges).where(eq(knowledgeEdges.userId, userId));
  await db.delete(knowledgeNodes).where(eq(knowledgeNodes.userId, userId));
  await db.delete(assessments).where(eq(assessments.userId, userId));
  await db.delete(missions).where(eq(missions.userId, userId));
  await db.delete(vaultItems).where(eq(vaultItems.userId, userId));
  await db.delete(forgeProjects).where(eq(forgeProjects.userId, userId));
  await db.delete(brainstormSessions).where(eq(brainstormSessions.userId, userId));
  await db.delete(absorbSessions).where(eq(absorbSessions.userId, userId));
  await db.delete(goals).where(eq(goals.userId, userId));
  await db.delete(preferences).where(eq(preferences.userId, userId));
}
