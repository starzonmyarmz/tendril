import { expect, test } from "@playwright/test";
import { newBlankSketch, openKnobsSketch, storedMeta } from "./helpers";

test("a blank sketch opens in the blocks view and shows up in the library", async ({ page }) => {
  await newBlankSketch(page);

  await expect(page.getByRole("textbox", { name: "Sketch title" })).toHaveValue("Untitled No. 1");
  await expect(page.getByRole("button", { name: "Show code" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Blocks" })).toBeVisible();

  await page.getByRole("button", { name: "Show library" }).click();
  await expect(page.getByRole("button", { name: "Untitled No. 1", exact: true })).toBeVisible();
});

test("renaming a sketch through the title field persists after reload", async ({ page }) => {
  await newBlankSketch(page);

  const title = page.getByRole("textbox", { name: "Sketch title" });
  await title.fill("Moss garden");
  await title.press("Enter");
  await expect(title).toHaveValue("Moss garden");
  await expect.poll(async () => (await storedMeta(page)).title).toBe("Moss garden");

  await page.reload();
  await page.getByRole("button", { name: "Moss garden", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Sketch title" })).toHaveValue("Moss garden");
});

test("right-clicking the canvas shows the frame rate, and keeps it after a reload", async ({ page }) => {
  await openKnobsSketch(page);
  const canvas = page.getByRole("region", { name: "Canvas" }).locator("iframe").contentFrame().locator("canvas");
  await expect(canvas).toBeVisible();

  await canvas.click({ button: "right" });
  const item = page.getByRole("menuitem", { name: "Show frame rate" });
  await expect(item).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(item).toBeHidden();

  await canvas.click({ button: "right" });
  await expect(item).toBeVisible();
  await canvas.click({ position: { x: 5, y: 5 }, force: true });
  await expect(item).toBeHidden();

  await page.getByRole("region", { name: "Canvas" }).click({ button: "right", position: { x: 8, y: 8 } });
  await expect(item).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/ fps$/)).toBeVisible();

  await page.reload();
  await expect(page.getByText(/ fps$/)).toBeVisible();
});

test("Escape cancels a rename", async ({ page }) => {
  await newBlankSketch(page);

  const title = page.getByRole("textbox", { name: "Sketch title" });
  await title.fill("Discarded");
  await title.press("Escape");
  await expect(title).toHaveValue("Untitled No. 1");
});
