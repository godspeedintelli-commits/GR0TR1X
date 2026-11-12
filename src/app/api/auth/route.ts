import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { preferences, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import { OPEN_MODE, createSession, currentUser, destroySession, getOrCreateGuestUser, hashPassword, verifyPassword } from "@/lib/auth";

export const dynamic = "force-dynamic";

const credentials = z.object({
  email: z.string().email().max(160),
  password: z.string().min(8).max(200),
  displayName: z.string().min(1).max(60).optional(),
});

export async function GET() {
  const user = (await currentUser()) ?? (await getOrCreateGuestUser());
  if (!user) return NextResponse.json({ user: null, openMode: OPEN_MODE });
  const prefs = await db.select().from(preferences).where(eq(preferences.userId, user.id)).limit(1);
  return NextResponse.json({ user, preferences: prefs[0] ?? null, openMode: OPEN_MODE, loginEnabled: !OPEN_MODE });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const action = typeof body.action === "string" ? body.action : "";

  if (action === "logout") {
    await destroySession();
    return NextResponse.json({ ok: true });
  }

  if (action === "guest") {
    const guest = await getOrCreateGuestUser();
    return NextResponse.json({ user: guest });
  }

  if (OPEN_MODE) {
    return NextResponse.json({ error: "Sign-in is dormant while gr0tr1x runs in open mode. Every browser already has its own saved workspace.", status: "login-dormant" }, { status: 423 });
  }

  const parsed = credentials.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a valid email and a password of at least 8 characters." }, { status: 400 });
  }
  const { email, password, displayName } = parsed.data;
  const normalized = email.toLowerCase().trim();

  if (action === "register") {
    const existing = await db.select().from(users).where(eq(users.email, normalized)).limit(1);
    if (existing[0]) return NextResponse.json({ error: "That email already has an account." }, { status: 409 });
    const [user] = await db
      .insert(users)
      .values({
        email: normalized,
        passwordHash: hashPassword(password),
        displayName: displayName?.trim() || normalized.split("@")[0] || "Learner",
        lens: "general",
      })
      .returning();
    await db.insert(preferences).values({ userId: user.id }).onConflictDoNothing();
    await createSession(user.id);
    return NextResponse.json({ user }, { status: 201 });
  }

  const existing = await db.select().from(users).where(eq(users.email, normalized)).limit(1);
  const user = existing[0];
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return NextResponse.json({ error: "Those credentials do not match an account." }, { status: 401 });
  }
  await createSession(user.id);
  return NextResponse.json({ user });
}

export async function DELETE() {
  await destroySession();
  return NextResponse.json({ ok: true });
}
