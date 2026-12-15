import { expect, type Page } from "@playwright/test";

const LIBRARY_KEY = "tendril.browserLibrary";

const KNOBS_SKETCH = `const P = knobs({
  size: { type: "range", min: 0, max: 100, step: 1, value: 40, label: "Size" },
  wavy: { type: "bool", value: false, label: "Wavy" },
  mode: { type: "choice", options: ["dots", "lines"], value: "dots", label: "Mode" },
});

function setup() {
  createCanvas(...canvasSize(400, 400));
  noLoop();
}

function draw() {
  background(240);
  circle(width / 2 + random(-10, 10), height / 2, P.size * 3);
}
`;

export const seedKnobsSketch = (page: Page, { random = true } = {}) => seedSketch(page, random ? KNOBS_SKETCH : KNOBS_SKETCH.replace("random(-10, 10)", "0"));

export async function seedSketch(page: Page, sketchJs: string, more: Record<string, string> = {}) {
  const files = {
    ...more,
    "sketch.js": sketchJs,
    "tendril.json": JSON.stringify({ title: "Knobs", seed: 7 }),
  };
  await page.addInitScript(
    ([key, filesJson]) => {
      if (localStorage.getItem(key) !== null) return;
      const lib = { knobs: { files: JSON.parse(filesJson), modified: 1, thumb: null } };
      localStorage.setItem(key, JSON.stringify(lib));
    },
    [LIBRARY_KEY, JSON.stringify(files)],
  );
}

export async function openKnobsSketch(page: Page, opts: { random?: boolean } = {}) {
  await seedKnobsSketch(page, opts);
  await page.goto("/");
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  await expect(page.getByRole("slider", { name: "Size" })).toBeVisible();
}

export async function newBlankSketch(page: Page) {
  await page.goto("/");
  await page.getByRole("main").getByRole("button", { name: "New sketch" }).click();
  await expect(page.getByRole("region", { name: "Block workspace" })).toBeVisible();
}

export async function openDotGrid(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /^Dot Grid/ }).click();
  await page.getByRole("navigation", { name: "Mode" }).getByRole("button", { name: "Edit" }).click();
  await expect(page.getByRole("region", { name: "Block workspace" })).toBeVisible();
}

export async function storedFile(page: Page, name: string) {
  return page.evaluate(
    ([key, file]) => {
      const lib = JSON.parse(localStorage.getItem(key) || "{}");
      const first = Object.values(lib)[0] as { files: Record<string, string> } | undefined;
      return first?.files[file] ?? "";
    },
    [LIBRARY_KEY, name],
  );
}

export async function storedMeta(page: Page) {
  return JSON.parse((await storedFile(page, "tendril.json")) || "{}") as Record<string, unknown>;
}
