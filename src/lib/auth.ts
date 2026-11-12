import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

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
  // Cookie setting now handled by API route
}

export async function destroySession(): Promise<void> {
  // Cookie clearing now handled by API route
}

export async function currentUser(): Promise<typeof users.$inferSelect | null> {
  // Use API route instead of direct cookies access
  try {
    const res = await fetch("/api/auth", {
      credentials: "include",
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.user ?? null;
  } catch {
    return null;
  }
}

export async function ensureGuestUser(): Promise<typeof users.$inferSelect | null> {
  try {
    const res = await fetch("/api/auth?action=guest", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.user ?? null;
  } catch {
    return null;
  }
}

export function isGuestAccount(user: { email: string } | null | undefined): boolean {
  return Boolean(user?.email?.endsWith("@local.test"));
}

/**
 * Returns (creating on first use) a stable guest identity so the workspace can
 * run without any sign-in. Used by the API routes in open mode; no session
 * cookie is required — every request resolves the same guest user by email.
 */
export async function getOrCreateGuestUser(): Promise<typeof users.$inferSelect | null> {
  try {
    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.email, "guest@local.test"))
      .limit(1);
    if (existing) return existing;
    const [created] = await db
      .insert(users)
      .values({
        email: "guest@local.test",
        passwordHash: hashPassword(randomBytes(16).toString("hex")),
        displayName: "Guest",
        lens: "general",
        plan: "free",
      })
      .returning();
    return created;
  } catch {
    return null;
  }
}