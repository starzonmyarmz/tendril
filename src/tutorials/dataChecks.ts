import type { Block, Workspace } from "../blocks/engine/model";
import { formatNum } from "../data/format";
import { sketchData } from "../data/store";
import { blocksOf, inputContains, numberIn, within } from "./checks";
import type { CheckResult } from "./tutorials";

const LOOP = "data_each_row_numbered";

const inLoop = (b: Block) => within(b, LOOP);
const loopCircles = (ws: Workspace | null) => blocksOf(ws, "shape_circle").filter(inLoop);

/** Every block inside input `input` of `b`, the input's own block first. */
const blocksIn = (b: Block, input: string) => b.getInputTargetBlock(input)?.getDescendants(false) ?? [];

/** The best answer over several blocks: done if any is, else the first that says what's missing. */
function best<T>(items: T[], check: (item: T) => CheckResult): CheckResult {
  const results = items.map(check);
  return results.includes(true) || (results.find((r) => typeof r === "string") ?? false);
}

export function circleForEveryRow(ws: Workspace | null): CheckResult {
  if (loopCircles(ws).length) return true;
  if (!blocksOf(ws, LOOP).length) {
    if (blocksOf(ws, "data_each_row").length) return "That block doesn’t count its rows, and you’ll need the count soon. Use “for each row number n in the data” instead.";
    const loose = ws?.getAllBlocks(false).some((b) => b.type === LOOP);
    return loose ? "The “for each” block is on its own, so it doesn’t run. Drag it into draw, under “fill with”." : false;
  }
  if (blocksOf(ws, "shape_circle").length) return "The circle is outside “for each”, so it’s drawn once. Drag it into the gap.";
  return "“for each” is in place. Now drag a circle from Shapes into its gap.";
}

/** Whether `input` of `b` reads `column`, perhaps through other blocks. `reader` is the kind of block that should read it. */
function readsColumn(b: Block, input: string, column: string, reader = "data_field"): CheckResult {
  const readers = blocksIn(b, input).filter((d) => d.type === reader);
  if (readers.some((d) => d.getFieldValue("FIELD") === column)) return true;
  if (!readers.length) return false;
  return `It reads \`${readers[0].getFieldValue("FIELD")}\` now. Click that name in the block and choose \`${column}\`.`;
}

export const circleReads = (ws: Workspace | null, input: string, column: string) => best(loopCircles(ws), (c) => readsColumn(c, input, column));

function isRowNumber(b: Block) {
  if (b.type !== "variables_get") return false;
  for (let p = b.getSurroundParent(); p; p = p.getSurroundParent()) {
    if (p.type === LOOP) return p.getFieldValue("I") === b.getFieldValue("VAR");
  }
  return false;
}

export function circleUsesRowNumber(ws: Workspace | null): CheckResult {
  return best(loopCircles(ws), (c) => {
    if (blocksIn(c, "X").some(isRowNumber)) return true;
    return blocksIn(c, "X").some((b) => b.type === "variables_get") && "That’s the whole row, not its number. Drop “n” there instead.";
  });
}

type Range = [number, number];

/** The lowest and highest number in a column of the sketch's data. */
function columnRange(column: string): Range | null {
  const field = sketchData()?.schema.fields.find((f) => f.name === column);
  return field?.min != null && field.max != null ? [field.min, field.max] : null;
}

const rowRange = (): Range => [0, (sketchData()?.records.length ?? 1) - 1];

const daysHint = (low: string, high: string) => `The from numbers should be ${low} – ${high}, the coldest and the warmest day.`;
const rowsHint = (low: string, high: string) => `The from numbers should be ${low} – ${high}, the first and the last row.`;
const coverHint = (size: number) => `The to numbers should cover the canvas. Try 0 – ${size}.`;
const flipHint = (size: number) => `The to numbers should be far apart, with the bigger one first. Try ${size - 80} – 80.`;

/**
 * Whether a scale block's numbers put all of `range` on a canvas side `size` long, over at least half of it.
 * A from range a little wider than the data is fine.
 */
function scaleFits(scale: Block, range: Range, size: number, fromHint: typeof daysHint, toHint: typeof coverHint): CheckResult {
  const [a, b, c, d] = ["A", "B", "C", "D"].map((name) => numberIn(scale, name));
  const [low, high] = range;
  const covers = a != null && b != null && a <= low && b >= high && b - a <= 2 * (high - low);
  if (!covers) return fromHint(formatNum(low), formatNum(high));
  const onCanvas = [c, d].every((n) => n != null && n >= 0 && n <= size);
  return (onCanvas && Math.abs(d! - c!) >= size / 2) || toHint(size);
}

const canvasSide = (ws: Workspace | null, side: "W" | "H") => Number(blocksOf(ws, "canvas_setup")[0]?.getFieldValue(side)) || 1080;

const scaleIn = (circle: Block, input: string) => blocksIn(circle, input).find((b) => b.type === "data_map");

export function heightScaled(ws: Workspace | null): CheckResult {
  return best(loopCircles(ws), (c) => {
    const scale = scaleIn(c, "Y");
    if (!scale) return false;
    const reads = readsColumn(scale, "V", "high");
    if (reads === false) return "Now put “high of row” in the scale block’s first slot.";
    if (reads !== true) return reads;
    const range = columnRange("high");
    return !!range && scaleFits(scale, range, canvasSide(ws, "H"), daysHint, coverHint);
  });
}

export function warmDaysOnTop(ws: Workspace | null): CheckResult {
  return best(loopCircles(ws), (c) => {
    const scale = scaleIn(c, "Y");
    const range = columnRange("high");
    if (!scale || !range || readsColumn(scale, "V", "high") !== true) return "This step needs “high of row” in a scale block on the circle’s y. Go back a step to add it.";
    const fits = scaleFits(scale, range, canvasSide(ws, "H"), daysHint, flipHint);
    return fits === true ? numberIn(scale, "C")! > numberIn(scale, "D")! : fits;
  });
}

export function yearFillsWidth(ws: Workspace | null): CheckResult {
  return best(loopCircles(ws), (c) => {
    const scale = scaleIn(c, "X");
    if (!scale) return false;
    if (!blocksIn(scale, "V").some(isRowNumber)) return "Now put “n” in the scale block’s first slot.";
    return scaleFits(scale, rowRange(), canvasSide(ws, "W"), rowsHint, coverHint);
  });
}

function comesBeforeCircle(fill: Block) {
  for (let b = fill.getNextBlock(); b; b = b.getNextBlock()) if (b.type === "shape_circle") return true;
  return false;
}

const usesPalette = (fill: Block) => inputContains(fill, "COLOR", "color_from_palette");

export function fillsFromPalette(ws: Workspace | null): CheckResult {
  const fills = blocksOf(ws, "color_fill");
  const inside = fills.filter(inLoop);
  if (!inside.length) return fills.some(usesPalette) && "The color is in. Now drag “fill with” into the “for each” block, above the circle.";
  if (!inside.some(usesPalette)) return "“fill with” is inside. Now drop “color number 0 of palette” from Color onto its swatch.";
  return inside.some((f) => usesPalette(f) && comesBeforeCircle(f)) || "“fill with” only colors what comes after it. Drag it above the circle.";
}

export function coloredBySky(ws: Workspace | null): CheckResult {
  const numbers = blocksOf(ws, "color_from_palette").filter((p) => inLoop(p) && within(p, "color_fill"));
  return best(numbers, (p) => {
    const reads = readsColumn(p, "INDEX", "sky", "data_category");
    if (reads !== false) return reads;
    return inputContains(p, "INDEX", "data_field") && "The palette needs a number, and `sky` is a word. Use “group number of sky of row” instead.";
  });
}
