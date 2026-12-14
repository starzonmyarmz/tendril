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

test("undo in a text field the sketch made is the field's own", async ({ page }) => {
  const code = `const P = knobs({ size: { type: "range", min: 0, max: 100, step: 1, value: 40, label: "Size" } });
function setup() {
  createCanvas(400, 400);
  if (!select("input")) createInput("").attribute("aria-label", "Name").position(10, 10);
}
`;
  await seedSketch(page, code);
  await page.goto("/");
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  const slider = page.getByRole("slider", { name: "Size" });
  await slider.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuenow", "41");

  const field = page.getByRole("region", { name: "Canvas" }).locator("iframe").contentFrame().getByRole("textbox", { name: "Name" });
  await field.click();
  await page.keyboard.type("moss");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(field).not.toHaveValue("moss");
  await expect(slider).toHaveAttribute("aria-valuenow", "41");
});

test("undo takes back what was changed in Play, from a slider, a menu or the artwork", async ({ page }) => {
  await openKnobsSketch(page);
  const slider = page.getByRole("slider", { name: "Size" });
  const history = page.getByRole("radio", { name: /^History/ });
  for (let i = 0; i < 6; i++) await slider.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuenow", "46");
  await expect(history).toHaveText("History (1)");

  const size = page.getByRole("combobox", { name: "Canvas size" });
  const before = await size.inputValue();
  await size.selectOption({ label: "Wide 16:9 · 1920 × 1080" });
  await expect(size).not.toHaveValue(before);
  await size.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(size).toHaveValue(before);

  await clickArtwork(page);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(slider).toHaveAttribute("aria-valuenow", "40");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(slider).toHaveAttribute("aria-valuenow", "46");
  await expect(history).toHaveText("History (1)");
});

test("ControlOrMeta+N makes one new sketch, but not over a dialog, and keeps what was being typed", async ({ page }) => {
  await openKnobsSketch(page);
  const title = page.getByRole("textbox", { name: "Sketch title" });
  const sketches = page.getByRole("complementary").getByRole("listitem");

  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.press("ControlOrMeta+n");
  await page.keyboard.press("Escape");
  await expect(sketches).toHaveCount(1);

  await title.fill("Pebbles");
  await page.keyboard.press("ControlOrMeta+n");
  await expect(page.getByRole("region", { name: "Block workspace" })).toBeVisible();
  await expect(title).toHaveValue("Untitled No. 2");
  await expect(sketches).toHaveCount(2);
  await expect(sketches.filter({ hasText: "Pebbles" })).toBeVisible();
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
