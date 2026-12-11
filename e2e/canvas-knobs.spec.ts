import { expect, test } from "@playwright/test";
import { seedSketch, storedMeta } from "./helpers";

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

test("width on its own in a knob says how to write it", async ({ page }) => {
  await seedSketch(page, sketch("{ min: 0, max: width, value: 10 }"));
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("In knobs(), write () => width instead.");
});
