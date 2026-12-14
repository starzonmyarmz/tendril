import { expect, test, type Page } from "@playwright/test";
import { openKnobsSketch, seedSketch } from "./helpers";

const MOVING = `function setup() {
  createCanvas(400, 400);
}
function draw() {
  background(240);
  circle(200 + frameCount % 50, 200, 80);
}
`;

const USES_KEYS = `${MOVING}
let presses = 0;
function keyPressed() {
  presses++;
  document.title = String(presses);
}
`;

const playButton = (page: Page, name: "Play" | "Pause") => page.getByRole("button", { name: `${name} (Space)` });

async function clickArtwork(page: Page) {
  const canvas = page.getByRole("region", { name: "Canvas" }).locator("iframe").contentFrame().locator("canvas");
  await canvas.click();
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("IFRAME");
}

async function openSketch(page: Page, code: string) {
  await seedSketch(page, code);
  await page.goto("/");
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  await expect(playButton(page, "Pause")).toBeVisible();
}

test("shortcuts keep working after clicking the artwork", async ({ page }) => {
  await openSketch(page, MOVING);
  await clickArtwork(page);
  await page.keyboard.press("Space");
  await expect(playButton(page, "Play")).toBeVisible();
  await page.keyboard.press("Space");
  await expect(playButton(page, "Pause")).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("dialog", { name: "Search actions" })).toBeVisible();
});

for (const key of ["Escape", "f"]) {
  test(`${key} leaves focus mode after clicking the artwork`, async ({ page }) => {
    await openSketch(page, MOVING);
    await clickArtwork(page);
    await page.keyboard.press("f");
    await expect(page.getByRole("toolbar", { name: "Playback" })).toBeHidden();
    await clickArtwork(page);
    await page.keyboard.press(key);
    await expect(page.getByRole("toolbar", { name: "Playback" })).toBeVisible();
  });
}

test("a sketch that handles keys keeps the plain ones", async ({ page }) => {
  await openSketch(page, USES_KEYS);
  await clickArtwork(page);
  await page.keyboard.press("Space");
  await page.keyboard.press("f");
  const frame = page.getByRole("region", { name: "Canvas" }).locator("iframe").contentFrame();
  await expect.poll(() => frame.locator("html").evaluate(() => document.title)).toBe("2");
  await expect(playButton(page, "Pause")).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  await expect(page.getByRole("dialog", { name: "Search actions" })).toBeVisible();
});

test("Space presses a button reached by keyboard, and plays or pauses after a click on one", async ({ page }) => {
  await openSketch(page, MOVING);
  await page.getByRole("button", { name: "Hide knobs" }).click();
  await page.keyboard.press("Space");
  await expect(playButton(page, "Play")).toBeVisible();
  await expect(page.getByRole("button", { name: "Show knobs" })).toBeVisible();

  await page.getByRole("button", { name: "Hide library" }).focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: "Show library" })).toBeVisible();
  await expect(playButton(page, "Play")).toBeVisible();
});

test("the title bar comes back on hover in focus mode", async ({ page }) => {
  await openKnobsSketch(page);
  await page.mouse.move(400, 400);
  await page.keyboard.press("f");
  const bar = page.getByRole("banner");
  await expect(bar).toHaveCSS("opacity", "0");
  await page.mouse.move(500, 10);
  await expect(bar).toHaveCSS("opacity", "1");
  await page.getByRole("button", { name: "Show library" }).or(page.getByRole("button", { name: "Hide library" })).click();
  await expect(page.getByRole("slider", { name: "Size" })).toBeVisible();
});
