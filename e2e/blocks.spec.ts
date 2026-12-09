import { expect, test, type Page } from "@playwright/test";
import { newBlankSketch } from "./helpers";

test.beforeEach(async ({ page }) => {
  await newBlankSketch(page);
  await page.getByRole("button", { name: "Show code" }).click();
});

const code = (page: Page) => page.getByRole("region", { name: "Generated code" });
const workspace = (page: Page) => page.getByRole("region", { name: "Block workspace" });

test("editing a number in a block rewrites sketch.js", async ({ page }) => {
  await expect(code(page)).toContainText("rand(0.3, 0.95)");

  const low = workspace(page).getByRole("textbox", { name: "random between" });
  await low.fill("0.5");
  await low.press("Enter");

  await expect(code(page)).toContainText("rand(0.5, 0.95)");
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

  await expect(code(page)).toContainText(/noStroke\(\);\d+\s*circle\(width \/ 2, height \/ 2, 200\);/);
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
