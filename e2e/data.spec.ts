import { expect, test } from "@playwright/test";

test("a sample dataset turns into a new sketch with the data attached", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Make something that grows." })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search actions, sketches and examples" }).fill("sample dataset");
  await page.getByRole("option", { name: "Try a sample dataset" }).click();

  const dialog = page.getByRole("dialog", { name: "Data" });
  await dialog.getByRole("button", { name: /A year of weather/ }).click();
  await expect(dialog.getByText("weather-2025.json")).toBeVisible();
  await expect(dialog.getByRole("table")).toBeVisible();

  await dialog.getByRole("button", { name: "Suggest sketches" }).click();
  const ideas = page.getByRole("dialog", { name: "Sketch ideas from your data" });
  await expect(ideas).toBeVisible();

  await ideas.getByRole("button", { name: /Your data as a spiral/ }).click();

  await expect(ideas).toBeHidden();
  await expect(page.getByRole("textbox", { name: "Sketch title" })).toHaveValue("Your data as a spiral");
  await expect(page.getByRole("button", { name: "Show code" })).toBeVisible();
  await page.getByRole("button", { name: "Show code" }).click();
  await expect(page.getByRole("region", { name: "Code" })).toContainText("data");
});

test("data added to a sketch opens as a table, and its columns fill the data blocks' menus", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Make something that grows." })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search actions, sketches and examples" }).fill("Bring your own data");
  await page.getByRole("option", { name: /Bring your own data/ }).first().click();

  await page.getByRole("button", { name: "Add data" }).click();
  const dialog = page.getByRole("dialog", { name: "Data" });
  await dialog.getByRole("button", { name: /Big cities/ }).click();
  await dialog.getByRole("button", { name: "Use with this sketch" }).click();

  const rows = page.getByRole("region", { name: "Data" });
  await expect(rows.getByRole("columnheader", { name: /^city/ })).toBeVisible();
  await expect(rows.getByRole("row", { name: /^0 Tokyo/ })).toBeVisible();

  await page.getByRole("navigation", { name: "Blocks" }).getByRole("button", { name: "Data" }).click();
  await expect(page.getByRole("group", { name: "Data" }).getByRole("combobox", { name: "column", includeHidden: true }).nth(1)).toHaveValue("continent");
});
