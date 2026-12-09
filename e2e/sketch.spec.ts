import { expect, test } from "@playwright/test";
import { newBlankSketch, storedMeta } from "./helpers";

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

test("Escape cancels a rename", async ({ page }) => {
  await newBlankSketch(page);

  const title = page.getByRole("textbox", { name: "Sketch title" });
  await title.fill("Discarded");
  await title.press("Escape");
  await expect(title).toHaveValue("Untitled No. 1");
});
