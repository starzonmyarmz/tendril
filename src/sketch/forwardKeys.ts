/** Fields with an undo of their own. */
export const TEXT_FIELDS = "input:not([type=color]), textarea, [contenteditable]";

export type SketchKey = Pick<KeyboardEvent, "key" | "code" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "repeat">;

/** Keys pressed inside a sketch's iframe never reach the app, so the runtime sends the ones the sketch doesn't keep, and they're repeated on the iframe element. */
export function repeatKey(iframe: HTMLIFrameElement | null, key: SketchKey | undefined) {
  if (!key || !iframe || document.activeElement !== iframe) return;
  iframe.dispatchEvent(new KeyboardEvent("keydown", { ...key, bubbles: true, cancelable: true }));
}
