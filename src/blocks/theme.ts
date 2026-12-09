/** Category keys. Each maps to a `--cat-*` token (or a neutral ink). */
export type CategoryKey = "canvas" | "shapes" | "repeat" | "random" | "color" | "transform" | "data" | "time" | "knobs" | "math" | "code";

export const TOKEN_FOR: Record<CategoryKey, string> = {
  canvas: "--ink",
  shapes: "--cat-shapes",
  repeat: "--cat-repeat",
  random: "--cat-random",
  color: "--cat-color",
  transform: "--cat-transform",
  data: "--cat-data",
  time: "--cat-time",
  knobs: "--cat-params",
  math: "--cat-math",
  code: "--ink-3",
};

/** The `style` name block definitions use for a category. */
export const styleFor = (key: CategoryKey) => `tendril_${key}`;

/** The resolved tint color for a category (info card dots, previews). */
export function categoryColor(key: CategoryKey) {
  return getComputedStyle(document.documentElement).getPropertyValue(TOKEN_FOR[key]).trim() || "#888888";
}
