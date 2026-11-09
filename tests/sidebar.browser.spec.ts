import { expect, test } from "@playwright/test";

const SIDEBAR = "#gx-sidebar";

test("left pane collapses to an icon rail and remembers the choice", async ({ page, context }) => {
  await context.request.get("/api/auth");
  await page.setViewportSize({ width: 1280, height: 900 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/absorb");
  const sidebar = page.locator(SIDEBAR);
  const toggle = page.getByRole("button", { name: "Collapse navigation" });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(sidebar).toHaveCSS("width", "256px");
  await expect(sidebar.getByText("Where you learn")).toBeVisible();

  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-sidebar", "collapsed");
  // Width is animated, so assert the settled computed value rather than sampling it.
  await expect(sidebar).toHaveCSS("width", "78px");
  await expect(sidebar.getByText("Where you learn")).toBeHidden();
  // Icons stay reachable and named for assistive tech while collapsed.
  await expect(sidebar.getByRole("link", { name: "Brainstorm" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Expand navigation" })).toHaveAttribute("aria-expanded", "false");
  // Premium surfaces are still indicated, as a dot instead of the PRO chip.
  await expect(sidebar.getByRole("link", { name: /Agent Studio — premium surface/ })).toBeVisible();

  // Survives client-side navigation between modules.
  await sidebar.getByRole("link", { name: "Forge" }).click();
  await expect(page).toHaveURL(/\/forge/);
  await expect(page.locator("html")).toHaveAttribute("data-sidebar", "collapsed");
  await expect(sidebar).toHaveCSS("width", "78px");

  // Survives a full reload, and is applied before paint.
  await page.reload();
  expect(await page.evaluate(() => document.documentElement.dataset.sidebar)).toBe("collapsed");
  await expect(sidebar).toHaveCSS("width", "78px");
  const stored = await page.evaluate(() => localStorage.getItem("gr0tr1x_sidebar_collapsed"));
  expect(stored).toBe("1");

  // The keyboard shortcut expands it again, and the choice persists as expanded.
  await page.locator("body").press("[");
  await expect(page.locator("html")).toHaveAttribute("data-sidebar", "expanded");
  await expect(sidebar).toHaveCSS("width", "256px");
  await page.reload();
  await expect(sidebar).toHaveCSS("width", "256px");
  await expect(sidebar.getByText("Where you build")).toBeVisible();

  // Typing "[" in a field must not toggle the pane.
  await page.goto("/absorb");
  await expect(sidebar).toHaveCSS("width", "256px");
  const topic = page.getByPlaceholder("Learn Python, understand quantum mechanics…");
  await topic.click();
  await topic.pressSequentially("a [ b", { delay: 0 });
  await expect(topic).toHaveValue("a [ b");
  await expect(page.locator("html")).toHaveAttribute("data-sidebar", "expanded");
  expect(errors).toEqual([]);
});

test("a collapsed preference never breaks the phone drawer", async ({ page, context }) => {
  await context.request.get("/api/auth");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => window.localStorage.setItem("gr0tr1x_sidebar_collapsed", "1"));
  await page.goto("/brainstorm");

  await expect(page.getByRole("button", { name: /Collapse navigation|Expand navigation/ })).toBeHidden();
  await page.getByRole("button", { name: "Open navigation" }).click();
  const drawer = page.locator(SIDEBAR);
  await expect(drawer).toBeVisible();
  const box = await drawer.boundingBox();
  expect(box?.width).toBeGreaterThan(230);
  expect(box?.x).toBeGreaterThanOrEqual(0);
  await expect(drawer.getByText("Where you think")).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Genesis" })).toBeVisible();

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  expect(overflow).toBe(false);

  // Navigation closes the drawer as before: it slides fully off-screen.
  await drawer.getByRole("link", { name: "Goal Compiler" }).click();
  await expect(page).toHaveURL(/\/goals/);
  await expect.poll(async () => (await drawer.boundingBox())?.x ?? 0).toBeLessThan(0);
  await expect(page.locator(".gx-overlay")).toHaveCount(0);
});
