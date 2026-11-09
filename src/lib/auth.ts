import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { authSessions, preferences, users } from "@/db/schema";

const COOKIE = "gr0tr1x_session";
const GUEST_COOKIE = "gr0tr1x_guest";
const SESSION_DAYS = 30;

/**
 * Open mode lets anyone use gr0tr1x without creating an account. Each browser
 * gets its own stable guest identity so workspaces stay isolated per tester.
 * Set OPEN_MODE=0 to require sign-in again.
 */
export const OPEN_MODE = process.env.OPEN_MODE !== "0";

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(":");
  if (!salt || !key) return false;
  const derived = scryptSync(password, salt, 64);
  const expected = Buffer.from(key, "hex");
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("hex");
  await db.insert(authSessions).values({
    token,
    userId,
    expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
  });
  const store = await cookies();
  store.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86_400,
    secure: process.env.NODE_ENV === "production",
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (token) await db.delete(authSessions).where(eq(authSessions.token, token));
  store.delete(COOKIE);
}

export async function currentUser() {
  const store = await cookies();
  const token = store.get(COOKIE)?.value;
  if (!token) return null;
  const rows = await db
    .select({ user: users, expiresAt: authSessions.expiresAt })
    .from(authSessions)
    .innerJoin(users, eq(users.id, authSessions.userId))
    .where(and(eq(authSessions.token, token), gt(authSessions.expiresAt, new Date())))
    .limit(1);
  return rows[0]?.user ?? null;
}

export async function ensureGuestUser(): Promise<typeof users.$inferSelect | null> {
  if (!OPEN_MODE) return null;
  const store = await cookies();
  let token = store.get(GUEST_COOKIE)?.value;
  if (!token) {
    token = randomBytes(16).toString("hex");
    store.set(GUEST_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  const fingerprint = createHash("sha256").update(token).digest("hex").slice(0, 16);
  const email = `guest-${fingerprint}@local.test`;
  const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing[0]) {
    await createSession(existing[0].id);
    return existing[0];
  }
  const [created] = await db
    .insert(users)
    .values({
      email,
      passwordHash: hashPassword(randomBytes(24).toString("hex")),
      displayName: "Guest Learner",
      lens: "general",
    })
    .returning();
  await db.insert(preferences).values({ userId: created.id }).onConflictDoNothing();
  await createSession(created.id);
  return created;
}

export function isGuestAccount(user: { email: string } | null | undefined): boolean {
  return Boolean(user?.email?.endsWith("@local.test"));
}
