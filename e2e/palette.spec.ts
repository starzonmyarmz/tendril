import { expect, test } from "@playwright/test";
import { openKnobsSketch } from "./helpers";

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
