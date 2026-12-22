/**
 * Whether a key belongs to an input method, like the Enter that confirms a Japanese word, so a field should leave it alone.
 * WebKit sends that Enter after the composition ends, with only its keyCode to tell it apart.
 */
export function isComposing(e: KeyboardEvent) {
  return e.isComposing || e.keyCode === 229;
}
