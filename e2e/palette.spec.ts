import { expect, test } from "@playwright/test";
import { openKnobsSketch, storedMeta } from "./helpers";

test("the command palette opens with the keyboard and runs a command", async ({ page }) => {
  await openKnobsSketch(page);
  await expect(page.getByRole("button", { name: "Seed: 7" })).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Search actions" });
  await expect(palette).toBeVisible();

  await page.getByRole("combobox", { name: "Search actions, sketches and examples" }).fill("new seed");
  await expect(palette.getByRole("option", { name: /^New seed/ })).toBeVisible();
  await page.keyboard.press("Enter");

  await expect(palette).toBeHidden();
  await expect(page.getByRole("button", { name: "Seed: 7", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Seed: \d+$/ })).toBeVisible();
});

test("Escape closes the command palette", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Make something that grows." })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Search actions" });
  await expect(palette).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();
});

test("Tab stays in the command palette, and closing it gives focus back", async ({ page }) => {
  await openKnobsSketch(page);
  const slider = page.getByRole("slider", { name: "Size" });
  await slider.focus();
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Search actions" });
  await expect(page.getByRole("combobox", { name: "Search actions, sketches and examples" })).toBeFocused();

  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Tab");
    const behind = await palette.evaluate((el) => document.activeElement !== document.body && !el.contains(document.activeElement));
    expect(behind).toBe(false);
  }

  await page.keyboard.press("ControlOrMeta+k");
  await expect(palette).toBeHidden();
  await expect(slider).toBeFocused();
});

test("a press outside closes the command palette", async ({ page }) => {
  await openKnobsSketch(page);
  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Search actions" });
  await expect(palette).toBeVisible();
  await page.mouse.click(5, 300);
  await expect(palette).toBeHidden();
});

test("a sketch with no randomness has no New seed command or R shortcut", async ({ page }) => {
  await openKnobsSketch(page, { random: false });
  await expect(page.getByRole("button", { name: /^Seed: / })).toHaveCount(0);

  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Search actions" });
  await page.getByRole("combobox", { name: "Search actions, sketches and examples" }).fill("new seed");
  await expect(palette.getByRole("option", { name: /^New seed/ })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.keyboard.press("r");
  await expect.poll(async () => (await storedMeta(page)).seed).toBe(7);
});

test("the reload shortcut runs the sketch again without reloading the app", async ({ page }) => {
  await openKnobsSketch(page);
  const slider = page.getByRole("slider", { name: "Size" });
  await slider.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuenow", "41");
  const frame = await page.locator('iframe[title="Knobs"]').elementHandle();
  await page.evaluate(() => document.body.setAttribute("data-same-page", ""));

  await page.keyboard.press("ControlOrMeta+r");
  await expect.poll(() => frame!.evaluate((el) => el.isConnected)).toBe(false);
  await expect(page.locator("body")).toHaveAttribute("data-same-page");
  await expect(slider).toHaveAttribute("aria-valuenow", "41");
});
