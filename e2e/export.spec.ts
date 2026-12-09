import { expect, test } from "@playwright/test";
import { openKnobsSketch } from "./helpers";

test("exporting a single HTML file downloads it in the browser", async ({ page }) => {
  await openKnobsSketch(page);
  await page.getByRole("button", { name: "Export" }).click();

  const dialog = page.getByRole("dialog", { name: "Export" });
  await dialog.getByRole("radio", { name: /Single HTML file/ }).click();
  await expect(dialog.getByRole("radio", { name: /Single HTML file/ })).toHaveAttribute("aria-checked", "true");

  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Save HTML file" }).click();
  expect((await download).suggestedFilename()).toBe("knobs.html");

  await expect(dialog).toBeHidden();
  await expect(page.getByText("Downloaded.")).toBeVisible();
});

test("the web folder export is unavailable outside the desktop app", async ({ page }) => {
  await openKnobsSketch(page);
  await page.getByRole("button", { name: "Export" }).click();
  const dialog = page.getByRole("dialog", { name: "Export" });
  await dialog.getByRole("radio", { name: /Web folder/ }).click();
  await expect(dialog.getByRole("button", { name: "Choose a folder…" })).toBeDisabled();
});
