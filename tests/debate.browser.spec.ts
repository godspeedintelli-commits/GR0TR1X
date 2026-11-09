import { expect, test } from "@playwright/test";

test("visible debate lifecycle and reopening saved work", async ({ page, context }) => {
  await context.request.get("/api/auth");
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto("/brainstorm?view=debate");
  await expect(page.getByRole("heading", { name: "Give your idea a worthy opponent." })).toBeVisible();
  await expect(page.getByLabel("Agent for seat 1")).toHaveValue("thinker");
  await expect(page.getByLabel("Agent for seat 2")).toHaveValue("challenger");
  await page.getByLabel("Debate topic").fill("Should our small research team adopt a four-day workweek?");
  await page.getByRole("checkbox", { name: /Use protocol preview/ }).check();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "/tmp/debate-setup-desktop.png", fullPage: true });
  await page.getByRole("button", { name: /Set the debate in motion/ }).click();
  await expect(page.getByRole("heading", { name: "The floor is open." })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Debate stages" })).toBeVisible();
  await page.getByRole("button", { name: "Run this round", exact: true }).click();
  await expect(page.locator(".db-contribution")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Continue to Rebuttal" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: /Saved debates/ }).click();
  await page.locator(".db-history-row > button:first-child").filter({ hasText: "Should our small research team" }).click();
  await expect(page.locator(".db-contribution")).toHaveCount(2);
  for (const title of ["Rebuttal", "Cross-exam", "Revision", "Closing", "Judgment"]) {
    await page.getByRole("button", { name: `Continue to ${title}`, exact: true }).click();
    await expect(page.locator(".db-state-badge")).not.toHaveText("running", { timeout: 30000 });
  }
  await expect(page.locator(".db-state-badge")).toHaveText("completed");
  await expect(page.locator(".db-judgment-report")).toBeVisible();
  await expect(page.locator(".db-verdict")).toContainText("No substantive verdict");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "/tmp/debate-judgment-desktop.png", fullPage: true });
  // Actual stage navigation exposes stored contributions and response links.
  await page.getByRole("navigation", { name: "Debate stages" }).getByRole("button", { name: /Cross-exam/ }).click();
  await expect(page.locator(".db-contribution")).toHaveCount(4);
  await expect(page.locator(".db-reply-links a").first()).toBeVisible();
  await page.locator(".db-reply-links a").first().click();
  await expect(page.getByRole("heading", { name: "Rebuttal", exact: true })).toBeVisible();
  await page.getByRole("navigation", { name: "Debate stages" }).getByRole("button", { name: /Cross-exam/ }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Repeat Cross-exam", exact: true }).click();
  await expect(page.locator(".db-state-badge")).toHaveText("Ready to continue");
  await expect(page.locator(".db-archives summary")).toContainText("archived attempt");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Skip current stage", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Revision", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("all three modules retain their workspace and offer a mobile debate entry", async ({ page, context }) => {
  await context.request.get("/api/auth");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const module of ["absorb", "brainstorm", "forge"]) {
    await page.goto(`/${module}`);
    await page.getByRole("button", { name: /Agent debate/ }).click();
    await expect(page.getByRole("textbox", { name: "Debate topic" })).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Agent for seat 1" })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    expect(overflow).toBe(false);
    await page.getByRole("button", { name: module === "absorb" ? "Learning workspace" : module === "brainstorm" ? "Thinking workspace" : "Project workspace", exact: true }).click();
    await expect(page.getByRole("group", { name: `${module[0].toUpperCase()}${module.slice(1)} mode selector` }).first()).toBeVisible();
  }
  await page.getByRole("button", { name: /Agent debate/ }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "/tmp/debate-setup-mobile.png", fullPage: true });
});


test("personally created Studio agent is selectable with the same identity", async ({ page, context }) => {
  await context.request.get("/api/auth");
  await page.goto("/agents/studio");
  const form = page.locator(".personal-agent-form");
  await expect(form).toBeVisible();
  await form.getByLabel("Agent name", { exact: true }).fill("My Practical Skeptic");
  await form.getByLabel("Purpose", { exact: true }).fill("Tests risk and reversibility in proposed decisions.");
  await form.getByLabel("System instructions", { exact: false }).fill("Preserve a skeptical but constructive identity. Identify reversible choices and demand evidence for claims.");
  await form.getByLabel("Capabilities", { exact: false }).fill("Risk analysis, Evidence review");
  const savedResponse = page.waitForResponse((response) => response.url().includes("resource=agents") && response.url().includes("action=personal-create"));
  await form.getByRole("button", { name: "Register agent", exact: true }).click();
  const saved = await (await savedResponse).json() as { agent: { id: string } };
  await expect(page.locator(".personal-agent-row b")).toHaveText("My Practical Skeptic");
  await page.goto("/brainstorm?view=debate");
  await expect(page.getByLabel("Agent for seat 1")).toBeEnabled();
  await page.getByLabel("Agent for seat 1").selectOption(saved.agent.id);
  await page.locator(".db-seat").first().getByRole("button", { name: /Inspect identity/ }).click();
  await expect(page.locator(".db-identity pre")).toContainText("Preserve a skeptical but constructive identity");
  await expect(page.locator(".db-identity-meta")).toContainText("Personally created");
  await context.request.delete(`/api/gx?resource=agents&action=personal-delete&id=${saved.agent.id}`);
});


test("debates inherit the global dark appearance", async ({ page, context }) => {
  await context.request.get("/api/auth");
  await context.request.patch("/api/gx?resource=preferences&action=update", { data: { theme: "dark", reducedMotion: true } });
  await page.goto("/brainstorm?view=debate");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".db-seat").first()).toBeVisible();
  const colors = await page.locator(".gx-shell").evaluate((element) => ({
    surface: getComputedStyle(element).getPropertyValue("--surface").trim(),
    accentSoft: getComputedStyle(element).getPropertyValue("--accent-soft").trim(),
  }));
  expect(colors.surface).toBe("#161e21");
  expect(colors.accentSoft).toBe("#211a2e");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: "/tmp/debate-dark.png", fullPage: true });
});
