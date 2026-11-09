import { expect, test } from "@playwright/test";

const PROBE_URL = "https://api.gr0tr1x-provider-probe.dev/v1";
const SECRET = "sk-playwright-secret-7788";

test("settings sections, provider connection and real model routing", async ({ page, context }) => {
  await context.request.get("/api/auth");
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Make it yours." })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Settings sections" });
  for (const label of ["General & Appearance", "AI Providers", "Model Preferences", "Learning Preferences", "Memory & Privacy", "Plan & Access", "Data & Storage"]) {
    await expect(nav.getByRole("button", { name: new RegExp(label.replace("&", "&")) })).toBeVisible();
  }

  // Appearance is global, not per workspace.
  await nav.getByRole("button", { name: /General & Appearance/ }).click();
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.goto("/forge");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.goto("/settings");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Light", exact: true }).click();

  // Connect a provider that genuinely does not answer: no mock, and no raw key in the DOM.
  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: /AI Providers/ }).click();
  await expect(page.getByText("AES-256-GCM")).toBeVisible();
  await page.getByRole("button", { name: /Custom provider/ }).click();
  const form = page.locator("#section-providers").locator(".st-form");
  await expect(form).toBeVisible();
  await form.getByLabel("Provider name").fill("Probe provider");
  await form.getByLabel(/API base URL/).fill(PROBE_URL);
  await form.getByLabel(/^API key/).fill(SECRET);
  await form.getByRole("button", { name: "Connect provider" }).click();
  await expect(form).toHaveCount(0);

  const card = page.locator(".st-provider").filter({ hasText: "Probe provider" });
  await expect(card).toBeVisible();
  await expect(card.getByText(/no usable key|key stored/)).toBeVisible();
  await expect(card.getByText("••••7788")).toBeVisible();
  expect(await page.content()).not.toContain(SECRET);

  // Real connection attempt: unreachable endpoint must surface a redacted failure.
  await card.getByRole("button", { name: /Test & discover/ }).click();
  await expect(card.getByText("Failing")).toBeVisible({ timeout: 45000 });
  await expect(card.locator(".st-provider-error")).toBeVisible();
  expect(await page.content()).not.toContain(SECRET);

  // Manual model, then wire it to a purpose and confirm it survives a reload.
  await card.getByRole("button", { name: "Models", exact: true }).click();
  await card.getByPlaceholder(/Exact model ID|model ID/).fill("probe/test-model");
  await card.getByRole("button", { name: "Add model" }).click();
  await expect(card.getByText("probe/test-model", { exact: true }).first()).toBeVisible();

  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: /Model Preferences/ }).click();
  await expect(page.getByText("These selections are used by the actual AI requests")).toBeVisible();
  const providerOption = page.locator("#section-models").getByLabel("Provider for Coding").locator("option").filter({ hasText: "Probe provider" });
  const models = page.locator("#section-models");
  await models.getByLabel("Provider for Coding").selectOption((await providerOption.getAttribute("value"))!);
  await expect(models.getByLabel("Model for Coding")).toBeEnabled();
  await models.getByLabel("Model for Coding").selectOption("probe/test-model");
  await expect(page.locator(".st-route-chain").filter({ hasText: "First try" }).filter({ hasText: "Probe provider · probe/test-model" }).first()).toBeVisible();
  await page.reload();
  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: /Model Preferences/ }).click();
  await expect(page.locator("#section-models").getByLabel("Model for Coding")).toHaveValue("probe/test-model");

  // Clean up so the shared test workspace is left as found.
  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: /AI Providers/ }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await card.getByRole("button", { name: /Delete/ }).click();
  await expect(page.locator("#section-providers").getByText("No providers connected")).toBeVisible();
  // With no providers left, routing falls back to its honest empty state, and the
  // saved route that pointed at the deleted provider is released.
  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("button", { name: /Model Preferences/ }).click();
  await expect(page.locator("#section-models").getByText("No providers connected")).toBeVisible();
  const saved = await (await context.request.get("/api/gx?resource=preferences")).json();
  expect(saved.modelRoutes?.coding?.providerId ?? "").toBe("");
  expect(saved.defaultProviderId ?? "").toBe("");
  expect(errors).toEqual([]);
});

test("settings navigation is usable on a phone", async ({ page, context }) => {
  await context.request.get("/api/auth");
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/settings");
  const nav = page.getByRole("navigation", { name: "Settings sections" });
  await expect(nav).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  expect(overflow).toBe(false);
  await nav.getByRole("button", { name: /AI Providers/ }).click();
  await expect(page.getByRole("button", { name: /Custom provider/ })).toBeVisible();
  await expect(page.locator("#section-providers")).toBeVisible();
  // Inactive sections must not leak into the tab order or the visible page.
  await expect(page.locator("#section-general")).not.toBeVisible();
});

test("dormant login never blocks the workspace", async ({ page, context }) => {
  const response = await context.request.post("/api/auth", { data: { action: "register", email: `nope-${Date.now()}@test.invalid`, password: "0123456789" } });
  expect(response.status()).toBe(423);
  expect((await response.json()).status).toBe("login-dormant");
  await page.goto("/login");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: /Where should we go next\?/ })).toBeVisible();
});
