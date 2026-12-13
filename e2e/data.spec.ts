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
  await expect(page.getByRole("region", { name: "Code" })).toContainText('rows = await loadJSON("data.json");');
});

test("data blocks draw the rows they load, and again when a knob moves", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Make something that grows." })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search actions, sketches and examples" }).fill("sample dataset");
  await page.getByRole("option", { name: "Try a sample dataset" }).click();
  await page.getByRole("dialog", { name: "Data" }).getByRole("button", { name: /A year of weather/ }).click();
  await page.getByRole("dialog", { name: "Data" }).getByRole("button", { name: "Suggest sketches" }).click();
  await page.getByRole("dialog", { name: "Sketch ideas from your data" }).getByRole("button", { name: /Stripes of/ }).click();

  await expect(page.getByRole("textbox", { name: "Sketch title" })).toHaveValue("Stripes of high");
  await page.keyboard.press("ControlOrMeta+1");
  await expect(page.getByRole("navigation", { name: "Mode" }).getByRole("button", { name: "Play" })).toHaveAttribute("aria-current", "page");
  const canvas = page.locator("iframe").first().contentFrame().locator("canvas");
  const colors = () =>
    canvas.evaluate((c: HTMLCanvasElement) => {
      const at = (x: number, y: number) => c.getContext("2d")!.getImageData(x, y, 1, 1).data.join();
      const steps = Array.from({ length: 40 }, (_, i) => Math.floor(((i + 0.5) / 40) * c.width));
      return { middle: new Set(steps.map((x) => at(x, c.height / 2))).size, top: new Set(steps.map((x) => at(x, 4))).size };
    });
  await expect.poll(async () => (await colors()).middle).toBeGreaterThan(10);
  expect((await colors()).top).toBeGreaterThan(10);

  const height = page.getByRole("slider", { name: "Stripe height" });
  await height.focus();
  await height.press("Home");
  await expect.poll(async () => (await colors()).top).toBe(1);
  expect((await colors()).middle).toBeGreaterThan(10);
});

test("data added to a sketch opens as a table, and its columns fill the data blocks' menus", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Make something that grows." })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search actions, sketches and examples" }).fill("Bring your own data");
  await page.getByRole("option", { name: /Bring your own data/ }).first().click();

  const toolbox = page.getByRole("navigation", { name: "Blocks" });
  await toolbox.getByRole("button", { name: "Data" }).click();
  await page.getByRole("button", { name: "Add data source…" }).click();
  const dialog = page.getByRole("dialog", { name: "Data" });
  await dialog.getByRole("button", { name: /Big cities/ }).click();
  await dialog.getByRole("button", { name: "Use with this sketch" }).click();

  const rows = page.getByRole("region", { name: "Data" });
  await expect(rows.getByRole("columnheader", { name: /^city/ })).toBeVisible();
  await expect(rows.getByRole("row", { name: /^0 Tokyo/ })).toBeVisible();

  await expect(page.getByRole("button", { name: "Add data source…" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Data" }).getByRole("combobox", { name: "column", includeHidden: true }).nth(1)).toHaveValue("continent");
});

test("a scale block shows what it does to the row picked in the data table", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Make something that grows." })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k");
  await page.getByRole("combobox", { name: "Search actions, sketches and examples" }).fill("sample dataset");
  await page.getByRole("option", { name: "Try a sample dataset" }).click();
  await page.getByRole("dialog", { name: "Data" }).getByRole("button", { name: /A year of weather/ }).click();
  await page.getByRole("dialog", { name: "Data" }).getByRole("button", { name: "Suggest sketches" }).click();
  await page.getByRole("dialog", { name: "Sketch ideas from your data" }).getByRole("button", { name: /Your data as a spiral/ }).click();

  await page.getByRole("button", { name: "Show data" }).click();
  const blocks = page.getByRole("region", { name: "Block workspace" });
  await expect(blocks.getByText(/^-0\.4 → /)).toBeAttached();
  await page.getByRole("region", { name: "Data" }).getByRole("row", { name: /^3 / }).click();
  await expect(blocks.getByText(/^2\.2 → /)).toBeAttached();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("region", { name: "Data" }).getByRole("button", { pressed: true })).toHaveText("4");
  await expect(blocks.getByText(/^2\.5 → /)).toBeAttached();

  const table = page.getByRole("region", { name: "Data" });
  const box = async (name: RegExp, role: "row" | "columnheader") => (await table.getByRole(role, { name }).boundingBox())!;
  await table.getByRole("row", { name: /^40 / }).click();
  for (let i = 0; i < 30; i++) await page.keyboard.press("ArrowUp");
  await expect(table.getByRole("button", { pressed: true })).toHaveText("10");
  const header = await box(/^high/, "columnheader");
  expect((await box(/^10 /, "row")).y).toBeGreaterThanOrEqual(header.y + header.height - 1);
});
