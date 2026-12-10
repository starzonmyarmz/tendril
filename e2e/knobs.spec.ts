import { expect, test, type Page } from "@playwright/test";
import { openKnobsSketch, storedMeta } from "./helpers";

test.beforeEach(async ({ page }) => {
  await openKnobsSketch(page);
});

const params = async (page: Page) => (await storedMeta(page)).params as Record<string, unknown> | undefined;

test("knob values show in the panel and survive a reload", async ({ page }) => {
  const slider = page.getByRole("slider", { name: "Size" });
  await expect(slider).toHaveAttribute("aria-valuenow", "40");

  await slider.focus();
  await slider.press("Shift+ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuenow", "50");
  await expect(page.getByRole("button", { name: "Size: 50" })).toBeVisible();

  const wavy = page.getByRole("switch", { name: "Wavy" });
  await expect(wavy).toHaveAttribute("aria-checked", "false");
  await wavy.click();
  await expect(wavy).toHaveAttribute("aria-checked", "true");

  const lines = page.getByRole("radio", { name: "lines" });
  await lines.click();
  await expect(lines).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "dots" })).toHaveAttribute("aria-checked", "false");

  await expect.poll(() => params(page)).toEqual({ size: 50, wavy: true, mode: "lines" });

  await page.reload();
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  await expect(page.getByRole("slider", { name: "Size" })).toHaveAttribute("aria-valuenow", "50");
  await expect(page.getByRole("switch", { name: "Wavy" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("radio", { name: "lines" })).toHaveAttribute("aria-checked", "true");
});

test("Reset all returns knobs to their defaults", async ({ page }) => {
  const slider = page.getByRole("slider", { name: "Size" });
  await slider.focus();
  await slider.press("End");
  await expect(slider).toHaveAttribute("aria-valuenow", "100");

  await page.getByRole("button", { name: "Reset all" }).click();
  await expect(slider).toHaveAttribute("aria-valuenow", "40");
});

test("New seed changes the seed", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Seed: 7" })).toBeVisible();
  await page.getByRole("button", { name: "New seed (R)" }).click();
  await expect(page.getByRole("button", { name: "Seed: 7", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Seed: \d+$/ })).toBeVisible();
});

test("a saved preset restores its seed and knob values", async ({ page }) => {
  const slider = page.getByRole("slider", { name: "Size" });
  await slider.focus();
  await slider.press("Shift+ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuenow", "50");

  await page.getByRole("button", { name: "Presets" }).click();
  await page.getByRole("menuitem", { name: "Save current as preset" }).click();

  await slider.press("End");
  await expect(slider).toHaveAttribute("aria-valuenow", "100");

  await page.getByRole("button", { name: "Presets · 1" }).click();
  await page.getByRole("menuitem", { name: /^Preset 1/ }).click();
  await expect(slider).toHaveAttribute("aria-valuenow", "50");
});

test("a hidden panel can't be reached with the keyboard", async ({ page }) => {
  const size = page.getByLabel("Size", { exact: true }).and(page.locator(".slider"));
  await size.focus();
  await expect(size).toBeFocused();

  await page.getByRole("button", { name: "Hide knobs" }).click();
  await size.focus();
  await expect(size).not.toBeFocused();

  await page.getByRole("button", { name: "Show knobs" }).click();
  await size.focus();
  await expect(size).toBeFocused();
});

test("closing a menu opened with the mouse goes back to its button", async ({ page }) => {
  for (const name of ["Presets", "More for Size"]) {
    const button = page.getByRole("button", { name });
    await button.click();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
  }
});
