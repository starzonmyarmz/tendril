import { expect, test, type Page } from "@playwright/test";
import { seedSketch } from "./helpers";

const SETUP = "function setup() {\n  createCanvas(...canvasSize(400, 400));\n}\n";

async function open(page: Page, sketchJs: string, files?: Record<string, string>) {
  await seedSketch(page, sketchJs, files);
  await page.goto("/");
}

async function exportAs(page: Page, format: RegExp, save: string) {
  await page.getByRole("button", { name: "Export" }).click();
  const dialog = page.getByRole("dialog", { name: "Export" });
  await dialog.getByRole("radio", { name: format }).click();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: save }).click();
  const file = await (await download).createReadStream();
  file.setEncoding("utf8");
  let text = "";
  for await (const chunk of file) text += chunk;
  return text;
}

test("an error in draw is shown", async ({ page }) => {
  await open(page, `${SETUP}function draw() {\n  nope();\n}\n`);
  await expect(page.getByRole("alert")).toContainText("nope");
});

test("a canvas size that isn't a number says so", async ({ page }) => {
  await open(page, "const P = knobs({ size: 10 });\nfunction setup() {\n  createCanvas(...canvasSize(1080, P));\n}\nfunction draw() {\n  circle(50, 50, P.size);\n}\n");
  await expect(page.getByRole("alert")).toContainText("The canvas height needs to be a number, such as 800.");
});

test("a function with one of p5's names says to rename it", async ({ page }) => {
  await open(page, `${SETUP}function shape() {}\nfunction draw() {\n  shape();\n}\n`);
  await expect(page.getByRole("alert")).toContainText("p5.js already uses the name shape.");
});

test("SVG export has the sketch's shapes and text, from setup and draw", async ({ page }) => {
  await open(page, 'function setup() {\n  createCanvas(...canvasSize(400, 400));\n  background(200, 0, 0);\n  noLoop();\n}\nfunction draw() {\n  circle(200, 200, 80);\n  text("Hello", 20, 30);\n}\n');
  const svg = await exportAs(page, /^SVG/, "Save SVG");
  expect(svg).toContain('fill="#c80000"');
  expect(svg).toContain("<circle");
  expect(svg).toMatch(/<text[^>]*fill="#000000"[^>]*>Hello<\/text>/);
});

test("an exported HTML file draws on its own", async ({ page, context }) => {
  await open(page, `${SETUP}function draw() {\n  background(0, 0, 200);\n}\n`);
  const html = await exportAs(page, /Single HTML file/, "Save HTML file");
  const exported = await context.newPage();
  await exported.route("https://sketch.test/", (route) => route.fulfill({ contentType: "text/html", body: html }));
  await exported.goto("https://sketch.test/");
  await expect.poll(() => exported.evaluate(() => [...(document.querySelector("canvas")?.getContext("2d")?.getImageData(5, 5, 1, 1).data ?? [])])).toEqual([0, 0, 200, 255]);
});

test("exports load the sketch's data", async ({ page, context }) => {
  const sketch =
    'let rows;\nasync function setup() {\n  rows = await loadJSON("data.json");\n  createCanvas(...canvasSize(400, 400));\n  noStroke();\n  noLoop();\n}\nfunction draw() {\n  background(255);\n  fill(0, 0, 200);\n  for (const row of rows) circle(row.x, 200, 80);\n}\n';
  await open(page, sketch, { "data.json": '[{"x":100},{"x":300}]' });
  const svg = await exportAs(page, /^SVG/, "Save SVG");
  expect(svg.match(/<(circle|ellipse)/g)).toHaveLength(2);

  await page.reload();
  const html = await exportAs(page, /Single HTML file/, "Save HTML file");
  const exported = await context.newPage();
  await exported.route("https://sketch.test/", (route) => route.fulfill({ contentType: "text/html", body: html }));
  await exported.goto("https://sketch.test/");
  await expect
    .poll(() => exported.evaluate(() => [100, 200, 300].map((x) => document.querySelector("canvas")?.getContext("2d")?.getImageData(x, 200, 1, 1).data[0])))
    .toEqual([0, 255, 0]);
});
