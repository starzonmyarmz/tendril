import { expect, test } from "@playwright/test";
import { newBlankSketch } from "./helpers";

test("hidden block info comes back from Settings, by keyboard", async ({ page }) => {
  await newBlankSketch(page);
  const info = page.getByRole("complementary", { name: "Block info" });
  const block = page.getByRole("region", { name: "Block workspace" }).getByRole("group", { name: "circle at x y size" });
  await block.click();
  await info.getByRole("button", { name: "Hide these" }).click();
  await expect(info).toBeHidden();
  await expect(page.getByRole("status")).toContainText("turn it back on in Settings");

  await page.getByRole("radio", { name: "Play" }).or(page.getByRole("button", { name: "Play", exact: true })).first().click();
  await page.keyboard.press("ControlOrMeta+,");
  const toggle = page.getByRole("dialog", { name: "Settings" }).getByRole("switch", { name: "Show block info" });
  await expect(toggle).not.toBeChecked();
  await page.keyboard.press("Space");
  await expect(toggle).toBeChecked();
});
