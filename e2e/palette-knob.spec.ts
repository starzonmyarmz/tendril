import { expect, test } from "@playwright/test";
import { newBlankSketch, storedFile, storedMeta } from "./helpers";

const RISO = ["#ff48b0", "#0078bf", "#ffe800", "#00a95c", "#f4f2ee"];
const HARBOR = ["#1d3557", "#457b9d", "#a8dadc", "#e63946", "#f1faee"];
const written = (colors: string[]) => `palette: [${colors.map((c) => `"${c}"`).join(", ")}]`;

test("a palette picked in the panel can be kept in the block, and one picked in the block shows in the panel", async ({ page }) => {
  await newBlankSketch(page);
  const mode = page.getByRole("navigation", { name: "Mode" });
  const choose = page.getByRole("button", { name: "Choose a palette" });
  const palette = async () => ((await storedMeta(page)).params as Record<string, unknown> | undefined)?.palette;

  await mode.getByRole("button", { name: "Play" }).click();
  await choose.click();
  await page.getByRole("menuitem", { name: "Riso" }).click();
  await expect.poll(palette).toEqual(RISO);
  expect(await storedFile(page, "sketch.js")).not.toContain(written(RISO));

  await page.getByRole("button", { name: "More for Palette" }).click();
  await page.getByRole("menuitem", { name: "Use as default" }).click();
  await expect.poll(() => storedFile(page, "sketch.js")).toContain(written(RISO));
  expect(await storedFile(page, "blocks.json")).toContain(`"C1": "${RISO[0]}"`);

  await mode.getByRole("button", { name: "Edit" }).click();
  await page.getByRole("region", { name: "Block workspace" }).getByRole("button", { name: "Choose a palette" }).click();
  await page.getByRole("menuitem", { name: "Harbor" }).click();
  await expect.poll(() => storedFile(page, "sketch.js")).toContain(written(HARBOR));
  await expect.poll(palette).toEqual(HARBOR);

  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => storedFile(page, "sketch.js")).toContain(written(RISO));
  await expect.poll(palette).toEqual(RISO);
});
