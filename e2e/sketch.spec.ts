import { expect, test } from "@playwright/test";
import { newBlankSketch, openKnobsSketch, seedSketch, storedMeta } from "./helpers";

test("a blank sketch opens in the blocks view and shows up in the library", async ({ page }) => {
  await newBlankSketch(page);

  await expect(page.getByRole("textbox", { name: "Sketch title" })).toHaveValue("Untitled No. 1");
  await expect(page.getByRole("button", { name: "Show code" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Blocks" })).toBeVisible();

  await page.getByRole("button", { name: "Show library" }).click();
  await expect(page.getByRole("button", { name: "Untitled No. 1", exact: true })).toBeVisible();
});

test("renaming a sketch through the title field persists after reload", async ({ page }) => {
  await newBlankSketch(page);

  const title = page.getByRole("textbox", { name: "Sketch title" });
  await title.fill("Moss garden");
  await title.press("Enter");
  await expect(title).toHaveValue("Moss garden");
  await expect.poll(async () => (await storedMeta(page)).title).toBe("Moss garden");

  await page.reload();
  await page.getByRole("button", { name: "Moss garden", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Sketch title" })).toHaveValue("Moss garden");
});

test("right-clicking the canvas shows the frame rate, and keeps it after a reload", async ({ page }) => {
  await openKnobsSketch(page);
  const canvas = page.getByRole("region", { name: "Canvas" }).locator("iframe").contentFrame().locator("canvas");
  await expect(canvas).toBeVisible();

  await canvas.click({ button: "right" });
  const item = page.getByRole("menuitem", { name: "Show frame rate" });
  await expect(item).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(item).toBeHidden();

  await canvas.click({ button: "right" });
  await expect(item).toBeVisible();
  // Chromium takes a frame to stop sending presses to the sketch, so a click right after the menu opens can miss.
  await expect(async () => {
    await canvas.click({ position: { x: 5, y: 5 }, force: true });
    await expect(item).toBeHidden({ timeout: 500 });
  }).toPass();

  await page.getByRole("region", { name: "Canvas" }).click({ button: "right", position: { x: 8, y: 8 } });
  await expect(item).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/ fps$/)).toBeVisible();

  await page.reload();
  await expect(page.getByText(/ fps$/)).toBeVisible();
});

test("Escape cancels a rename", async ({ page }) => {
  await newBlankSketch(page);

  const title = page.getByRole("textbox", { name: "Sketch title" });
  await title.fill("Discarded");
  await title.press("Escape");
  await expect(title).toHaveValue("Untitled No. 1");
});

for (const size of ["Portrait 4:5 · 1080 × 1350", "Wide 16:9 · 1920 × 1080"]) {
  test(`seed thumbnails show the whole canvas at ${size}`, async ({ page }) => {
    await openKnobsSketch(page);
    await page.getByRole("combobox", { name: "Canvas size" }).selectOption({ label: size });
    const [, width, height] = size.match(/(\d+) × (\d+)/)!.map(Number);

    const thumb = page.getByRole("button", { name: /^Seed \d+$/ }).first();
    const image = thumb.locator("img");
    await expect.poll(async () => image.evaluate((img: HTMLImageElement) => img.naturalWidth / img.naturalHeight)).toBeCloseTo(width / height, 1);

    const frame = (await thumb.boundingBox())!;
    const art = (await image.boundingBox())!;
    expect(art.width / art.height).toBeCloseTo(width / height, 1);
    expect(art.x).toBeGreaterThanOrEqual(frame.x - 0.5);
    expect(art.y).toBeGreaterThanOrEqual(frame.y - 0.5);
    expect(art.x + art.width).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
    expect(art.y + art.height).toBeLessThanOrEqual(frame.y + frame.height + 0.5);
  });
}

test("changing a knob updates the seed thumbnails and the library picture", async ({ page }) => {
  await openKnobsSketch(page);
  const pictures = {
    seed: page.getByRole("button", { name: /^Seed \d+$/ }).first().locator("img"),
    library: page.getByRole("button", { name: "Knobs", exact: true }).locator("img"),
  };
  // The share of the picture the circle covers, which grows with the Size knob.
  const inked = (image: typeof pictures.seed) =>
    image.evaluate((img: HTMLImageElement) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 50;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, 50, 50);
      const { data } = ctx.getImageData(0, 0, 50, 50);
      return data.filter((v, i) => i % 4 === 0 && v > 250).length / 2500;
    });

  for (const image of Object.values(pictures)) await expect.poll(() => inked(image)).toBeLessThan(0.15);
  await page.getByRole("slider", { name: "Size" }).press("End");
  for (const image of Object.values(pictures)) await expect.poll(() => inked(image)).toBeGreaterThan(0.3);
});

test("a sketch that stops drawing keeps its last picture in the library", async ({ page }) => {
  await seedSketch(
    page,
    `const P = knobs({ size: { type: "range", min: 0, max: 100, step: 1, value: 40, label: "Size" } });
function setup() {
  createCanvas(400, 400);
  noLoop();
}
function draw() {
  background(240);
  if (P.size === 100) throw new Error("Too big");
  circle(200, 200, P.size * 3);
}
`,
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  const picture = page.getByRole("button", { name: "Knobs", exact: true }).locator("img");
  await expect(picture).toBeVisible();
  const before = await picture.getAttribute("src");

  await page.getByRole("slider", { name: "Size" }).press("End");
  await expect(page.getByText("Too big")).toBeVisible();
  await page.waitForTimeout(2000);
  expect(await picture.getAttribute("src")).toBe(before);
});

test("example pictures fill their squares, whatever the canvas size", async ({ page }) => {
  await page.goto("/");
  for (const name of [/^Flow Field/, /^Packed Circles/]) {
    const card = page.getByRole("button", { name });
    await card.scrollIntoViewIfNeeded();
    const image = card.locator("img");
    await expect(image).toBeVisible();
    const art = (await image.boundingBox())!;
    const frame = (await image.locator("..").boundingBox())!;
    expect(frame.width / frame.height).toBeCloseTo(1, 1);
    expect(art.width).toBeGreaterThan(frame.width);
    expect(art.height).toBeGreaterThan(frame.height);
  }
});

test("blocks read from code open in a column, without overlapping", async ({ page }) => {
  await seedSketch(
    page,
    "function setup() {\n  createCanvas(...canvasSize(400, 400));\n  angleMode(DEGREES);\n  rectMode(CENTER);\n  noLoop();\n}\n\nfunction draw() {\n  background(240);\n}\n",
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const workspace = page.getByRole("region", { name: "Block workspace" });
  const setup = (await workspace.getByRole("group", { name: "setup canvas × as" }).boundingBox())!;
  const draw = (await workspace.getByRole("group", { name: "draw", exact: true }).boundingBox())!;

  expect(draw.y).toBeGreaterThanOrEqual(setup.y + setup.height);
});
