import { expect, test } from "@playwright/test";
import { seedSketch } from "./helpers";

const SETUP = `function setup() {
  createCanvas(400, 400);
}
`;

const BROKEN = [
  { where: "draw()", line: 6, code: `${SETUP}function draw() {\n  background(240);\n  nope();\n}\n` },
  { where: "a function draw() calls", line: 5, code: `${SETUP}function helper() {\n  nope();\n}\nfunction draw() {\n  helper();\n}\n` },
  { where: "an async setup()", line: 4, code: "async function setup() {\n  createCanvas(400, 400);\n  await Promise.resolve();\n  nope();\n}\n" },
  { where: "a call the runtime turns down", line: 3, code: "function setup() {\n  const size = 'big';\n  createCanvas(size, 400);\n}\n" },
  { where: "code that doesn't parse", line: 5, code: `${SETUP}function draw() {\n  circle(1, 2;\n}\n` },
];

for (const { where, line, code } of BROKEN) {
  test(`an error in ${where} says its line, and shows it in the code`, async ({ page }) => {
    await seedSketch(page, code, { "style.css": "body {\n  margin: 0;\n}\n" });
    await page.goto("/");
    await page.getByRole("button", { name: "Knobs", exact: true }).click();
    const card = page.getByRole("alert");
    await expect(card).toContainText(`The sketch stopped with an error on line ${line}`);
    await expect(card).not.toContainText("Script error.");

    await card.getByRole("button", { name: "Show in code" }).click();
    const editor = page.getByRole("textbox", { name: "sketch.js" });
    await expect(editor).toBeFocused();
    await expect.poll(() => page.evaluate(() => getSelection()!.toString().trim())).toBe(code.split("\n")[line - 1].trim());
  });
}

test("Show in code works again from Edit, and once the code is open", async ({ page }) => {
  await seedSketch(page, BROKEN[0].code);
  await page.goto("/");
  await page.getByRole("button", { name: "Knobs", exact: true }).click();
  const show = page.getByRole("alert").getByRole("button", { name: "Show in code" });
  const selected = () => page.evaluate(() => getSelection()!.toString().trim());
  await show.click();
  await expect.poll(selected).toBe("nope();");
  await page.getByRole("textbox", { name: "sketch.js" }).press("ControlOrMeta+Home");
  await expect.poll(selected).toBe("");
  await show.click();
  await expect.poll(selected).toBe("nope();");
});
