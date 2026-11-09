import { and, desc, eq } from "drizzle-orm";
import { lookup } from "node:dns/promises";
import { z } from "zod";
import { db } from "@/db";
import { aiProviders, preferences } from "@/db/schema";
import type { ProviderModel } from "@/lib/providers-types";
import { decryptSecret, encryptSecret, keyMaterial, maskKey, redact } from "@/lib/secret-vault";

export class ProviderError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = "ProviderError"; }
}

export type { ProviderModel } from "@/lib/providers-types";

export type ProviderRecord = typeof aiProviders.$inferSelect;
export type ProviderView = {
  id: string; name: string; preset: string; baseUrl: string; hasKey: boolean; keyHint: string;
  status: string; lastError: string; lastTestAt: string | null; latencyMs: number; enabled: boolean;
  defaultModel: string; models: ProviderModel[]; modelsSource: string; isDefault: boolean;
  freeTier: { label: string; detail: string; verified: boolean } | null;
  createdAt: string; updatedAt: string;
};

export type Purpose = "general" | "reasoning" | "learning" | "coding" | "research" | "simulation" | "debate";

export const MODEL_PURPOSES: { id: Purpose; label: string; description: string }[] = [
  { id: "general", label: "General conversation", description: "Everyday answers, summaries and explanations." },
  { id: "reasoning", label: "Complex reasoning", description: "Derivations, sparring, judgments and multi-step analysis." },
  { id: "learning", label: "Learning & tutoring", description: "Absorb lessons, guided learning and Learn Intuitively." },
  { id: "coding", label: "Coding", description: "Forge projects, architecture and code review." },
  { id: "research", label: "Research", description: "Evidence framing, sources and verification design." },
  { id: "simulation", label: "Simulation agents", description: "The Simulation Studio agent team." },
  { id: "debate", label: "Debate agents", description: "Debates inside Absorb, Brainstorm and Forge, including the Judge." },
];

/**
 * Static product knowledge, not live pricing. `verified: false` is deliberate:
 * provider free-tier policies change and gr0tr1x does not verify them per request.
 */
export const PROVIDER_PRESETS = [
  {
    id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1", supportsDiscovery: true,
    freeTier: { label: "Free tier advertised", detail: "Groq publishes a free developer tier with rate and token limits. Quotas change—check your Groq console before relying on it.", verified: false },
  },
  {
    id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", supportsDiscovery: true,
    freeTier: { label: "Usage-priced; some zero-cost models", detail: "OpenRouter is generally pay-per-use. Some models are listed at zero cost with their own limits; treat that as provider policy, not unlimited free usage.", verified: false },
  },
  {
    id: "nvidia", name: "NVIDIA NIM", baseUrl: "https://integrate.api.nvidia.com/v1", supportsDiscovery: true,
    freeTier: { label: "Free credits advertised", detail: "NVIDIA advertises evaluation credits on a free tier with rate limits. Credit amounts and expiry are set by NVIDIA.", verified: false },
  },
  {
    id: "custom", name: "Custom provider", baseUrl: "", supportsDiscovery: false,
    freeTier: { label: "Unknown", detail: "Capability and pricing depend on the endpoint you connect. gr0tr1x only reports what the endpoint itself returns.", verified: false },
  },
] as const;

export function presetFor(id: string) { return PROVIDER_PRESETS.find((entry) => entry.id === id) ?? null; }

/* --------------------------- base URL safety ------------------------------ */

const PRIVATE_V4 = [/^0\./, /^10\./, /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./, /^192\.0\.0\./, /^192\.0\.2\./, /^192\.168\./, /^198\.1[89]\./, /^198\.51\.100\./, /^203\.0\.113\./, /^240\./];
function isPrivateAddress(address: string): boolean {
  const ip = address.trim();
  if (!ip) return false;
  if (ip.includes(":")) {
    const lower = ip.toLowerCase().replace(/^\[|\]$/g, "");
    if (lower === "::" || lower === "::1" || lower.startsWith("fe80") || lower.startsWith("fc") || lower.startsWith("fd")) return true;
    const mapped = /::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped) return isPrivateAddress(mapped[1]);
    return false;
  }
  return PRIVATE_V4.some((pattern) => pattern.test(ip));
}

export function allowPrivateHosts() { return process.env.ALLOW_PRIVATE_PROVIDER_HOSTS === "1"; }

export async function normalizeBaseUrl(raw: string): Promise<string> {
  const value = String(raw ?? "").trim();
  let url: URL;
  try { url = new URL(value); } catch { throw new ProviderError(400, "Enter a full base URL, for example https://api.groq.com/openai/v1"); }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new ProviderError(400, "Provider endpoints must use http or https.");
  if (url.username || url.password) throw new ProviderError(400, "Put credentials in the API key field, not in the URL.");
  if (url.search || url.hash) throw new ProviderError(400, "The base URL cannot include a query string or fragment.");
  if (url.port && url.port !== "443" && url.port !== "80") throw new ProviderError(400, "Only default ports (80/443) are allowed on provider endpoints.");
  if (url.protocol === "http:") throw new ProviderError(400, "Use https:// for provider endpoints so your API key is not sent in clear text.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!allowPrivateHosts()) {
    if (/^(localhost|.*\.(local|internal|localdomain)|metadata\.google|nvidia\.local)$/i.test(host)) throw new ProviderError(400, "Local, .local and cloud-metadata hostnames are blocked. Point gr0tr1x at a public provider endpoint.");
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      if (isPrivateAddress(host)) throw new ProviderError(400, "Private or internal IP addresses are blocked as provider endpoints.");
    } else {
      try {
        const answers = await lookup(host, { all: true });
        if (answers.some((answer) => isPrivateAddress(answer.address))) throw new ProviderError(400, "That hostname resolves to a private or internal address, which gr0tr1x blocks for outbound provider calls.");
      } catch (reason) {
        if (reason instanceof ProviderError) throw reason;
        // DNS failure is not a security failure here; the connection test surfaces it.
      }
    }
  }
  return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, "")}`;
}

/* ------------------------------- discovery -------------------------------- */

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

export function normalizeModels(payload: unknown): ProviderModel[] {
  const raw = Array.isArray(payload) ? payload : Array.isArray((payload as { data?: unknown })?.data) ? (payload as { data: unknown[] }).data : [];
  const seen = new Set<string>();
  const out: ProviderModel[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const id = typeof item.id === "string" ? item.id : typeof item.model === "string" ? item.model : typeof item.name === "string" ? item.name : "";
    // IDs are used in list keys and request bodies, so reject anything malformed.
    if (!id || id.length > 140 || !/^[A-Za-z0-9._:/+\-]+$/.test(id.trim()) || seen.has(id)) continue;
    seen.add(id);
    const pricing = item.pricing && typeof item.pricing === "object" ? item.pricing as Record<string, unknown> : null;
    const reported = {
      prompt: typeof pricing?.prompt === "string" ? pricing.prompt : undefined,
      completion: typeof pricing?.completion === "string" ? pricing.completion : undefined,
      currency: pricing ? "USD per token (as reported)" : undefined,
    };
    out.push({
      id,
      label: typeof item.name === "string" && item.name && item.name !== id ? item.name.slice(0, 80) : id,
      contextLength: asNumber(item.context_length ?? item.context_window ?? item.max_model_len ?? item.effective_max_context_length),
      pricing: reported.prompt || reported.completion ? reported : null,
      source: "discovered",
      reportedAt: new Date().toISOString(),
    });
    if (out.length >= 300) break;
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}

export async function requestJson(url: string, apiKey: string, init?: RequestInit, timeoutMs = 20000) {
  const secrets = [apiKey];
  try {
    const response = await fetch(url, {
      ...init,
      headers: { ...(init?.headers ?? {}), ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    const text = await response.text();
    let body: unknown = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text } }
    if (!response.ok) {
      const api = body && typeof body === "object" ? (body as { error?: { message?: string }; message?: string }) : null;
      const detail = api?.error?.message || api?.message || `HTTP ${response.status}`;
      throw new ProviderError(502, redact(`${response.status === 401 || response.status === 403 ? "The provider rejected the API key. " : ""}${detail}`, secrets));
    }
    return body;
  } catch (reason) {
    if (reason instanceof ProviderError) throw reason;
    const message = reason instanceof Error ? (reason.name === "TimeoutError" ? "The provider did not respond in time." : reason.message) : "Unknown transport error";
    throw new ProviderError(502, redact(`Could not reach this endpoint: ${message}`, secrets));
  }
}

export async function discoverModels(baseUrl: string, apiKey: string): Promise<ProviderModel[]> {
  const payload = await requestJson(`${baseUrl}/models`, apiKey, { method: "GET" }, 15000);
  const models = normalizeModels(payload);
  if (!models.length) throw new ProviderError(422, "The endpoint responded but reported no models. Add a model ID manually below.");
  return models;
}

/* ------------------------------ persistence ------------------------------- */

const idField = z.string().uuid();

export const providerInputSchema = z.object({
  name: z.string().trim().min(2).max(60),
  preset: z.enum(["groq", "openrouter", "nvidia", "custom"]).default("custom"),
  baseUrl: z.string().trim().max(300).default(""),
  apiKey: z.string().trim().max(400).optional(),
  defaultModel: z.string().trim().max(140).default(""),
  enabled: z.boolean().default(true),
});

async function loadOwn(userId: string, id: string): Promise<ProviderRecord> {
  if (!idField.safeParse(id).success) throw new ProviderError(400, "Choose a valid provider.");
  const [row] = await db.select().from(aiProviders).where(and(eq(aiProviders.id, id), eq(aiProviders.userId, userId))).limit(1);
  if (!row) throw new ProviderError(404, "Provider not found in your workspace.");
  return row;
}

export async function listProviders(userId: string): Promise<ProviderView[]> {
  const rows = await db.select().from(aiProviders).where(eq(aiProviders.userId, userId)).orderBy(desc(aiProviders.updatedAt));
  const [prefs] = await db.select({ defaultProviderId: preferences.defaultProviderId }).from(preferences).where(eq(preferences.userId, userId)).limit(1);
  const defaultId = prefs?.defaultProviderId ?? "";
  return rows.map((row) => {
    const secret = decryptSecret(row.keyCipher);
    const preset = presetFor(row.preset);
    return {
      id: row.id, name: row.name, preset: row.preset, baseUrl: row.baseUrl,
      hasKey: Boolean(row.keyCipher) && secret !== null,
      keyHint: secret ? maskKey(secret) : row.keyCipher ? "stored but unreadable — re-enter the key" : "no key stored",
      status: row.status, lastError: row.lastError, latencyMs: row.latencyMs, enabled: row.enabled,
      lastTestAt: row.lastTestAt ? row.lastTestAt.toISOString() : null,
      defaultModel: row.defaultModel, models: row.models ?? [], modelsSource: row.modelsSource,
      isDefault: defaultId === row.id,
      freeTier: preset ? { label: preset.freeTier.label, detail: preset.freeTier.detail, verified: preset.freeTier.verified } : null,
      createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export async function createProvider(userId: string, body: unknown): Promise<ProviderView> {
  const input = providerInputSchema.safeParse(body);
  if (!input.success) throw new ProviderError(400, input.error.issues.map((issue) => issue.message).join("; "));
  const preset = presetFor(input.data.preset);
  const baseUrl = await normalizeBaseUrl(input.data.baseUrl || preset?.baseUrl || "");
  if (!baseUrl) throw new ProviderError(400, "A base URL is required for a custom provider.");
  const existing = await db.select({ id: aiProviders.id }).from(aiProviders).where(eq(aiProviders.userId, userId)).limit(1);
  const [row] = await db.insert(aiProviders).values({
    userId, name: input.data.name, preset: input.data.preset, baseUrl,
    keyCipher: input.data.apiKey ? encryptSecret(input.data.apiKey) : "",
    defaultModel: input.data.defaultModel, enabled: input.data.enabled,
  }).returning();
  if (!existing.length && input.data.apiKey) {
    await db.insert(preferences).values({ userId, defaultProviderId: row.id, updatedAt: new Date() }).onConflictDoNothing();
  }
  return (await listProviders(userId)).find((entry) => entry.id === row.id)!;
}

export async function updateProvider(userId: string, id: string, body: unknown): Promise<ProviderView> {
  const record = await loadOwn(userId, id);
  const patch = providerInputSchema.partial().safeParse(body);
  if (!patch.success) throw new ProviderError(400, patch.error.issues.map((issue) => issue.message).join("; "));
  const next: Partial<ProviderRecord> = { updatedAt: new Date() };
  if (patch.data.name !== undefined) next.name = patch.data.name;
  if (patch.data.baseUrl !== undefined || patch.data.preset !== undefined) {
    const preset = presetFor(patch.data.preset ?? record.preset);
    next.baseUrl = await normalizeBaseUrl(patch.data.baseUrl || preset?.baseUrl || record.baseUrl);
    if (patch.data.preset !== undefined) next.preset = patch.data.preset;
  }
  if (patch.data.apiKey) next.keyCipher = encryptSecret(patch.data.apiKey);
  if ((body as { removeKey?: boolean })?.removeKey) next.keyCipher = "";
  if (patch.data.defaultModel !== undefined) next.defaultModel = patch.data.defaultModel;
  if (patch.data.enabled !== undefined) next.enabled = patch.data.enabled;
  const [updated] = await db.update(aiProviders).set(next).where(eq(aiProviders.id, record.id)).returning();
  // A disabled or keyless provider cannot remain the workspace default.
  const [prefs] = await db.select({ defaultProviderId: preferences.defaultProviderId }).from(preferences).where(eq(preferences.userId, userId)).limit(1);
  if (prefs?.defaultProviderId === updated.id && (!updated.enabled || !decryptSecret(updated.keyCipher))) {
    await db.update(preferences).set({ defaultProviderId: "", updatedAt: new Date() }).where(eq(preferences.userId, userId));
  }
  return (await listProviders(userId)).find((entry) => entry.id === updated.id)!;
}

export async function deleteProvider(userId: string, id: string) {
  const record = await loadOwn(userId, id);
  await db.delete(aiProviders).where(eq(aiProviders.id, record.id));
  const [prefs] = await db.select().from(preferences).where(eq(preferences.userId, userId)).limit(1);
  if (prefs) {
    const routes = { ...(prefs.modelRoutes ?? {}) };
    let changed = false;
    for (const [purpose, route] of Object.entries(routes)) {
      if (route?.providerId === record.id) { routes[purpose as Purpose] = { providerId: "", model: "" }; changed = true; }
    }
    const fallbacks = (prefs.providerFallbacks ?? []).filter((entry) => entry !== record.id);
    if (changed || fallbacks.length !== (prefs.providerFallbacks ?? []).length || prefs.defaultProviderId === record.id) {
      await db.update(preferences).set({
        modelRoutes: routes, providerFallbacks: fallbacks,
        defaultProviderId: prefs.defaultProviderId === record.id ? "" : prefs.defaultProviderId,
        updatedAt: new Date(),
      }).where(eq(preferences.userId, userId));
    }
  }
  return { ok: true };
}

export async function testProvider(userId: string, id: string) {
  const record = await loadOwn(userId, id);
  const apiKey = decryptSecret(record.keyCipher);
  const startedAt = Date.now();
  if (!apiKey) {
    const message = "No API key is stored for this provider. Add one, then test again.";
    await db.update(aiProviders).set({ status: "error", lastError: message, lastTestAt: new Date(), updatedAt: new Date() }).where(eq(aiProviders.id, record.id));
    throw new ProviderError(400, message);
  }
  try {
    const models = await discoverModels(record.baseUrl, apiKey);
    const latencyMs = Date.now() - startedAt;
    const kept = mergeModels(record.models, models);
    await db.update(aiProviders).set({
      status: "ready", lastError: "", lastTestAt: new Date(), latencyMs, modelCount: kept.length,
      models: kept, modelsSource: "discovered", enabled: true, updatedAt: new Date(),
    }).where(eq(aiProviders.id, record.id));
    return { ok: true, modelCount: kept.length, latencyMs, status: "ready", error: "" };
  } catch (reason) {
    const message = reason instanceof Error ? redact(reason.message, [apiKey]) : "Connection failed.";
    await db.update(aiProviders).set({ status: "error", lastError: message, lastTestAt: new Date(), latencyMs: Date.now() - startedAt, updatedAt: new Date() }).where(eq(aiProviders.id, record.id));
    throw new ProviderError(502, message);
  }
}

/**
 * Discovery refresh: manual entries the user added always survive, and entries the
 * provider no longer lists are dropped so the list cannot grow stale forever.
 */
export function mergeModels(existing: ProviderModel[], discovered: ProviderModel[]): ProviderModel[] {
  const map = new Map<string, ProviderModel>();
  for (const entry of existing.filter((item) => item.source === "manual")) map.set(entry.id, entry);
  for (const entry of discovered) map.set(entry.id, entry);
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label)).slice(0, 300);
}

export async function addManualModel(userId: string, id: string, modelId: string, label?: string) {
  const record = await loadOwn(userId, id);
  const clean = String(modelId ?? "").trim();
  if (!clean || clean.length > 140 || !/^[A-Za-z0-9._:/\-]+$/i.test(clean)) throw new ProviderError(400, "Enter a model ID using letters, numbers, dot, dash, underscore, slash or colon.");
  if (record.models.some((entry) => entry.id === clean)) throw new ProviderError(409, "That model is already listed.");
  const models = record.models ?? [];
  const next = [...models, { id: clean, label: (label ?? clean).slice(0, 80), contextLength: null, pricing: null, source: "manual" as const, reportedAt: new Date().toISOString() }].sort((a, b) => a.label.localeCompare(b.label));
  await db.update(aiProviders).set({ models: next, modelsSource: next.some((m) => m.source === "discovered") ? "mixed" : "manual", modelCount: next.length, updatedAt: new Date() }).where(eq(aiProviders.id, record.id));
  return { models: next };
}

export async function removeModel(userId: string, id: string, modelId: string) {
  const record = await loadOwn(userId, id);
  const models = record.models.filter((entry) => entry.id !== modelId);
  const next: Partial<ProviderRecord> = { models, modelCount: models.length, modelsSource: models.some((m) => m.source === "manual") && models.some((m) => m.source === "discovered") ? "mixed" : models.some((m) => m.source === "manual") ? "manual" : "discovered", updatedAt: new Date() };
  if (record.defaultModel === modelId) next.defaultModel = "";
  await db.update(aiProviders).set(next).where(eq(aiProviders.id, record.id));
  return { models };
}

export async function setDefaultProvider(userId: string, id: string) {
  if (id) {
    const record = await loadOwn(userId, id);
    if (!record.enabled || !decryptSecret(record.keyCipher)) throw new ProviderError(409, "Enable the provider and store a working API key before making it the default.");
  }
  await db.insert(preferences).values({ userId, defaultProviderId: id, updatedAt: new Date() }).onConflictDoUpdate({ target: preferences.userId, set: { defaultProviderId: id, updatedAt: new Date() } });
  return { defaultProviderId: id };
}

export async function saveFallbackOrder(userId: string, ids: unknown) {
  const list = Array.isArray(ids) ? ids.filter((entry): entry is string => typeof entry === "string") : [];
  const owned = await db.select({ id: aiProviders.id }).from(aiProviders).where(eq(aiProviders.userId, userId));
  const valid = list.filter((entry) => idField.safeParse(entry).success && owned.some((row) => row.id === entry));
  await db.insert(preferences).values({ userId, providerFallbacks: valid, updatedAt: new Date() }).onConflictDoUpdate({ target: preferences.userId, set: { providerFallbacks: valid, updatedAt: new Date() } });
  return { providerFallbacks: valid };
}

export function providerStatusNotice() {
  const material = keyMaterial();
  return {
    storage: material.storage,
    warning: material.warning,
    algorithm: "AES-256-GCM, key held only on the server",
    clientsSee: "masked hint (last 4 characters) — never the raw key",
  };
}

export async function usableProviders(userId: string) {
  const rows = await db.select().from(aiProviders).where(and(eq(aiProviders.userId, userId), eq(aiProviders.enabled, true))).orderBy(desc(aiProviders.updatedAt));
  const out: { record: ProviderRecord; apiKey: string }[] = [];
  for (const row of rows) {
    const apiKey = decryptSecret(row.keyCipher);
    if (apiKey) out.push({ record: row, apiKey });
  }
  return out;
}
