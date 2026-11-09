import test, { after } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { db, pool } from "../src/db/index";
import { aiProviders, preferences, users } from "../src/db/schema";
import { decryptSecret, encryptSecret, keyMaterial, maskKey, redact } from "../src/lib/secret-vault";
import { MODEL_PURPOSES, normalizeBaseUrl, normalizeModels, presetFor } from "../src/lib/providers";
import { createProvider, deleteProvider, listProviders, mergeModels, addManualModel, setDefaultProvider, testProvider, updateProvider, ProviderError } from "../src/lib/providers";
import { resolveCandidates, routingPreview, taskPurpose } from "../src/lib/model-router";
import { runWithRequestContext } from "../src/lib/request-context";
import { generate } from "../src/lib/ai";
import { PREMIUM_FEATURES } from "../src/lib/premium";
import { OPEN_MODE } from "../src/lib/auth";

const PUBLIC_URL = "https://api.example-models.dev/v1";

async function freshUser(plan = "free") {
  const [user] = await db.insert(users).values({
    email: `provider-test-${crypto.randomUUID()}@test.invalid`,
    passwordHash: "not-a-login", displayName: "Provider test", plan,
  }).returning();
  await db.insert(preferences).values({ userId: user.id }).onConflictDoNothing();
  return user;
}

function providerPayload(count = 2) {
  return { data: Array.from({ length: count }, (_, index) => ({
    id: `model-${index + 1}`, name: `Model ${index + 1}`, context_length: 8191 + index,
    pricing: { prompt: "0.0000004", completion: "0.0000008" },
  })) };
}

function withFetch(handler: (url: string, init?: RequestInit) => Promise<Response> | Response, run: () => Promise<void>) {
  const original = globalThis.fetch;
  const calls: { url: string; body: string; auth: string }[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: init?.body ? String(init.body) : "", auth: String((init?.headers as Record<string, string>)?.Authorization ?? "") });
    return handler(url, init);
  }) as typeof fetch;
  return { calls, run: async () => { try { await run(); } finally { globalThis.fetch = original; } } };
}

test("secret vault: round-trip, masking, redaction and storage mode", () => {
  assert.ok(["environment", "file", "ephemeral"].includes(keyMaterial().storage));
  const secret = "gsk_superSecretValue1234567890";
  const cipher = encryptSecret(secret);
  assert.ok(cipher.startsWith("gxt1:"));
  assert.ok(!cipher.includes("superSecret"));
  assert.equal(decryptSecret(cipher), secret);
  assert.equal(decryptSecret("garbage"), null);
  assert.equal(decryptSecret(""), null);
  assert.equal(maskKey(secret), "••••7890");
  const safe = redact(`failed with Authorization: Bearer ${secret} and ${secret}`, [secret]);
  assert.ok(!safe.includes("superSecret"));
  assert.match(safe, /\[redacted\]/);
});

test("base URL validation blocks anything but a public https endpoint", async () => {
  assert.equal(await normalizeBaseUrl(`${PUBLIC_URL}/`), PUBLIC_URL);
  assert.equal(await normalizeBaseUrl("https://api.groq.com/openai/v1/"), "https://api.groq.com/openai/v1");
  for (const bad of ["groq.com/v1", "ftp://api.example.com/v1", "https://user:pass@api.example.com/v1", `${PUBLIC_URL}?key=1`, `${PUBLIC_URL}#x`, "http://api.example.com/v1", "https://127.0.0.1:8000/v1", "https://169.254.169.254/v1", "https://localhost:8080/v1", "https://db.internal/v1"]) {
    await assert.rejects(normalizeBaseUrl(bad), ProviderError, `should reject ${bad}`);
  }
});

test("presets use the documented endpoints and free-tier wording never promises unlimited use", () => {
  assert.equal(presetFor("groq")?.baseUrl, "https://api.groq.com/openai/v1");
  assert.equal(presetFor("openrouter")?.baseUrl, "https://openrouter.ai/api/v1");
  assert.equal(presetFor("nvidia")?.baseUrl, "https://integrate.api.nvidia.com/v1");
  for (const preset of [presetFor("groq"), presetFor("openrouter"), presetFor("nvidia")]) {
    assert.equal(preset?.freeTier.verified, false);
    assert.match(String(preset?.freeTier.detail), /check|limits|change/i);
  }
});

test("model discovery keeps only what the provider reports; manual entries survive rediscovery", () => {
  const discovered = normalizeModels(providerPayload());
  assert.equal(discovered.length, 2);
  assert.equal(discovered[0].contextLength, 8191);
  assert.equal(discovered[0].pricing?.prompt, "0.0000004");
  assert.equal(normalizeModels({ nope: true }).length, 0);
  assert.equal(normalizeModels({ data: [{ id: "bad id!" }, { id: "ok-model" }] }).length, 1);
  const withManual = mergeModels([{ id: "mine", label: "mine", source: "manual" }], discovered);
  assert.ok(withManual.some((entry) => entry.id === "mine" && entry.source === "manual"));
  // A refresh drops entries the provider no longer reports, but keeps manual ones.
  const refreshed = mergeModels(withManual, [{ id: "model-9", label: "model-9", source: "discovered" }]);
  assert.equal(refreshed.some((entry) => entry.id === "model-1"), false);
  assert.equal(refreshed.some((entry) => entry.id === "mine"), true);
});

test("provider CRUD stores ciphertext only and never returns a raw key", async () => {
  const user = await freshUser();
  try {
    const key = "gsk_realLookingSecret9988776655";
    const created = await createProvider(user.id, { name: "My Groq", preset: "groq", apiKey: key, defaultModel: "llama-3.3-70b-versatile" });
    assert.equal(created.baseUrl, "https://api.groq.com/openai/v1");
    assert.equal(created.hasKey, true);
    assert.equal(created.keyHint, `••••${"gsk_realLookingSecret9988776655".slice(-4)}`);
    const serialized = JSON.stringify(await listProviders(user.id));
    assert.ok(!serialized.includes(key), "list view must not contain the raw key");
    const [row] = await db.select().from(aiProviders).where(eq(aiProviders.id, created.id));
    assert.notEqual(row.keyCipher, key);
    assert.equal(decryptSecret(row.keyCipher), key);
    const renamed = await updateProvider(user.id, created.id, { name: "Groq primary", baseUrl: "https://api.groq.com/openai/v1" });
    assert.equal(renamed.name, "Groq primary");
    assert.equal(renamed.hasKey, true, "omitting apiKey must keep the stored key");
    await updateProvider(user.id, created.id, { removeKey: true });
    assert.equal((await listProviders(user.id))[0].hasKey, false);
    await assert.rejects(testProvider(user.id, created.id), /No API key/);
    const other = await freshUser();
    await assert.rejects(updateProvider(other.id, created.id, { name: "stolen" }), ProviderError);
    await assert.rejects(testProvider(other.id, created.id), /not found/);
    await deleteProvider(user.id, created.id);
    assert.equal((await listProviders(user.id)).length, 0);
    await assert.rejects(deleteProvider(user.id, created.id), /not found/);
  } finally { await db.delete(users).where(eq(users.id, user.id)); }
});

test("test connection performs a real request, records status and redacts failures", async () => {
  const user = await freshUser();
  try {
    const provider = await createProvider(user.id, { name: "Custom", preset: "custom", baseUrl: PUBLIC_URL, apiKey: "sk-abcdef123456" });
    const { run, calls } = withFetch(async (url) => {
      assert.equal(url, `${PUBLIC_URL}/models`);
      return new Response(JSON.stringify(providerPayload(3)), { status: 200, headers: { "Content-Type": "application/json" } });
    }, async () => {
      const result = await testProvider(user.id, provider.id);
      assert.equal(result.ok, true);
      assert.equal(result.modelCount, 3);
      const view = (await listProviders(user.id))[0];
      assert.equal(view.status, "ready");
      assert.equal(view.modelsSource, "discovered");
      assert.equal(view.latencyMs >= 0, true);
    });
    await run();
    assert.equal(calls.length, 1);
    // Manual addition must not destroy the models discovery already stored.
    const manual = await addManualModel(user.id, provider.id, "meta-llama/custom-70b", "Custom 70B");
    assert.equal(manual.models.some((entry) => entry.id === "meta-llama/custom-70b"), true);
    assert.equal(manual.models.filter((entry) => entry.source === "discovered").length, 3);
    await assert.rejects(addManualModel(user.id, provider.id, "meta-llama/custom-70b"), /already listed/);
    await assert.rejects(addManualModel(user.id, provider.id, "not a model id"), /letters, numbers/);

    await updateProvider(user.id, provider.id, { baseUrl: PUBLIC_URL });
    const { run: failRun } = withFetch(async () => new Response(JSON.stringify({ error: { message: `invalid api key sk-abcdef123456` } }), { status: 401, headers: { "Content-Type": "application/json" } }), async () => {
      await assert.rejects(testProvider(user.id, provider.id), (reason: Error) => {
        assert.ok(!reason.message.includes("sk-abcdef123456"), "error must be redacted");
        assert.match(reason.message, /rejected the API key/);
        return true;
      });
      const view = (await listProviders(user.id))[0];
      assert.equal(view.status, "error");
      assert.match(view.lastError, /rejected the API key/);
    });
    await failRun();

    const { run: transportRun } = withFetch(async () => { throw new Error("socket hang up sk-abcdef123456"); }, async () => {
      await assert.rejects(testProvider(user.id, provider.id), /Could not reach this endpoint/);
    });
    await transportRun();
  } finally { await db.delete(users).where(eq(users.id, user.id)); }
});

test("routing: saved purpose routes and fallback order drive real AI requests", async () => {
  const user = await freshUser("premium");
  const oldOpenAIKey = process.env.OPENAI_API_KEY;
  try {
    const primary = await createProvider(user.id, { name: "Primary", preset: "custom", baseUrl: PUBLIC_URL, apiKey: "sk-primary111", defaultModel: "model-1" });
    const secondary = await createProvider(user.id, { name: "Secondary", preset: "custom", baseUrl: "https://second-models.dev/v1", apiKey: "sk-secondary222", defaultModel: "model-9" });
    await db.update(preferences).set({ modelRoutes: { coding: { providerId: primary.id, model: "model-2" }, debate: { providerId: "", model: "" } }, defaultProviderId: secondary.id }).where(eq(preferences.userId, user.id));

    assert.equal(taskPurpose("code"), "coding");
    assert.equal(taskPurpose("mentor"), "reasoning");
    assert.equal(MODEL_PURPOSES.length, 7);

    const chain = await resolveCandidates(user.id, "coding");
    assert.match(chain[0].label, /Primary · model-2/);
    assert.match(chain[1].label, /Secondary/);
    const preview = await routingPreview(user.id);
    const coding = preview.purposes.find((entry) => entry.id === "coding")!;
    assert.match(String(coding.primary), /Primary/);
    assert.equal(coding.usingEnvironment, false);
    assert.match(String(preview.purposes.find((entry) => entry.id === "debate")!.primary), /Secondary/);

    process.env.OPENAI_API_KEY = "sk-env-should-not-be-used";
    const { run, calls } = withFetch(async (url, init) => {
      if (url === `${PUBLIC_URL}/chat/completions`) {
        return new Response(JSON.stringify({ choices: [{ message: { content: "Primary answered." } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      throw new Error(`unexpected request to ${url}`);
    }, async () => {
      const result = await runWithRequestContext({ userId: user.id, plan: "premium", resource: "forge" }, () =>
        generate({ task: "code", input: "plan it", system: "x", systemIsComplete: true }));
      assert.equal(result.text, "Primary answered.");
      assert.equal(result.fallback, false);
      assert.match(result.provider, /Primary/);
      assert.equal(result.model, "model-2");
      const body = JSON.parse(calls[0].body) as { model: string; messages: { role: string }[] };
      assert.equal(body.model, "model-2");
      assert.equal(body.messages.length, 2);
      assert.ok(!JSON.stringify(result).includes("sk-primary111"));
    });
    await run();
    assert.equal(calls[0].url, `${PUBLIC_URL}/chat/completions`);
    assert.match(calls[0].auth, /Bearer sk-primary111/);

    // Primary fails → the chain falls back to the second real provider.
    const { run: fallbackRun, calls: fallbackCalls } = withFetch(async (url) => {
      if (url.startsWith(PUBLIC_URL)) return new Response("{}", { status: 500 });
      return new Response(JSON.stringify({ choices: [{ message: { content: "Secondary answered." } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
    }, async () => {
      const result = await runWithRequestContext({ userId: user.id, plan: "premium", resource: "forge" }, () =>
        generate({ task: "code", input: "plan it", system: "x", systemIsComplete: true }));
      assert.equal(result.text, "Secondary answered.");
      assert.equal(result.fallback, false);
    });
    await fallbackRun();
    assert.ok(fallbackCalls.some((entry) => entry.url.includes("second-models.dev")));

    // Everything fails → labelled local scaffold, never a fake model answer.
    const { run: lastRun } = withFetch(async () => { throw new Error("network down"); }, async () => {
      const result = await runWithRequestContext({ userId: user.id, plan: "premium", resource: "forge" }, () =>
        generate({ task: "code", input: JSON.stringify({ topic: "loops" }), system: "x", systemIsComplete: true }));
      assert.equal(result.fallback, true);
      assert.equal(result.provider, "local-engine");
      assert.match(String(result.error), /unavailable/i);
    });
    await lastRun();

    await setDefaultProvider(user.id, primary.id);
    assert.equal((await listProviders(user.id)).find((entry) => entry.id === primary.id)?.isDefault, true);
    await updateProvider(user.id, primary.id, { enabled: false });
    const afterDisable = await listProviders(user.id);
    assert.equal(afterDisable.find((entry) => entry.id === primary.id)?.isDefault, false, "disabling clears the workspace default");
    await assert.rejects(setDefaultProvider(user.id, primary.id), /Enable the provider/);

    await deleteProvider(user.id, primary.id);
    const prefs = (await db.select().from(preferences).where(eq(preferences.userId, user.id)))[0];
    assert.deepEqual(prefs.modelRoutes?.coding, { providerId: "", model: "" }, "deleting clears routes using it");
  } finally {
    if (oldOpenAIKey === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = oldOpenAIKey;
    await db.delete(users).where(eq(users.id, user.id));
  }
});

test("settings stay free while agent surfaces remain gated", () => {
  assert.equal(OPEN_MODE, true, "open mode is the testing default");
  assert.ok(!PREMIUM_FEATURES.some((feature) => feature.route === "/settings"), "Settings must not be premium");
  assert.deepEqual(
    [...PREMIUM_FEATURES.map((feature) => feature.key).sort()],
    ["agentStudio", "agentUniverse", "simulationStudio"],
  );
});

after(async () => { await pool.end(); });
