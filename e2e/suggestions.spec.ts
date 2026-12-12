import { expect, test } from "@playwright/test";
import { seedSketch, storedFile } from "./helpers";

const SKETCH = `const P = knobs({
  paper: "#f4f2ee",
  gap: { type: "int", min: 1, max: 9, value: 3 },
});

function setup() {
  createCanvas(...canvasSize(400, 400));
  angleMode(DEGREES);
  rectMode(CENTER);
  loopLength(6);
}

function draw() {
  background(P.paper);
  circle(80, 200, 40);
  circle(160, 200, 40);
  circle(240, 200, 40);
  circle(320, 200, 40);
}
`;

test("suggestions rewrite the code and the blocks, and undo puts them back", async ({ page }) => {
  await seedSketch(page, SKETCH);
  await page.goto("/");
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  await page.getByRole("navigation", { name: "Mode" }).getByRole("button", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Show code" }).click();
  await page.getByRole("button", { name: "3 suggestions" }).click();

  const list = page.getByRole("list", { name: "Suggestions" });
  await list.getByRole("button", { name: "Use a loop" }).click();
  await expect(page.getByRole("region", { name: "Code" })).toContainText("circle(80 + i * 80, 200, 40);");
  await expect(page.getByRole("region", { name: "Block workspace" }).getByRole("group", { name: "repeat times, counting with" })).toBeVisible();
  await page.keyboard.press("Shift+End");
  expect(await page.evaluate(() => getSelection()!.toString())).toBe("for (let i = 0; i < 4; i++) {");

  await list.getByRole("button", { name: "Add noLoop()" }).click();
  await list.getByRole("button", { name: "Remove knob" }).click();
  await expect(list).toBeHidden();
  await expect.poll(() => storedFile(page, "sketch.js")).not.toContain("gap");

  for (let i = 0; i < 3; i++) await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => storedFile(page, "sketch.js")).toBe(SKETCH);
});
