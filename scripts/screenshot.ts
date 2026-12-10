import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { webkit } from "@playwright/test";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = fileURLToPath(new URL("../docs/tendril.png", import.meta.url));
const width = 1280;
const height = 800;
const margin = { top: 48, side: 64, bottom: 96 };

execFileSync("node", ["scripts/vendor.mjs"], { cwd: root, stdio: "inherit" });
const server = await createServer({ root, logLevel: "error", server: { port: 1440, strictPort: false } });
await server.listen();
const url = server.resolvedUrls!.local[0];
const browser = await webkit.launch();

try {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
  });
  await context.addInitScript(() => localStorage.setItem("tendril.welcomed", "1"));
  const page = await context.newPage();
  await page.goto(url);
  await page.getByRole("button", { name: "Examples and lessons" }).click();
  await page.getByRole("button", { name: /^Block Split/ }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("region", { name: "Block workspace" }).waitFor();
  await page.getByRole("region", { name: "Canvas" }).locator("iframe").contentFrame().locator("canvas").waitFor();
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  const shot = await page.screenshot();

  const frame = await context.newPage();
  await frame.setViewportSize({
    width: width + 2 * margin.side,
    height: height + margin.top + margin.bottom,
  });
  await frame.setContent(`
    <style>
      html, body { margin: 0; background: transparent; }
      img {
        display: block;
        width: ${width}px;
        margin: ${margin.top}px ${margin.side}px ${margin.bottom}px;
        border-radius: 12px;
        outline: 1px solid rgb(0 0 0 / 0.12);
        box-shadow: 0 24px 48px rgb(0 0 0 / 0.22), 0 4px 12px rgb(0 0 0 / 0.12);
      }
    </style>
    <img decoding="sync" src="data:image/png;base64,${shot.toString("base64")}">
  `);
  await frame.locator("img").evaluate((img: HTMLImageElement) => img.decode());
  await frame.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await frame.screenshot({ path: out, omitBackground: true });
  console.log(`Wrote ${out}`);
} finally {
  await browser.close();
  await server.close();
}
