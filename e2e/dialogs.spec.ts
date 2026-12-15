import { expect, test, type Page } from "@playwright/test";
import { newBlankSketch, openKnobsSketch } from "./helpers";

const dialogNamed = (page: Page, name: string) => page.getByRole("dialog", { name });

/** The app's own store: the dev server hands a page's import the module the app already runs. */
const STORE = "/src/state/store.ts";

async function openRename(page: Page) {
  await openKnobsSketch(page);
  await page.evaluate(async (store) => (await import(store)).actions.openDialog("rename"), STORE);
  await expect(dialogNamed(page, "Rename sketch").getByRole("textbox", { name: "Title" })).toBeFocused();
}

test("the page behind a dialog can't be reached by keyboard", async ({ page }) => {
  await openRename(page);
  const reached = new Set<string>();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    reached.add(
      await page.evaluate(() => {
        const el = document.activeElement!;
        return el === document.body || el.closest("dialog") ? "dialog" : el.outerHTML;
      }),
    );
  }
  expect([...reached]).toEqual(["dialog"]);
});

test("closing a dialog gives focus back", async ({ page }) => {
  await openKnobsSketch(page);
  const slider = page.getByRole("slider", { name: "Size" });
  await slider.focus();
  await page.keyboard.press("ControlOrMeta+e");
  await expect(dialogNamed(page, "Export")).toBeVisible();
  await expect(slider).not.toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialogNamed(page, "Export")).toBeHidden();
  await expect(slider).toBeFocused();
});

test("a press outside closes a dialog, and one inside doesn't", async ({ page }) => {
  await openRename(page);
  const dialog = dialogNamed(page, "Rename sketch");
  const box = (await dialog.boundingBox())!;
  await dialog.evaluate((el) => {
    const { left, top, width } = el.getBoundingClientRect();
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: left + width / 2, clientY: top + 0.5 }));
  });
  await dialog.getByRole("heading", { name: "Rename sketch" }).click();
  await expect(dialog).toBeVisible();
  await page.mouse.click(box.x - 20, box.y + 20);
  await expect(dialog).toBeHidden();
});

test("Escape can't close the update dialog while it installs", async ({ page }) => {
  await openKnobsSketch(page);
  await page.evaluate(async (store) => {
    const update = { version: "9.9.9", currentVersion: "1.0.0", downloadAndInstall: () => new Promise(() => {}) };
    (await import(store)).actions.openDialog("update", { update });
  }, STORE);
  const dialog = dialogNamed(page, "Update available");
  await dialog.getByRole("button", { name: "Install and restart" }).click();
  await expect(dialog.getByRole("button", { name: "Installing…" })).toBeDisabled();
  for (let i = 0; i < 4; i++) await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
});

test("a message shows over an open dialog, and its button works", async ({ page }) => {
  await openRename(page);
  await page.evaluate(async (store) => (await import(store)).toast("Hidden", "info", { label: "Undo", run: () => (document.title = "undone") }), STORE);
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(page).toHaveTitle("undone");
  await expect(dialogNamed(page, "Rename sketch")).toBeVisible();
});

test("the command palette doesn't open behind a dialog", async ({ page }) => {
  await openRename(page);
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.press("Escape");
  await expect(dialogNamed(page, "Rename sketch")).toBeHidden();
  await expect(dialogNamed(page, "Search actions")).toHaveCount(0);
});

test("finishing a block prompt puts focus back in the editor", async ({ page }) => {
  await newBlankSketch(page);
  await page.getByRole("region", { name: "Block workspace" }).getByRole("group", { name: "circle at x y size" }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Add comment" }).click();
  const prompt = dialogNamed(page, "Add comment");
  await expect(prompt.getByRole("textbox", { name: "Add comment" })).toBeFocused();
  await page.keyboard.type("hi");
  await prompt.getByRole("button", { name: "OK" }).click();
  await expect(prompt).toBeHidden();
  expect(await page.evaluate(() => document.activeElement!.className)).toContain("blocks-editor");
});
