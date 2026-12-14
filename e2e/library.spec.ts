import { expect, test, type Page } from "@playwright/test";

const TITLES = ["Moss", "Fern", "Reed", "Ivy", "Sedge", "Clover", "Nettle", "Bramble", "Thistle", "Moss Garden"];

async function openLibrary(page: Page) {
  await page.addInitScript((titles) => {
    if (localStorage.getItem("tendril.browserLibrary")) return;
    const sketch = (title: string, i: number) => [
      `sketch-${i}`,
      {
        files: { "sketch.js": "function setup() {\n  createCanvas(400, 400);\n}\n", "tendril.json": JSON.stringify({ title, seed: 7 }) },
        modified: i + 1,
        thumb: null,
      },
    ];
    localStorage.setItem("tendril.browserLibrary", JSON.stringify(Object.fromEntries(titles.map(sketch))));
  }, TITLES);
  await page.goto("/");
  await page.getByRole("button", { name: "Moss", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Sketch title" })).toHaveValue("Moss");
}

const row = (page: Page, title: string) => page.getByRole("button", { name: title, exact: true });

test("a sketch that isn't open can be renamed and duplicated from its menu", async ({ page }) => {
  await openLibrary(page);
  await row(page, "Fern").click({ button: "right" });
  await page.getByRole("menu", { name: "Fern" }).getByRole("menuitem", { name: "Rename…" }).click();
  const title = page.getByRole("dialog", { name: "Rename sketch" }).getByRole("textbox", { name: "Title" });
  await expect(title).toHaveValue("Fern");
  await title.fill("Bracken");
  await title.press("Enter");
  await expect(row(page, "Bracken")).toBeVisible();
  await expect(row(page, "Fern")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Sketch title" })).toHaveValue("Moss");

  await row(page, "Bracken").hover();
  await page.getByRole("button", { name: "More for Bracken" }).click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await expect(page.getByRole("textbox", { name: "Sketch title" })).toHaveValue("Bracken (copy)");
  await expect(row(page, "Bracken (copy)")).toBeVisible();
});

test("a sketch's menu opens by the pointer, inside the window", async ({ page }) => {
  await openLibrary(page);
  const last = row(page, "Moss");
  await last.scrollIntoViewIfNeeded();
  await last.click({ button: "right", position: { x: 60, y: 10 } });
  const menu = page.getByRole("menu", { name: "Moss" });
  const box = (await menu.boundingBox())!;
  const item = (await last.boundingBox())!;
  expect(Math.abs(box.x - (item.x + 60))).toBeLessThan(2);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});

test("the filter narrows a long list", async ({ page }) => {
  await openLibrary(page);
  await page.getByRole("textbox", { name: "Filter your sketches" }).fill("moss");
  await expect(page.getByRole("complementary").getByRole("listitem")).toHaveText(["Moss Garden", "Moss"]);
});
