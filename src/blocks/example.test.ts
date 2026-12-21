import { beforeAll, describe, expect, test } from "vitest";
import { describeRows } from "../data/schema";
import { decompile } from "./decompile";
import { Workspace, type BlockState, type WorkspaceState } from "./engine/model";
import { fillScaleRange, scaleExample } from "./example";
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
    ["a constrain with its ends swapped, as p5 does", block("math_constrain", {}, { VALUE: 50, LOW: 100, HIGH: 0 }), "100 → 1,080"],
    ["a distance", block("math_distance", {}, { X1: 0, Y1: 0, X2: 30, Y2: 40 }), "50 → 540"],
    ["the number of rows", block("data_count"), "3 → 32.4"],
  ])("works out %s", (_, value, text) => {
    expect(example(eachRow(circleAt(scale(value))), 1)).toBe(text);
  });

  test("stops at the ends when it stays in range", () => {
    const stays = (value: number) => block("data_map", { CLAMP: "TRUE" }, { V: value, A: 0, B: 100, C: 1080, D: 0 });
    expect(example(circleAt(stays(150)))).toBe("150 → 0");
    expect(example(circleAt(stays(-50)))).toBe("-50 → 1,080");
    expect(example(circleAt(stays(50)))).toBe("50 → 540");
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

describe("fillScaleRange", () => {
  const from = (top: BlockState, rows: typeof data | null = data) => {
    const b = load(top).scale;
    fillScaleRange(b.getInputTargetBlock("V")!, rows);
    return ["A", "B"].map((name) => b.getInputTargetBlock(name)!.getFieldValue("NUM"));
  };

  test.each<[string, InputValue, number[]]>([
    ["a column's lowest and highest", read("data_field", "high"), [-0.4, 35]],
    ["its first and last day", read("data_days", "date"), [20089, 20093]],
    ["its first and last group", read("data_category", "sky"), [0, 1]],
    ["its shortest and longest list", read("data_list_length", "tags"), [0, 3]],
    ["the first and last row", v("n"), [0, 2]],
  ])("fills in %s", (_, value, range) => {
    expect(from(eachRow(circleAt(scale(value))))).toEqual(range);
  });

  test("replaces a range another column filled in, but not one someone typed", () => {
    expect(from(eachRow(circleAt(scale(read("data_field", "rain"), [-0.4, 35, 0, 1]))))).toEqual([0, 12]);
    expect(from(eachRow(circleAt(scale(read("data_field", "rain"), [-10, 35, 0, 1]))))).toEqual([-10, 35]);
  });

  test("leaves the range alone without numbers to fill in", () => {
    expect(from(eachRow(circleAt(scale(read("data_field", "sky")))))).toEqual([0, 100]);
    expect(from(eachRow(circleAt(scale(read("data_field", "high")))), null)).toEqual([0, 100]);
  });

  test("works on blocks read from code", () => {
    const ws = new Workspace();
    ws.load(decompile("function draw() {\n  for (let n = 0; n < data().length; n++) {\n    const row = data()[n];\n    circle(map(n, 0, 100, 0, 1080), 1, 1);\n  }\n}\n") as WorkspaceState);
    const b = ws.getAllBlocks().find((c) => c.type === "data_map")!;
    fillScaleRange(b.getInputTargetBlock("V")!, data);
    expect(b.getInputTargetBlock("B")!.getFieldValue("NUM")).toBe(2);
  });
});
