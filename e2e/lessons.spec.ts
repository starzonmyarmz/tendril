import { expect, test, type Locator, type Page } from "@playwright/test";

const LOOP = "for each number in the data";
const CIRCLE = "circle at x y size";
const SCALE = "scale from – to –";
const FILL = "fill with";

type DropSpot = "middle" | "top" | "under";

const blocks = (page: Page) => page.getByRole("region", { name: "Block workspace" });
const card = (page: Page) => page.getByRole("region", { name: "Lesson: Bring your own data" });
const block = (page: Page, name: string) => blocks(page).getByRole("group", { name });
const slot = (parent: Locator, input: string) => parent.locator(`[data-value$=":${input}"]`).first();
const gap = (page: Page) => block(page, LOOP).locator("[data-stmt]");
/** The block a dropped one pushed out of its slot. */
const poppedOut = (page: Page) => page.locator("[data-stack]").last();

async function drag(page: Page, source: Locator, target: Locator, spot: DropSpot = "middle") {
  const from = (await source.boundingBox())!;
  await page.mouse.move(from.x + 12, from.y + 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 30, from.y + 30, { steps: 5 });
  const to = (await target.boundingBox())!;
  const y = { middle: to.y + to.height / 2, top: to.y + 4, under: to.y + to.height + 4 }[spot];
  await page.mouse.move(spot === "middle" ? to.x + to.width / 2 : to.x + 14, y, { steps: 10 });
  await page.mouse.up();
}

async function dragNew(page: Page, category: string, name: string, target: Locator, spot?: DropSpot) {
  await page.getByRole("navigation", { name: "Blocks" }).getByRole("button", { name: category, exact: true }).click();
  await drag(page, page.getByRole("group", { name: category, exact: true }).getByRole("button", { name, exact: true }), target, spot);
}

async function typeIn(parent: Locator, input: string, value: string) {
  const box = slot(parent, input).getByRole("textbox");
  await box.fill(value);
  await box.press("Enter");
}

const expectMissing = (page: Page, text: string) => expect(card(page).getByText(text)).toBeVisible();

async function nextStep(page: Page, title: string) {
  await card(page).getByRole("button", { name: "Next" }).click();
  await expect(card(page).getByRole("heading", { name: title })).toBeVisible();
}

test.use({ viewport: { width: 1440, height: 900 } });

test("the data lesson can be finished by doing what each step says", async ({ page }) => {
  test.slow();
  await page.goto("/");
  await page.getByRole("button", { name: /Bring your own data/ }).click();
  const table = page.getByRole("region", { name: "Data", exact: true });
  await expect(table.getByRole("row", { name: /^0 2025-01-01/ })).toBeVisible();

  await nextStep(page, "A circle for every day");
  await expect(table).toBeHidden();
  await dragNew(page, "Data", LOOP, block(page, FILL), "under");
  await expectMissing(page, "Now drag a circle from Shapes into its gap.");
  await dragNew(page, "Shapes", CIRCLE, gap(page), "top");

  const circle = block(page, CIRCLE);
  await nextStep(page, "Size from the rain");
  await dragNew(page, "Data", "of", slot(circle, "SIZE"));
  await expectMissing(page, "It reads high now. Click that name in the block and choose rain.");
  await slot(circle, "SIZE").getByRole("combobox", { name: "column" }).selectOption("rain");

  await nextStep(page, "Spread out the days");
  await dragNew(page, "Variables", "n", slot(circle, "X"));

  await nextStep(page, "Height from temperature");
  await dragNew(page, "Data", "of", slot(circle, "Y"));

  await nextStep(page, "Scale it to fit");
  await dragNew(page, "Data", SCALE, slot(circle, "Y"));
  await expectMissing(page, "Now put high of row in the scale block’s first slot.");
  await drag(page, poppedOut(page), slot(slot(circle, "Y"), "V"));

  await nextStep(page, "Put warm days on top");
  await typeIn(slot(circle, "Y"), "C", "1080");
  await typeIn(slot(circle, "Y"), "D", "0");

  await nextStep(page, "Follow the canvas");
  await dragNew(page, "Canvas", "width", slot(slot(circle, "Y"), "C"));
  await expectMissing(page, "That’s the canvas’s width. Click width and choose height.");
  await slot(slot(circle, "Y"), "C").getByRole("combobox").selectOption("height");

  await nextStep(page, "Use the whole width");
  await dragNew(page, "Data", SCALE, slot(circle, "X"));
  await expectMissing(page, "Now put n in the scale block’s first slot.");
  await drag(page, poppedOut(page), slot(slot(circle, "X"), "V"));
  await expectMissing(page, "Now drop width from Canvas onto the scale block’s 1080, so the days reach the right edge at any width.");
  await dragNew(page, "Canvas", "width", slot(slot(circle, "X"), "D"));

  await nextStep(page, "Pick from a palette");
  await drag(page, block(page, FILL), gap(page), "top");
  await expectMissing(page, "Now drop color number 0 of palette from Color onto its swatch.");
  await dragNew(page, "Color", "color number of", slot(block(page, FILL), "COLOR"));

  await nextStep(page, "Color by the sky");
  await dragNew(page, "Data", "group number of of", slot(slot(block(page, FILL), "COLOR"), "INDEX"));

  await nextStep(page, "Now bring your own");
  await card(page).getByRole("button", { name: "Open data" }).click();
  await expect(page.getByRole("dialog", { name: "Data" }).getByRole("button", { name: "Choose a file…" })).toBeVisible();
});
