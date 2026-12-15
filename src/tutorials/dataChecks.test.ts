// @vitest-environment happy-dom
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { block, buildWorkspaceJson, ensureBlocks, type InputValue } from "../blocks";
import { Workspace, type BlockState } from "../blocks/engine/model";
import { setState } from "../state/store";
import { circleForEveryRow, circleReads, circleUsesRowNumber, coloredBySky, fillsFromPalette, heightFollowsCanvas, heightScaled, warmDaysOnTop, yearFillsWidth } from "./dataChecks";

ensureBlocks();

beforeAll(() => {
  const rows = Array.from({ length: 101 }, (_, i) => ({ high: i / 2 - 10, rain: i % 7, sky: i % 2 ? "fog" : "clear" }));
  setState({ current: { id: "lesson", path: "", files: { "data.json": JSON.stringify(rows) }, meta: { title: "Lesson", seed: 1 } } });
});

afterAll(() => setState({ current: null }));

const variable = (name: string) => block("variables_get", { VAR: name });
const reads = (type: string, column: string) => block(type, { FIELD: column }, { ROW: variable("row") });
const high = () => reads("data_field", "high");
const scale = (V: InputValue, A: number, B: number, C: InputValue, D: InputValue) => block("data_map", {}, { V, A, B, C, D });
const canvasSize = (which: string) => block("canvas_value", { WHICH: which });
const circle = (inputs: Record<string, InputValue> = {}) => block("shape_circle", {}, inputs);
const eachRow = (...DO: BlockState[]) => block("data_each_row_numbered", { ROW: "row", I: "n" }, { DO });
const fill = (COLOR: InputValue) => block("color_fill", {}, { COLOR });
const paletteColor = (INDEX: InputValue) => block("color_from_palette", {}, { INDEX, PALETTE: block("color_palette") });

function program(draw: BlockState[], ...loose: BlockState[]) {
  const ws = new Workspace();
  ws.load(buildWorkspaceJson({ draw }));
  ws.disableOrphans = true;
  for (const b of loose) ws.append(b);
  return ws;
}

const withCircle = (inputs: Record<string, InputValue>) => program([eachRow(circle(inputs))]);

test("nothing is missing, or done, before the learner starts or while the blocks are closed", () => {
  for (const ws of [null, program([fill("#1a1917")])]) {
    for (const check of [circleForEveryRow, circleUsesRowNumber, heightScaled, warmDaysOnTop, heightFollowsCanvas, yearFillsWidth, fillsFromPalette, coloredBySky]) {
      expect(check(ws), check.name).toBe(false);
    }
  }
});

describe("circleForEveryRow", () => {
  test("passes with a circle in the loop", () => {
    expect(circleForEveryRow(program([eachRow(circle())]))).toBe(true);
  });

  test.each([
    ["the loop is loose", program([], eachRow()), /Drag it into draw/],
    ["the loop has no row number", program([block("data_each_row", { ROW: "row" })]), /doesn’t count its rows/],
    ["there's no circle", program([eachRow()]), /drag a circle from Shapes/],
    ["the circle is after the loop", program([eachRow(), circle()]), /outside “for each”/],
  ])("says so when %s", (_case, ws, message) => {
    expect(circleForEveryRow(ws)).toMatch(message);
  });
});

describe("circleReads", () => {
  test("needs the column in that input", () => {
    expect(circleReads(withCircle({ SIZE: reads("data_field", "rain") }), "SIZE", "rain")).toBe(true);
    expect(circleReads(withCircle({ X: reads("data_field", "rain") }), "SIZE", "rain")).toBe(false);
  });

  test("names the column that's there instead", () => {
    expect(circleReads(withCircle({ SIZE: high() }), "SIZE", "rain")).toBe("It reads `high` now. Click that name in the block and choose `rain`.");
  });

  test("one circle that does is enough", () => {
    const ws = program([eachRow(circle({ SIZE: high() }), circle({ SIZE: reads("data_field", "rain") }))]);
    expect(circleReads(ws, "SIZE", "rain")).toBe(true);
  });
});

test("circleUsesRowNumber tells the row's number from the row", () => {
  expect(circleUsesRowNumber(withCircle({ X: variable("n") }))).toBe(true);
  expect(circleUsesRowNumber(withCircle({ X: variable("row") }))).toMatch(/not its number/);
  expect(circleUsesRowNumber(withCircle({ Y: variable("n") }))).toBe(false);
});

describe("heightScaled", () => {
  const check = (y: InputValue) => heightScaled(withCircle({ Y: y }));

  test("passes when every day lands on the canvas, either way up", () => {
    expect(check(scale(high(), -10, 40, 0, 1080))).toBe(true);
    expect(check(scale(high(), -10, 40, 1000, 80))).toBe(true);
    expect(check(scale(high(), -15, 45, 0, 1080))).toBe(true);
  });

  test.each([
    ["the scale block is empty", scale(50, 0, 100, 0, 1080), /put “high of row” in/],
    ["it scales another column", scale(reads("data_field", "rain"), 0, 6, 0, 1080), /reads `rain` now/],
    ["the from range misses some days", scale(high(), 0, 40, 0, 1080), /from numbers should be -10 – 40/],
    ["the from range is far wider than the data", scale(high(), -100, 400, 0, 1080), /from numbers should be -10 – 40/],
    ["the to range goes off the canvas", scale(high(), -10, 40, 0, 5000), /to numbers should cover the canvas/],
    ["the to range is a sliver", scale(high(), -10, 40, 0, 100), /to numbers should cover the canvas/],
  ])("says so when %s", (_case, y, message) => {
    expect(check(y)).toMatch(message);
  });
});

test("the ranges a hint suggests fit the canvas", () => {
  const ws = (inputs: Record<string, InputValue>) => {
    const small = withCircle(inputs);
    const setup = small.getAllBlocks().find((b) => b.type === "canvas_setup")!;
    setup.setFieldValue("W", 800);
    setup.setFieldValue("H", 600);
    return small;
  };
  expect(heightScaled(ws({ Y: scale(high(), -10, 40, 0, 1080) }))).toMatch(/Try 0 – 600\./);
  expect(warmDaysOnTop(ws({ Y: scale(high(), -10, 40, 1000, 80) }))).toMatch(/Try 600 – 0\./);
  expect(yearFillsWidth(ws({ X: scale(variable("n"), 0, 100, 0, 1080) }))).toMatch(/Try 0 – 800\./);
});

describe("warmDaysOnTop", () => {
  const check = (y: InputValue) => warmDaysOnTop(withCircle({ Y: y }));

  test("needs the bigger number first", () => {
    expect(check(scale(high(), -10, 40, 1000, 80))).toBe(true);
    expect(check(scale(high(), -10, 40, 0, 1080))).toBe(false);
  });

  test("says what to type when only one number has changed", () => {
    expect(check(scale(high(), -10, 40, 1000, 1080))).toMatch(/Try 1080 – 0/);
  });

  test("reads the canvas's height from setup", () => {
    expect(check(scale(high(), -10, 40, canvasSize("height"), 0))).toBe(true);
    expect(check(scale(high(), -10, 40, 0, canvasSize("height")))).toBe(false);
  });

  test("points back when the scale block is gone", () => {
    expect(check(high())).toMatch(/Go back a step/);
  });
});

describe("heightFollowsCanvas", () => {
  const check = (y: InputValue) => heightFollowsCanvas(withCircle({ Y: y }));

  test("needs the canvas's height in place of a number", () => {
    expect(check(scale(high(), -10, 40, canvasSize("height"), 0))).toBe(true);
    expect(check(scale(high(), -10, 40, 1080, 0))).toBe(false);
  });

  test("says to choose height when it's width", () => {
    expect(check(scale(high(), -10, 40, canvasSize("width"), 0))).toBe("That’s the canvas’s width. Click `width` and choose `height`.");
  });

  test("points back when the warm days aren't on top", () => {
    expect(check(scale(high(), -10, 40, 0, canvasSize("height")))).toMatch(/Go back a step/);
  });
});

test("yearFillsWidth scales the row's number over the canvas's width", () => {
  const check = (x: InputValue) => yearFillsWidth(withCircle({ X: x }));
  expect(check(scale(variable("n"), 0, 100, 0, canvasSize("width")))).toBe(true);
  expect(check(scale(variable("n"), 0, 100, 0, 1080))).toMatch(/drop “width” from Canvas/);
  expect(check(scale(variable("n"), 0, 100, 0, canvasSize("height")))).toMatch(/Click `height` and choose `width`/);
  expect(check(scale(50, 0, 100, 0, 1080))).toMatch(/put “n” in/);
  expect(check(scale(variable("n"), 0, 10, 0, 1080))).toMatch(/from numbers should be 0 – 100/);
  expect(check(scale(variable("n"), 0, 100, 0, 200))).toMatch(/to numbers should cover the canvas/);
});

test("fillsFromPalette wants the fill in the loop, above the circle, with a palette color", () => {
  expect(fillsFromPalette(program([eachRow(fill(paletteColor(0)), circle())]))).toBe(true);
  expect(fillsFromPalette(program([fill(paletteColor(0)), eachRow(circle())]))).toMatch(/drag “fill with” into/);
  expect(fillsFromPalette(program([eachRow(fill("#1a1917"), circle())]))).toMatch(/drop “color number 0 of palette”/);
  expect(fillsFromPalette(program([eachRow(circle(), fill(paletteColor(0)))]))).toMatch(/Drag it above the circle/);
});

test("coloredBySky needs the group number, not the word", () => {
  const check = (index: InputValue) => coloredBySky(program([eachRow(fill(paletteColor(index)), circle())]));
  expect(check(reads("data_category", "sky"))).toBe(true);
  expect(check(0)).toBe(false);
  expect(check(reads("data_category", "rain"))).toMatch(/choose `sky`/);
  expect(check(reads("data_field", "sky"))).toMatch(/Use “group number of sky of row” instead/);
});
