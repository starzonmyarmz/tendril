import { expect, test, type Locator, type Page } from "@playwright/test";
import { newBlankSketch } from "./helpers";

test.beforeEach(async ({ page }) => {
  await newBlankSketch(page);
  await page.getByRole("button", { name: "Show code" }).click();
});

const code = (page: Page) => page.getByRole("region", { name: "Code" });
const workspace = (page: Page) => page.getByRole("region", { name: "Block workspace" });

test("editing a number in a block rewrites sketch.js", async ({ page }) => {
  await expect(code(page)).toContainText("random(0.3, 0.95)");

  const low = workspace(page).getByRole("textbox", { name: "random between" });
  await low.fill("0.5");
  await low.press("Enter");

  await expect(code(page)).toContainText("random(0.5, 0.95)");
});

test("the keyboard switches between Play and Edit, keeping a number still being typed", async ({ page }) => {
  const mode = page.getByRole("navigation", { name: "Mode" });
  await workspace(page).getByRole("textbox", { name: "random between" }).fill("0.5");

  await page.keyboard.press("ControlOrMeta+1");
  await expect(mode.getByRole("button", { name: "Play" })).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("ControlOrMeta+2");
  await expect(mode.getByRole("button", { name: "Edit" })).toHaveAttribute("aria-current", "page");
  await expect(code(page)).toContainText("random(0.5, 0.95)");
});

test("a field starts three characters wide and grows with what's typed", async ({ page }) => {
  const field = workspace(page).getByRole("textbox", { name: "random between" });
  const widthOf = async (text: string) => {
    await field.fill(text);
    return (await field.boundingBox())!.width;
  };
  const one = await widthOf("1");
  expect(await widthOf("")).toBe(one);
  expect(await widthOf("0.123456")).toBeGreaterThan(one);
});

test("values and names are set in the code font, and phrases in the interface font", async ({ page }) => {
  await page.getByRole("navigation", { name: "Blocks" }).getByRole("button", { name: "Variables" }).click();
  const names = workspace(page).getByRole("combobox").filter({ hasText: "New variable…" }).first();

  await expect(workspace(page).getByRole("textbox", { name: "random between" })).toHaveCSS("font-family", /DM Mono/);
  await expect(names).toHaveCSS("font-family", /DM Mono/);
  await expect(names.locator("option", { hasText: "New variable…" })).toHaveCSS("font-family", /Instrument Sans/);
  await expect(workspace(page).getByRole("combobox").filter({ hasText: "a still image" })).toHaveCSS("font-family", /Instrument Sans/);
});

test("a block from the toolbox joins the sketch", async ({ page }) => {
  await expect(code(page)).not.toContainText("circle(width / 2, height / 2, 200)");

  await page.getByRole("navigation", { name: "Blocks" }).getByRole("button", { name: "Shapes" }).click();
  await workspace(page).getByRole("button", { name: "circle at x y size" }).focus();
  await page.keyboard.press("Enter");

  await expect(code(page)).toContainText("circle(width / 2, height / 2, 200)");
});

test("a block dragged from the toolbox snaps in under the block it's dropped on", async ({ page }) => {
  await page.getByRole("navigation", { name: "Blocks" }).getByRole("button", { name: "Shapes" }).click();
  const source = workspace(page).getByRole("button", { name: "circle at x y size" });
  const target = workspace(page).getByRole("group", { name: "no outline" });
  const from = (await source.boundingBox())!;
  const to = (await target.boundingBox())!;

  await page.mouse.move(from.x + 10, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 40, { steps: 5 });
  await page.mouse.move(to.x + 10, to.y + to.height + 10, { steps: 10 });
  await page.mouse.up();

  await expect(code(page)).toContainText(/noStroke\(\);\s*circle\(width \/ 2, height \/ 2, 200\);/);
});

test("a block dropped over the far end of another snaps in under it, even after scrolling mid-drag", async ({ page }) => {
  await page.getByRole("navigation", { name: "Blocks" }).getByRole("button", { name: "Shapes" }).click();
  const source = workspace(page).getByRole("button", { name: "circle at x y size" });
  const target = workspace(page).getByRole("group", { name: "no outline" });
  const from = (await source.boundingBox())!;

  await page.mouse.move(from.x + 10, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 40, { steps: 5 });
  const before = (await target.boundingBox())!;
  await page.mouse.wheel(0, 40);
  await expect.poll(async () => (await target.boundingBox())!.y).toBeLessThan(before.y - 30);
  const to = (await target.boundingBox())!;
  await page.mouse.move(to.x + to.width, to.y + to.height + 4, { steps: 10 });
  await page.mouse.up();

  await expect(code(page)).toContainText(/noStroke\(\);\s*circle\(width \/ 2, height \/ 2, 200\);/);
});

test("dragging a block out of a stack leaves the blocks below it", async ({ page }) => {
  const noOutline = workspace(page).getByRole("group", { name: "no outline" });
  const grid = workspace(page).getByRole("group", { name: "grid of columns and rows each cell at size number" });
  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, 400);
  await expect.poll(async () => (await grid.boundingBox())!.y).toBeLessThan(250);
  const from = (await noOutline.boundingBox())!;
  const gridAt = (await grid.boundingBox())!;

  await page.mouse.move(from.x + 10, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(gridAt.x + 60, gridAt.y + gridAt.height - 24, { steps: 10 });
  await page.mouse.up();

  await expect(code(page)).toContainText(/background\([^;]*\);\s*for[\s\S]*noStroke\(\);\s*\}/);
  expect((await grid.boundingBox())!.y).toBeLessThan(gridAt.y);
});

test("“pick one of” grows as values are dropped in and shrinks as they're dragged out", async ({ page }) => {
  await page.setViewportSize({ width: 2400, height: 1800 });
  const draw = workspace(page).getByRole("group", { name: "draw" });
  const pick = draw.getByRole("group", { name: "pick one of" });
  const dragNew = async (category: string, source: Locator, target: Locator) => {
    await page.getByRole("navigation", { name: "Blocks" }).getByRole("button", { name: category }).click();
    const from = (await page.getByRole("group", { name: category, exact: true }).getByRole("button").and(source).boundingBox())!;
    const to = (await target.boundingBox())!;
    await page.mouse.move(from.x + 10, from.y + 3);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
    await page.mouse.up();
  };

  await dragNew("Randomness", page.getByRole("button", { name: "pick one of" }), draw.getByRole("textbox", { name: "random between" }));
  await expect(code(page)).toContainText("random([10, 20])");
  for (const list of ["10, 20, 10", "10, 20, 10, 10", "10, 20, 10, 10, 10"]) {
    await dragNew("Numbers", page.getByTitle("A number.", { exact: true }), pick.locator("[data-value]").last());
    await expect(code(page)).toContainText(`random([${list}])`);
  }

  const twenty = (await pick.getByRole("textbox").nth(1).boundingBox())!;
  await page.mouse.move(twenty.x - 2, twenty.y + twenty.height / 2);
  await page.mouse.down();
  await page.mouse.move(twenty.x + 60, twenty.y + 200, { steps: 10 });
  await page.mouse.up();
  await expect(code(page)).toContainText("random([10, 10, 10, 10])");
});

test("the arrow keys move a block through its stack and into the one below", async ({ page }) => {
  const noOutline = workspace(page).getByRole("group", { name: "no outline" });
  await noOutline.focus();
  await page.keyboard.press("ArrowUp");
  await expect(code(page)).toContainText(/noStroke\(\);\s*background/);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(code(page)).toContainText(/noStroke\(\);\s*fill\(/);
  await expect(noOutline).toBeFocused();
});

test("deleting a block removes its code and undo brings it back", async ({ page }) => {
  await expect(code(page)).toContainText("noStroke();");

  const noOutline = workspace(page).getByRole("group", { name: "no outline" });
  await noOutline.focus();
  await page.keyboard.press("Delete");
  await expect(noOutline).toHaveCount(0);
  await expect(code(page)).not.toContainText("noStroke();");

  await page.keyboard.press("ControlOrMeta+z");
  await expect(workspace(page).getByRole("group", { name: "no outline" })).toBeVisible();
  await expect(code(page)).toContainText("noStroke();");
});

test("code typed in the code panel becomes blocks, and broken code pauses them", async ({ page }) => {
  const editor = code(page).getByRole("textbox", { name: "sketch.js" });
  await editor.getByText("noStroke();").click();
  await page.keyboard.press("End");
  await page.keyboard.type("\nnoFill();");
  await expect(workspace(page).getByRole("group", { name: "no fill" })).toBeVisible();

  await page.keyboard.type("(");
  const paused = page.getByRole("status").filter({ hasText: "the blocks are paused" });
  await expect(paused).toBeVisible();
  await expect(page.getByText("Fix 1 error to update the blocks.")).toBeVisible();

  await page.keyboard.press("ControlOrMeta+z");
  await expect(paused).toHaveCount(0);
  await expect(workspace(page).getByRole("group", { name: "no fill" })).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(workspace(page).getByRole("group", { name: "no fill" })).toHaveCount(0);
  await expect(code(page)).not.toContainText("noFill();");
});

test("the code panel suggests the sketch's knob names", async ({ page }) => {
  const editor = code(page).getByRole("textbox", { name: "sketch.js" });
  await editor.getByText("noStroke();").click();
  await page.keyboard.press("End");
  await page.keyboard.type("\nstrokeWeight(P.");
  const suggestions = page.getByRole("listbox", { name: "Completions" });
  await expect(suggestions.getByRole("option").first()).toBeVisible();
  const knob = (await suggestions.getByRole("option").first().textContent())!;
  await expect(page.getByText("Fix 1 error to update the blocks.")).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.type(");");

  await expect(suggestions).toHaveCount(0);
  await expect(code(page)).toContainText(`strokeWeight(P.${knob});`);
});

test("a block let go over the artwork stops following the pointer", async ({ page }) => {
  const art = (await page.locator("iframe.art").boundingBox())!;
  const hat = page.getByRole("group", { name: "draw" }).first();
  const from = (await hat.boundingBox())!;

  await page.mouse.move(from.x + 12, from.y + 8);
  await page.mouse.down();
  await page.mouse.move(art.x + art.width / 2, art.y + art.height / 2, { steps: 10 });
  await page.mouse.up();
  const dropped = await hat.boundingBox();
  await page.mouse.move(from.x + 12, from.y + 8, { steps: 5 });

  expect(await hat.boundingBox()).toEqual(dropped);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`selected code uses Tendril's selection color in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    const editor = code(page).getByRole("textbox", { name: "sketch.js" });
    await editor.click();
    await page.keyboard.press("ControlOrMeta+a");
    await expect(editor).toBeFocused();

    const selection = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--selection"));
    await expect(code(page).locator(".cm-selectionBackground").first()).toHaveCSS("background-color", selection.replace(/([\d.]+)%/, (_, l) => String(+l / 100)));
  });
}

test("undo and redo work right after switching to Play and back", async ({ page }) => {
  const mode = page.getByRole("navigation", { name: "Mode" });
  await workspace(page).getByRole("group", { name: "no outline" }).click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("Delete");
  await expect(code(page)).not.toContainText("noStroke()");

  await mode.getByRole("button", { name: "Play" }).click();
  await expect(workspace(page)).toBeHidden();
  await mode.getByRole("button", { name: "Edit" }).click();
  await expect(code(page)).toContainText("function draw()");
  await expect(code(page)).not.toContainText("noStroke()");

  await page.keyboard.press("ControlOrMeta+z");
  await expect(code(page)).toContainText("noStroke()");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(code(page)).not.toContainText("noStroke()");
});

for (const { kind, typed, message } of [
  { kind: "doesn't parse", typed: "oops(", message: "the blocks are paused" },
  { kind: "stops the sketch", typed: "oops();", message: "The sketch stopped with an error" },
]) {
  test(`undo takes back code that ${kind} after clicking away from it`, async ({ page }) => {
    await code(page).getByRole("textbox", { name: "sketch.js" }).getByText("noStroke();").click();
    await page.keyboard.press("End");
    await page.keyboard.type(`\n${typed}`);
    await expect(page.getByText(message)).toBeVisible();

    const canvas = (await workspace(page).boundingBox())!;
    await page.mouse.click(canvas.x + canvas.width - 20, canvas.y + 20);
    await page.keyboard.press("ControlOrMeta+z");

    await expect(page.getByText(message)).toHaveCount(0);
    await expect(code(page)).not.toContainText("oops");
    await expect(code(page)).toContainText("noStroke();");
  });
}
