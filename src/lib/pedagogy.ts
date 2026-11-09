import { and, eq, lte } from "drizzle-orm";
import { db } from "@/db";
import { evidence, reviewItems } from "@/db/schema";

export type ReviewResult = "again" | "hard" | "good" | "easy";

export const REVIEW_FORMATS = ["recall", "explain", "apply", "contrast"] as const;

export type ReviewFormat = (typeof REVIEW_FORMATS)[number];

export const FORMAT_PROMPTS: Record<ReviewFormat, (concept: string, domain: string) => string> = {
  recall: (concept, domain) =>
    `Without looking anything up, write down everything you remember about ${concept} (${domain}). Include definitions, mechanisms, and any example you can rebuild.`,
  explain: (concept, domain) =>
    `Explain ${concept} to someone with no background in ${domain}, as if teaching them step by step. Then state one thing your explanation assumes without saying.`,
  apply: (concept, domain) =>
    `Describe a concrete situation in ${domain} where ${concept} is the key to solving a real problem, and walk through how you would use it.`,
  contrast: (concept, domain) =>
    `Explain ${concept} and one closely related idea that it is often confused with. What distinguishes them, and what would break if you mixed them up?`,
};

export function pickFormat(reps: number, lapses: number): ReviewFormat {
  if (lapses > 0 && reps % 4 === 0) return "explain";
  if (reps % 4 === 3) return "apply";
  if (reps % 4 === 2) return "contrast";
  return "recall";
}

export function scheduleNext(
  current: { reps: number; lapses: number; ease: number; intervalDays: number },
  result: ReviewResult,
): { reps: number; lapses: number; ease: number; intervalDays: number; dueAt: Date } {
  let { reps, lapses, ease, intervalDays } = current;
  reps += 1;
  if (result === "again") {
    lapses += 1;
    ease = Math.max(1.3, ease - 0.2);
    intervalDays = 1;
  } else if (result === "hard") {
    ease = Math.max(1.3, ease - 0.15);
    intervalDays = Math.max(1, intervalDays * 1.2);
  } else if (result === "good") {
    intervalDays = reps === 1 ? 1 : reps === 2 ? 3 : intervalDays * ease;
  } else {
    ease = Math.min(2.8, ease + 0.15);
    intervalDays = reps === 1 ? 2 : intervalDays * ease * 1.3;
  }
  const dueAt = new Date(Date.now() + Math.round(intervalDays * 86_400_000));
  return { reps, lapses, ease, intervalDays, dueAt };
}

export async function ensureReviewItem(userId: string, concept: string, domain: string) {
  const existing = await db
    .select()
    .from(reviewItems)
    .where(and(eq(reviewItems.userId, userId), eq(reviewItems.concept, concept)))
    .limit(1);
  if (existing[0]) return existing[0];
  const [created] = await db
    .insert(reviewItems)
    .values({
      userId,
      concept,
      domain,
      formats: [...REVIEW_FORMATS],
      reps: 0,
      lapses: 0,
      ease: 2.5,
      intervalDays: 1,
      dueAt: new Date(),
    })
    .returning();
  return created;
}

export async function dueReviewItems(userId: string) {
  return db
    .select()
    .from(reviewItems)
    .where(and(eq(reviewItems.userId, userId), lte(reviewItems.dueAt, new Date())))
    .orderBy(reviewItems.dueAt);
}

export async function recordReviewOutcome(userId: string, itemId: string, result: ReviewResult) {
  const [item] = await db.select().from(reviewItems).where(and(eq(reviewItems.id, itemId), eq(reviewItems.userId, userId))).limit(1);
  if (!item) return null;
  const next = scheduleNext(item, result);
  const [updated] = await db
    .update(reviewItems)
    .set({
      reps: next.reps,
      lapses: next.lapses,
      ease: next.ease,
      intervalDays: next.intervalDays,
      dueAt: next.dueAt,
      lastResult: result,
      updatedAt: new Date(),
    })
    .where(eq(reviewItems.id, itemId))
    .returning();
  await db.insert(evidence).values({
    userId,
    source: "review",
    concept: item.concept,
    domain: item.domain,
    kind: "recall",
    correct: result === "good" || result === "easy",
    note: `review:${result}`,
  });
  return updated;
}
