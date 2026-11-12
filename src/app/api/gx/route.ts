import { NextRequest, NextResponse } from "next/server";
import { currentUser, getOrCreateGuestUser } from "@/lib/auth";
import { dispatch, HttpError } from "@/lib/api/handlers";
import { runWithRequestContext } from "@/lib/request-context";

export const dynamic = "force-dynamic";

async function handle(request: NextRequest) {
  const user = (await currentUser()) ?? (await getOrCreateGuestUser());
  if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });

  const url = new URL(request.url);
  const resource = url.searchParams.get("resource") ?? "";
  const action = url.searchParams.get("action") ?? "";
  const id = url.searchParams.get("id") ?? "";

  let body: Record<string, unknown> = {};
  if (request.method !== "GET" && request.method !== "DELETE") {
    const parsed = await request.json().catch(() => ({}));
    if (parsed && typeof parsed === "object") body = parsed as Record<string, unknown>;
  }

  try {
    const data = await runWithRequestContext({ userId: user.id, plan: user.plan, resource }, () =>
      dispatch({ user, resource, action, id, body, query: url.searchParams, method: request.method }),
    );
    return NextResponse.json(data ?? { ok: true });
  } catch (error) {
    if (error instanceof HttpError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("gr0tr1x handler failed", error);
    return NextResponse.json({ error: "Something went wrong handling that request." }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}

export async function PATCH(request: NextRequest) {
  return handle(request);
}

export async function DELETE(request: NextRequest) {
  return handle(request);
}
