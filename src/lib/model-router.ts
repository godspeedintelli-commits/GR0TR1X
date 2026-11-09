import { eq } from "drizzle-orm";
import { db } from "@/db";
import { aiProviders, preferences } from "@/db/schema";
import { getRequestContext } from "@/lib/request-context";
import { decryptSecret, maskKey, redact } from "@/lib/secret-vault";
import { MODEL_PURPOSES, presetFor, requestJson, type Purpose } from "@/lib/providers";
import type { AiResult, TaskKind } from "@/lib/ai";

/**
 * Chooses which model actually answers a request. Order for a purpose:
 *   explicit agent override → saved route → default provider → saved fallbacks →
 *   other enabled providers → environment OpenAI → environment Anthropic.
 * gr0tr1x's own local engine is the final, clearly-labelled fallback in ai.ts.
 */

export type RouteCandidate = {
  kind: "provider" | "env-openai" | "env-anthropic";
  origin: string;
  label: string;
  providerId?: string;
  baseUrl?: string;
  apiKey?: string;
  model: string;
};

const TASK_PURPOSE: Record<TaskKind, Purpose> = {
  teach: "learning",
  think: "general",
  mentor: "reasoning",
  challenge: "reasoning",
  code: "coding",
  review: "learning",
  assess: "reasoning",
  plan: "reasoning",
  research: "research",
  grade: "reasoning",
  synthesize: "general",
};

export function taskPurpose(task: TaskKind): Purpose {
  return TASK_PURPOSE[task] ?? "general";
}

export function envProvidersAvailable() {
  return {
    openai: Boolean(process.env.OPENAI_API_KEY),
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
  };
}

function envCandidates(prefer?: "openai" | "anthropic"): RouteCandidate[] {
  const env = envProvidersAvailable();
  const models = {
    openai: { fast: process.env.OPENAI_MODEL_FAST ?? "gpt-4o-mini", strong: process.env.OPENAI_MODEL_STRONG ?? "gpt-4o" },
    anthropic: { fast: process.env.ANTHROPIC_MODEL_FAST ?? "claude-haiku-4-5", strong: process.env.ANTHROPIC_MODEL_STRONG ?? "claude-sonnet-5" },
  };
  const out: RouteCandidate[] = [];
  const push = (name: "openai" | "anthropic") => {
    if (!env[name]) return;
    out.push({ kind: `env-${name}`, origin: `environment:${name}`, label: `${name === "openai" ? "OpenAI" : "Anthropic"} (server env)`, model: "" });
    void models;
  };
  if (prefer) push(prefer); else { push("openai"); push("anthropic"); }
  return out;
}

type UsableRow = { id: string; label: string; baseUrl: string; apiKey: string; defaultModel: string; models: { id: string }[]; enabled: boolean };

async function usableRows(userId: string): Promise<UsableRow[]> {
  const rows = await db.select().from(aiProviders).where(eq(aiProviders.userId, userId));
  const out: UsableRow[] = [];
  for (const row of rows) {
    if (!row.enabled) continue;
    const apiKey = decryptSecret(row.keyCipher);
    if (!apiKey) continue;
    out.push({ id: row.id, label: row.name, baseUrl: row.baseUrl, apiKey, defaultModel: row.defaultModel, models: row.models ?? [], enabled: row.enabled });
  }
  return out;
}

function toCandidate(row: UsableRow | undefined, model: string): RouteCandidate | null {
  if (!row?.label) return null; // configured provider was deleted or disabled
  const chosen = model.trim() || row.defaultModel.trim() || row.models[0]?.id || "";
  if (!chosen) return null; // no model to call — skip rather than guess
  return { kind: "provider", origin: `provider:${row.id}`, label: `${row.label} · ${chosen}`, providerId: row.id, baseUrl: row.baseUrl, apiKey: row.apiKey, model: chosen };
}

export async function resolveCandidates(userId: string, purpose: Purpose, options?: {
  providerId?: string; model?: string; envProvider?: "openai" | "anthropic"; tier?: "fast" | "strong";
}): Promise<RouteCandidate[]> {
  const rows = await usableRows(userId);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const [prefs] = await db.select().from(preferences).where(eq(preferences.userId, userId)).limit(1);
  const out: RouteCandidate[] = [];
  const seen = new Set<string>();
  const add = (candidate: RouteCandidate | null) => {
    if (!candidate) return;
    const key = candidate.kind === "provider" ? `${candidate.providerId}:${candidate.model}` : `${candidate.kind}:${candidate.model}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(candidate);
  };

  // 1. An agent's own configured provider (Agent Studio) wins.
  if (options?.providerId) add(toCandidate(byId.get(options.providerId), options.model ?? ""));
  // 2. An agent pinned to a server-environment provider keeps its exact model.
  if (options?.envProvider) add({ kind: `env-${options.envProvider}`, origin: `environment:${options.envProvider}`, label: "", model: options.model ?? "" });
  if (out.length) return out;

  // 3. Saved per-purpose route.
  const route = prefs?.modelRoutes?.[purpose];
  if (route?.providerId) add(toCandidate(byId.get(route.providerId), route.model ?? ""));
  // 4. Default provider, honouring an explicit model request for this purpose.
  if (prefs?.defaultProviderId) add(toCandidate(byId.get(prefs.defaultProviderId), route?.model ?? ""));
  // 5. User-ordered fallback providers.
  for (const id of prefs?.providerFallbacks ?? []) if (byId.has(id)) add(toCandidate(byId.get(id)!, route?.model ?? ""));
  // 6. Any other enabled provider, in most-recently-used order.
  for (const row of rows) add(toCandidate(row, ""));
  // 7. Server environment providers (existing integrations preserved).
  for (const candidate of envCandidates()) {
    const model = await envModel(candidate.origin.split(":")[1] as "openai" | "anthropic", options?.tier ?? (purpose === "general" || purpose === "learning" ? "fast" : "strong"));
    add({ ...candidate, model });
  }
  return out;
}

async function envModel(name: "openai" | "anthropic", tier: "fast" | "strong") {
  const map = {
    openai: { fast: process.env.OPENAI_MODEL_FAST ?? "gpt-4o-mini", strong: process.env.OPENAI_MODEL_STRONG ?? "gpt-4o" },
    anthropic: { fast: process.env.ANTHROPIC_MODEL_FAST ?? "claude-haiku-4-5", strong: process.env.ANTHROPIC_MODEL_STRONG ?? "claude-sonnet-5" },
  } as const;
  return map[name][tier];
}

/** Real OpenAI-compatible chat completion used by all connected providers. */
export async function callProvider(candidate: RouteCandidate, system: string, input: string, maxTokens?: number): Promise<AiResult | null> {
  if (candidate.kind !== "provider" || !candidate.baseUrl || !candidate.apiKey || !candidate.model) return null;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (/openrouter\.ai/i.test(candidate.baseUrl)) { headers["HTTP-Referer"] = "https://gr0tr1x.app"; headers["X-Title"] = "gr0tr1x"; }
  try {
    const body = await requestJson(`${candidate.baseUrl}/chat/completions`, candidate.apiKey, {
      method: "POST",
      headers,
      body: JSON.stringify({ model: candidate.model, messages: [{ role: "system", content: system }, { role: "user", content: input }], max_tokens: maxTokens ?? 1400, temperature: 0.6 }),
    }, 60000);
    const choice = (body as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0];
    const raw = choice?.message?.content;
    const text = Array.isArray(raw)
      ? raw.map((part) => (typeof part === "object" && part && "text" in part ? String((part as { text: unknown }).text) : "")).join("")
      : typeof raw === "string" ? raw : "";
    if (!text.trim()) return null;
    return { text: text.trim(), provider: `provider:${candidate.label.split(" · ")[0]}`, model: candidate.model, fallback: false };
  } catch (reason) {
    console.error("provider call failed", redact(reason instanceof Error ? reason.message : "unknown", [candidate.apiKey, maskKey("x")]));
    return null;
  }
}

export async function candidatesForTask(task: TaskKind, options?: { providerId?: string; model?: string; envProvider?: "openai" | "anthropic"; tier?: "fast" | "strong"; purpose?: Purpose; skipUserProviders?: boolean }) {
  const context = getRequestContext();
  const purpose = options?.purpose ?? taskPurpose(task);
  if (!context?.userId) {
    // No HTTP context (scripts, tests): keep the previous environment-only behaviour.
    if (options?.envProvider) return [{ kind: `env-${options.envProvider}`, origin: `environment:${options.envProvider}`, label: "", model: options.model ?? "" } as RouteCandidate];
    const tier = options?.tier ?? (purpose === "general" || purpose === "learning" ? "fast" : "strong");
    const out: RouteCandidate[] = [];
    for (const candidate of envCandidates()) out.push({ ...candidate, model: await envModel(candidate.origin.split(":")[1] as "openai" | "anthropic", tier) });
    return out;
  }
  return resolveCandidates(context.userId, purpose, options);
}

/* ------------------------------ settings view ----------------------------- */

/** Explains, per purpose, exactly which provider and model would be called. */
export async function routingPreview(userId: string) {
  const rows = await usableRows(userId);
  const all = await db.select().from(aiProviders).where(eq(aiProviders.userId, userId));
  const [prefs] = await db.select().from(preferences).where(eq(preferences.userId, userId)).limit(1);
  const purposes = [];
  for (const purpose of MODEL_PURPOSES) {
    const chain = await resolveCandidates(userId, purpose.id as Purpose);
    const route = prefs?.modelRoutes?.[purpose.id];
    purposes.push({
      id: purpose.id,
      label: purpose.label,
      description: purpose.description,
      providerId: route?.providerId ?? "",
      model: route?.model ?? "",
      primary: chain[0] ? describe(chain[0]) : null,
      fallbacks: chain.slice(1).map(describe),
      usingEnvironment: !chain[0] || chain[0].kind !== "provider",
    });
  }
  return {
    purposes,
    defaultProviderId: prefs?.defaultProviderId ?? "",
    providerFallbacks: prefs?.providerFallbacks ?? [],
    configured: all.length,
    usable: rows.length,
    env: envProvidersAvailable(),
    note: "Local gr0tr1x scaffolds are used only when no provider answers, and every such reply is labelled as local.",
  };
}

function describe(candidate: RouteCandidate) {
  if (candidate.kind === "provider") return `${candidate.label}`;
  return candidate.model ? `${candidate.origin.replace("environment:", "")} · ${candidate.model}` : candidate.origin;
}

export function providerKindLabel(preset: string, baseUrl: string) {
  const found = presetFor(preset);
  if (found && found.id !== "custom") return found.name;
  try { return new URL(baseUrl).hostname; } catch { return "custom endpoint"; }
}

/** Only used by the Settings UI to confirm what the browser can see. */
export function securitySummary(prefs: { defaultProviderId: string | null }, masked: string[]) {
  return { defaultProviderId: prefs.defaultProviderId ?? "", keyHints: masked, transport: "server-side only", algorithm: "AES-256-GCM" };
}

export { MODEL_PURPOSES, maskKey };
export type { Purpose };
