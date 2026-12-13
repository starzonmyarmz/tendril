import { beforeAll, describe, expect, test } from "vitest";
import { describeRows } from "../data/schema";
import { Workspace, type BlockState } from "./engine/model";
import { scaleExample } from "./example";
import { block, v, type InputValue } from "./programs";
import { ensureBlocks } from "./registry";

beforeAll(() => ensureBlocks());

const data = describeRows("weather.json", [
  { high: -0.4, rain: 2, sky: "clear", date: "2025-01-01", tags: ["a"] },
  { high: 35, rain: 0, sky: "rain", date: "2025-01-02", tags: [] },
  { high: null, rain: 12, sky: "rain", date: "2025-01-05", tags: ["a", "b", "c"] },
])!;

const read = (type: string, column: string) => block(type, { FIELD: column }, { ROW: v("row") });
const scale = (V: InputValue, [A, B, C, D]: InputValue[] = [0, 100, 0, 1080]) => block("data_map", {}, { V, A, B, C, D });
const eachRow = (...body: BlockState[]) => block("data_each_row_numbered", { ROW: "row", I: "n" }, { DO: body });
const circleAt = (X: InputValue) => block("shape_circle", {}, { X, Y: 0, SIZE: 10 });

function load(...tops: BlockState[]) {
  const ws = new Workspace();
  for (const t of tops) ws.append(t);
  return { ws, scale: ws.getAllBlocks().find((b) => b.type === "data_map")! };
}

const example = (top: BlockState, row = 0) =>
  scaleExample(load(top).scale, { records: data.records, row, width: 400, height: 200, knobs: { top: 50, ink: "#000000" } });

describe("scaleExample", () => {
  test("scales the picked row's value, backwards ranges too", () => {
    const high = eachRow(circleAt(scale(read("data_field", "high"), [-10, 35, 1000, 80])));
    expect(example(high)).toBe("-0.4 → 803.7");
    expect(example(high, 1)).toBe("35 → 80");
  });

  test.each<[string, InputValue, string]>([
    ["the row's number", v("n"), "1 → 10.8"],
    ["a group number", read("data_category", "sky"), "1 → 10.8"],
    ["the length of a list", read("data_list_length", "tags"), "0 → 0"],
    ["math", block("math_arithmetic", { OP: "MULTIPLY" }, { A: v("n"), B: 50 }), "50 → 540"],
    ["the number of rows", block("data_count"), "3 → 32.4"],
  ])("works out %s", (_, value, text) => {
    expect(example(eachRow(circleAt(scale(value))), 1)).toBe(text);
  });

  test("reads the canvas size and the knobs", () => {
    const ends = [0, 100, block("knob_get", { NAME: "top" }), block("canvas_value", { WHICH: "width" })];
    expect(example(circleAt(scale(50, ends)))).toBe("50 → 225");
  });

  test("says so when a value is empty or isn't a number", () => {
    expect(example(eachRow(circleAt(scale(read("data_field", "high"), [0, 100, 20, 80]))), 2)).toBe("empty → 20");
    expect(example(eachRow(circleAt(scale(read("data_field", "sky")))))).toBe("clear → not a number");
  });

  test.each<[string, BlockState]>([
    ["a random number", circleAt(scale(block("random_between", {}, { A: 0, B: 1 })))],
    ["a whole row", eachRow(circleAt(scale(v("row"))))],
    ["a list", eachRow(circleAt(scale(read("data_field", "tags"))))],
    ["a column that isn't there", eachRow(circleAt(scale(read("data_field", "nope"))))],
    ["a row outside its loop", circleAt(scale(read("data_field", "high")))],
    ["a variable something changes", eachRow(block("variables_set", { VAR: "n" }, { VALUE: 3 }), circleAt(scale(v("n"))))],
    ["a counter of another loop", eachRow(block("repeat_grid", { X: "n" }, { COLS: 3, ROWS: 3, DO: [circleAt(scale(v("n")))] }))],
    ["an empty range", circleAt(block("data_map", {}, { V: 50 }))],
  ])("gives nothing for %s", (_, top) => {
    expect(example(top)).toBeNull();
  });
});
