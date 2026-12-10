import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test("the first launch welcomes you once, then opens the gallery", async ({ page }) => {
  await page.goto("/");
  const welcome = page.getByRole("dialog", { name: "Welcome to Tendril" });
  await expect(welcome).toBeVisible();
  await expect(welcome.getByRole("button", { name: /Take the first lesson/ })).toBeFocused();

  await welcome.getByRole("button", { name: "Look around first" }).click();
  await expect(welcome).toBeHidden();
  await expect(page.getByRole("heading", { name: "Examples" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Examples" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Welcome to Tendril" })).toBeHidden();
});

test("starting the first lesson from the welcome screen", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Take the first lesson/ }).click();
  await expect(page.getByRole("dialog", { name: "Welcome to Tendril" })).toBeHidden();
  await expect(page.getByRole("region", { name: "Block workspace" })).toBeVisible();
});
