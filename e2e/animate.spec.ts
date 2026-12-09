import { expect, test } from "@playwright/test";
import { openKnobsSketch, storedMeta } from "./helpers";

test("animating a knob marks it and shows the playback bar", async ({ page }) => {
  await openKnobsSketch(page);
  const playback = page.getByRole("toolbar", { name: "Playback" });
  await expect(playback).toBeHidden();

  await page.getByRole("button", { name: "More for Size" }).click();
  await page.getByRole("menuitem", { name: "Animate…" }).click();
  const dialog = page.getByRole("dialog", { name: "Animate Size" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByRole("img", { name: "Animated" })).toBeVisible();
  await expect.poll(async () => Object.keys((await storedMeta(page)).animations ?? {})).toEqual(["size"]);

  await page.getByRole("button", { name: "More for Size" }).click();
  await expect(page.getByRole("menuitem", { name: "Edit animation…" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Stop animating" })).toBeVisible();
});

test("playback can be paused and resumed", async ({ page }) => {
  await openKnobsSketch(page);
  await page.getByRole("button", { name: "More for Size" }).click();
  await page.getByRole("menuitem", { name: "Animate…" }).click();
  await page.getByRole("dialog", { name: "Animate Size" }).getByRole("button", { name: "Done" }).click();

  const playback = page.getByRole("toolbar", { name: "Playback" });
  await expect(playback).toBeVisible();
  await playback.getByRole("button", { name: "Pause (Space)" }).click();
  await expect(playback.getByRole("button", { name: "Play (Space)" })).toBeVisible();

  await playback.getByRole("button", { name: "Play (Space)" }).click();
  await expect(playback.getByRole("button", { name: "Pause (Space)" })).toBeVisible();
});

test("stopping an animation removes the badge", async ({ page }) => {
  await openKnobsSketch(page);
  await page.getByRole("button", { name: "More for Size" }).click();
  await page.getByRole("menuitem", { name: "Animate…" }).click();
  await page.getByRole("dialog", { name: "Animate Size" }).getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("img", { name: "Animated" })).toBeVisible();

  await page.getByRole("button", { name: "More for Size" }).click();
  await page.getByRole("menuitem", { name: "Stop animating" }).click();
  await expect(page.getByRole("img", { name: "Animated" })).toHaveCount(0);
});
