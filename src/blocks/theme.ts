import * as Blockly from "blockly/core";

/** Category keys. Each maps to a `--cat-*` token (or a neutral ink) and a Blockly block style. */
export type CategoryKey = "canvas" | "shapes" | "repeat" | "random" | "color" | "transform" | "data" | "time" | "knobs" | "math" | "code";

const TOKEN_FOR: Record<CategoryKey, string> = {
  canvas: "--ink-2",
  shapes: "--cat-shapes",
  repeat: "--cat-repeat",
  random: "--cat-random",
  color: "--cat-color",
  transform: "--cat-transform",
  data: "--cat-data",
  time: "--cat-time",
  knobs: "--cat-params",
  math: "--ink-3",
  code: "--ink-2",
};

export const styleFor = (key: CategoryKey) => `tendril_${key}`;

const BUILTIN_STYLES: Record<string, CategoryKey> = {
  logic_blocks: "math",
  math_blocks: "math",
  loop_blocks: "repeat",
  list_blocks: "math",
  text_blocks: "math",
  colour_blocks: "color",
  variable_blocks: "math",
  variable_dynamic_blocks: "math",
  procedure_blocks: "math",
};

function parseColor(raw: string): [number, number, number] {
  const s = raw.trim();
  if (s.startsWith("#")) {
    const h = s.length === 4 ? s.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3") : s;
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }
  const m = s.match(/[\d.]+/g);
  return m ? [Number(m[0]), Number(m[1]), Number(m[2])] : [128, 128, 128];
}

function toHex([r, g, b]: [number, number, number]) {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

function mix(a: string, b: string, t: number) {
  const ca = parseColor(a);
  const cb = parseColor(b);
  return toHex([0, 1, 2].map((i) => ca[i] + (cb[i] - ca[i]) * t) as [number, number, number]);
}

function token(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888888";
}

export function isDark() {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** The resolved tint color for a category, for use outside Blockly (info card dots, previews). */
export function categoryColor(key: CategoryKey) {
  return token(TOKEN_FOR[key]);
}

/** Builds a flat, mostly neutral theme from the app's tokens: a soft tint fill and a tinted outline. */
export function buildTheme() {
  const dark = isDark();
  const base = token("--paper-raised");
  const paper = token("--paper");
  const blockStyles: Record<string, Partial<Blockly.Theme.BlockStyle>> = {};
  const keys = Object.keys(TOKEN_FOR) as CategoryKey[];
  for (const key of keys) {
    const tint = token(TOKEN_FOR[key]);
    blockStyles[styleFor(key)] = {
      colourPrimary: mix(base, tint, dark ? 0.2 : 0.13),
      colourSecondary: mix(base, tint, dark ? 0.1 : 0.06),
      colourTertiary: mix(base, tint, dark ? 0.6 : 0.55),
      hat: key === "canvas" || key === "code" ? "cap" : undefined,
    };
  }
  for (const [name, key] of Object.entries(BUILTIN_STYLES)) blockStyles[name] = blockStyles[styleFor(key)];
  blockStyles.hat_blocks = blockStyles[styleFor("canvas")];

  return Blockly.Theme.defineTheme(dark ? "tendril-dark" : "tendril-light", {
    name: dark ? "tendril-dark" : "tendril-light",
    base: Blockly.Themes.Classic,
    blockStyles: blockStyles as Record<string, Blockly.Theme.BlockStyle>,
    categoryStyles: {},
    componentStyles: {
      workspaceBackgroundColour: paper,
      toolboxBackgroundColour: paper,
      toolboxForegroundColour: token("--ink-2"),
      flyoutBackgroundColour: base,
      flyoutForegroundColour: token("--ink-2"),
      flyoutOpacity: 1,
      scrollbarColour: token("--ink-4"),
      scrollbarOpacity: 0.5,
      insertionMarkerColour: token("--ink"),
      insertionMarkerOpacity: 0.2,
      cursorColour: token("--ink"),
    },
    fontStyle: { family: '"Instrument Sans", system-ui, sans-serif', weight: "500", size: 11.5 },
    startHats: true,
  });
}

class TendrilConstants extends Blockly.zelos.ConstantProvider {
  constructor() {
    super();
    this.CORNER_RADIUS = 6;
    this.SELECTED_GLOW_SIZE = 0.4;
    this.REPLACEMENT_GLOW_SIZE = 1;
    this.FIELD_TEXT_FONTWEIGHT = "500";
  }

  override setDynamicProperties_(theme: Blockly.Theme) {
    super.setDynamicProperties_(theme);
    this.SELECTED_GLOW_COLOUR = token("--ink");
    this.REPLACEMENT_GLOW_COLOUR = token("--ink");
  }
}

class TendrilRenderer extends Blockly.zelos.Renderer {
  protected override makeConstants_() {
    return new TendrilConstants();
  }
}

let registered = false;
export function registerRenderer() {
  if (registered) return;
  registered = true;
  Blockly.blockRendering.register("tendril", TendrilRenderer);
}

export function gridColour() {
  return token("--ink-4");
}
