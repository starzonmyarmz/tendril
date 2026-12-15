import { expect, test } from "@playwright/test";
import { newBlankSketch, openDotGrid, seedSketch, storedMeta } from "./helpers";

const sketch = (knob: string) => `const P = knobs({
  x: ${knob},
  size: { type: "int", min: 10, max: 100, value: 40 },
});

function setup() {
  createCanvas(...canvasSize(400, 400));
  noLoop();
}

function draw() {
  background(240);
  circle(P.x, height / 2, P.size);
}
`;

test("a knob that depends on the canvas follows its size until it's moved", async ({ page }) => {
  await seedSketch(page, sketch('{ type: "int", min: 0, max: () => width, value: () => width / 2 }'));
  await page.goto("/");
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  const x = page.getByRole("slider", { name: "X" });
  const size = page.getByRole("combobox", { name: "Canvas size" });
  await expect(x).toHaveAttribute("aria-valuemax", "400");
  await expect(x).toHaveAttribute("aria-valuenow", "200");

  await size.selectOption({ label: "Square · 1080 × 1080" });
  await expect(x).toHaveAttribute("aria-valuemax", "1080");
  await expect(x).toHaveAttribute("aria-valuenow", "540");

  await x.focus();
  await x.press("Home");
  await size.selectOption({ label: "Wide 16:9 · 1920 × 1080" });
  await expect(x).toHaveAttribute("aria-valuemax", "1920");
  await expect(x).toHaveAttribute("aria-valuenow", "0");
  await expect.poll(async () => (await storedMeta(page)).params).toEqual({ x: 0, size: 40 });
});

test("a size picked in Play is the setup block's size in Edit, and the other way around", async ({ page }) => {
  await newBlankSketch(page);
  const mode = page.getByRole("navigation", { name: "Mode" });
  const workspace = page.getByRole("region", { name: "Block workspace" });
  const size = page.getByRole("combobox", { name: "Canvas size" });
  await mode.getByRole("button", { name: "Play" }).click();
  await size.selectOption({ label: "Portrait 4:5 · 1080 × 1350" });

  await mode.getByRole("button", { name: "Edit" }).click();
  const height = workspace.getByRole("textbox", { name: "×" });
  await expect(height).toHaveValue("1350");
  await height.fill("1080");
  await height.press("Enter");

  await mode.getByRole("button", { name: "Play" }).click();
  await expect(size.locator("option:checked")).toHaveText("Square · 1080 × 1080");
});

test("width on its own in a knob says how to write it", async ({ page }) => {
  await seedSketch(page, sketch("{ min: 0, max: width, value: 10 }"));
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("In knobs(), write () => width instead.");
});

test("width dragged onto a knob's number ties the knob to the canvas", async ({ page }) => {
  await openDotGrid(page);
  await page.getByRole("button", { name: "Show code" }).click();
  const workspace = page.getByRole("region", { name: "Block workspace" });
  const toolbox = page.getByRole("navigation", { name: "Blocks" });
  await toolbox.getByRole("button", { name: "Canvas" }).click();
  const width = workspace.getByRole("button").filter({ has: page.getByRole("combobox") }).last();
  const max = workspace.getByRole("group", { name: "knob from to" }).first().getByRole("textbox").last();
  const from = (await width.boundingBox())!;
  await page.mouse.move(from.x + 4, from.y + 4);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 40, { steps: 5 });
  const to = (await max.boundingBox())!;
  await page.mouse.move(to.x + 6, to.y + 6, { steps: 10 });
  await page.mouse.up();

  await expect(page.getByRole("region", { name: "Code" })).toContainText("count: { min: 2, max: () => width, value: 9 }");
  await expect(workspace.getByRole("group", { name: "knob from to" }).first().getByRole("combobox")).toHaveValue("width");
});
