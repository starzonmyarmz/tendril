import { expect, test } from "@playwright/test";
import { seedSketch, storedMeta } from "./helpers";

const rosette = (jitter: string, distance: string) => `const P = knobs({
  jitter: ${jitter},
  offset: { type: "int", min: 0, max: 300, value: 200 },
});

function setup() {
  createCanvas(...canvasSize(400, 400));
  angleMode(DEGREES);
  rectMode(CENTER);
  noLoop();
}

function draw() {
  background(240);
  translate(width / 2, height / 2);
  for (let i = 0; i < 72; i++) {
    circle(${distance}, 0, 16);
    rotate(360 / 72);
  }
}
`;

test("a knob's range follows another knob while it's dragged, and gives back the value someone set", async ({ page }) => {
  await seedSketch(page, rosette("{ min: 0, max: () => P.offset, value: 0 }", "random(P.jitter, P.offset)"));
  await page.goto("/");
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  const jitter = page.getByRole("slider", { name: "Jitter" });
  const offset = page.getByRole("slider", { name: "Offset" });
  await expect(jitter).toHaveAttribute("aria-valuemax", "200");

  await jitter.focus();
  await jitter.press("End");
  await expect(jitter).toHaveAttribute("aria-valuenow", "200");
  const box = (await offset.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - 5, box.y + box.height / 2, { steps: 20 });
  await expect(jitter).toHaveAttribute("aria-valuemax", "0");
  await expect(jitter).toHaveAttribute("aria-valuenow", "0");
  await page.mouse.move(box.x + box.width + 5, box.y + box.height / 2, { steps: 20 });
  await page.mouse.up();
  await expect(jitter).toHaveAttribute("aria-valuemax", "300");
  await expect(jitter).toHaveAttribute("aria-valuenow", "200");
  await expect.poll(async () => (await storedMeta(page)).params).toEqual({ jitter: 200, offset: 300 });
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("knobs that depend on each other say so", async ({ page }) => {
  const loop = rosette("{ min: 0, max: () => P.offset, value: 0 }", "P.offset").replace("max: 300", "max: () => P.jitter");
  await seedSketch(page, loop);
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("The knobs jitter and offset depend on each other.");
});

test("another knob on its own in a knob says how to write it", async ({ page }) => {
  await seedSketch(page, rosette("{ min: 0, max: P.offset, value: 0 }", "P.offset"));
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText("In knobs(), write () => P.offset instead.");
});

test("a 0 to 1 knob that starts at 1 moves by decimals", async ({ page }) => {
  await seedSketch(page, rosette("{ min: 0, max: 1, value: 1 }", "random(0, P.jitter) * P.offset"));
  await page.goto("/");
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  await page.getByRole("button", { name: /^Jitter: 1/ }).click();
  await page.getByRole("textbox", { name: "Jitter" }).fill("0.25");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await storedMeta(page)).params).toMatchObject({ jitter: 0.25 });
});
