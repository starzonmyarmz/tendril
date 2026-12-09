import { expect, test } from "@playwright/test";

test("first visit shows the welcome view with lessons and examples", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Make something that grows." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Start the first lesson" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Lessons" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Examples" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Flow Field/ })).toBeVisible();
  await expect(page.getByText("Sketches you make or copy from an example show up here.")).toBeVisible();
});

test("opening an example copies it into the library and renders its canvas", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^Flow Field/ }).click();

  await expect(page.getByRole("textbox", { name: "Sketch title" })).toHaveValue("Flow Field");
  await expect(page.getByRole("list").getByRole("button", { name: "Flow Field", exact: true })).toBeVisible();

  const canvas = page.getByRole("region", { name: "Canvas" }).locator("iframe").contentFrame().locator("canvas");
  await expect(canvas).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box?.width).toBeGreaterThan(0);
  expect(box?.height).toBeGreaterThan(0);
});
