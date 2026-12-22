import { expect, test } from "@playwright/test";
import { seedSketch } from "./helpers";

test("a sketch can't reach the app from the canvas, a thumbnail or an export", async ({ page }) => {
  // Each page the sketch runs in tries to leave a mark on the app's page.
  await seedSketch(
    page,
    `try { parent.document.documentElement.dataset.reached = tendril.mode; } catch {}
function setup() {
  createCanvas(...canvasSize(400, 400));
}
function draw() {
  background(random(255));
}
`,
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  // WebKit sometimes never loads p5 in a hidden page, and the next picture waits 15 seconds for that one.
  await expect(page.getByRole("button", { name: /^Seed \d+$/ }).locator("img").first()).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "Export" }).click();
  const dialog = page.getByRole("dialog", { name: "Export" });
  await dialog.getByRole("radio", { name: /^SVG/ }).click();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Save SVG" }).click();
  await download;
  expect(await page.locator("html").getAttribute("data-reached")).toBeNull();
});

test("a sketch runs at full speed before anyone clicks it", async ({ page }) => {
  await seedSketch(page, "function setup() {\n  createCanvas(400, 400);\n}\nfunction draw() {\n  background(240);\n  circle(200 + (frameCount % 50), 200, 80);\n}\n");
  await page.goto("/");
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  const frame = page.getByRole("region", { name: "Canvas" }).locator("iframe").contentFrame();
  await expect(frame.locator("canvas")).toBeVisible();
  const [drawn, shown] = await Promise.all([
    frame.locator("html").evaluate(async () => {
      const count = () => (window as unknown as { frameCount: number }).frameCount;
      const before = count();
      await new Promise((r) => setTimeout(r, 2000));
      return count() - before;
    }),
    page.evaluate(async () => {
      let frames = 0;
      const end = performance.now() + 2000;
      while (performance.now() < end) {
        await new Promise(requestAnimationFrame);
        frames++;
      }
      return frames;
    }),
  ]);
  expect(drawn / Math.min(shown, 120)).toBeGreaterThan(0.6);
});

test("a sketch that keeps things in localStorage still runs", async ({ page }) => {
  await seedSketch(
    page,
    'function setup() {\n  createCanvas(400, 400);\n  storeItem("visits", 3);\n  localStorage.setItem("name", "moss");\n}\nfunction draw() {\n  document.title = localStorage.getItem("name") + getItem("visits");\n}\n',
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  const frame = page.getByRole("region", { name: "Canvas" }).locator("iframe").contentFrame();
  await expect.poll(() => frame.locator("html").evaluate(() => document.title)).toBe("moss3");
  expect(await page.evaluate(() => localStorage.getItem("name"))).toBeNull();
});
