/** Fields with an undo of their own. */
export const TEXT_FIELDS = "input:not([type=color]), textarea, [contenteditable]";

const TAKES_KEYS = "input, textarea, select, button, a[href], [contenteditable]";

/**
 * Keys pressed inside a sketch's iframe never reach the app, so they're repeated on the iframe element.
 * `sketchUsesKeys` keeps plain keys for the sketch. Shortcuts with ⌘ or Ctrl, and Escape, always go through,
 * except undo and redo in a text field the sketch made.
 */
export function forwardKeys(iframe: HTMLIFrameElement, sketchUsesKeys: () => boolean) {
  iframe.contentWindow?.addEventListener("keydown", (e) => {
    const target = e.target as Element;
    const plain = !e.metaKey && !e.ctrlKey && e.key !== "Escape";
    if (plain && (sketchUsesKeys() || target.closest?.(TAKES_KEYS))) return;
    if (/^[zy]$/i.test(e.key) && target.closest?.(TEXT_FIELDS)) return;
    const { key, code, metaKey, ctrlKey, shiftKey, altKey, repeat } = e;
    const copy = new KeyboardEvent("keydown", { key, code, metaKey, ctrlKey, shiftKey, altKey, repeat, bubbles: true, cancelable: true });
    if (!iframe.dispatchEvent(copy)) e.preventDefault();
  });
}
