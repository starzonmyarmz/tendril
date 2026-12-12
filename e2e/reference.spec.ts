import { expect, test } from "@playwright/test";
import { seedSketch } from "./helpers";

const SKETCH = `function setup() {
  createCanvas(...canvasSize(400, 400));
}

function draw() {
  circle(200, 200, osc(40, 110, 3));
}
`;

test("hovering a name in the code says where it comes from and opens the reference at it", async ({ page }) => {
  await seedSketch(page, SKETCH);
  await page.goto("/");
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  await page.getByRole("navigation", { name: "Mode" }).getByRole("button", { name: "Edit" }).click();
  await page.getByRole("button", { name: "Show code" }).click();
  const code = page.getByRole("region", { name: "Code" });

  await code.getByText("circle", { exact: true }).hover();
  await expect(page.getByRole("button", { name: "Open the p5.js reference" })).toBeVisible();

  await code.getByText("osc", { exact: true }).hover();
  await expect(code.getByText("Swings smoothly from")).toBeVisible();
  const opened = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Open the tendril.js reference" }).click();
  const reference = await opened;
  await expect(reference.getByRole("article", { name: "osc" })).toBeInViewport();
});
