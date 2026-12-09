import { describe, expect, test } from "vitest";
import { block, buildWorkspaceJson, knob, math } from "../blocks/programs";
import { ensureBlocks } from "../blocks/registry";
import { Workspace, type Block, type BlockState } from "../blocks/engine/model";
import { blocksOf, hasBlock, inputContains, isInside, numberIn, within } from "./checks";

ensureBlocks();

function workspace(...tops: BlockState[]) {
  const ws = new Workspace();
  for (const t of tops) ws.append(t);
  return ws;
}

const program = (draw: BlockState[]) => {
  const ws = new Workspace();
  ws.load(buildWorkspaceJson({ draw }));
  return ws;
};

const first = (ws: Workspace, type: string): Block => {
  const b = blocksOf(ws, type)[0];
  if (!b) throw new Error(`no ${type}`);
  return b;
};

describe("blocksOf and hasBlock", () => {
  test("find nothing without a workspace", () => {
    expect(blocksOf(null, "shape_circle")).toEqual([]);
    expect(hasBlock(null, "shape_circle")).toBe(false);
  });

  test("list every block of a type, nested ones included", () => {
    const ws = program([block("repeat_times", {}, { TIMES: 3, DO: [block("shape_circle"), block("shape_circle")] }), block("shape_circle")]);
    expect(blocksOf(ws, "shape_circle")).toHaveLength(3);
    expect(hasBlock(ws, "shape_circle")).toBe(true);
    expect(hasBlock(ws, "shape_square")).toBe(false);
  });

  test("skip loose blocks once the editor disables orphans", () => {
    const ws = workspace(block("shape_circle"));
    expect(hasBlock(ws, "shape_circle")).toBe(true);
    ws.disableOrphans = true;
    expect(hasBlock(ws, "shape_circle")).toBe(false);
  });

  test("still count blocks under a hat when orphans are disabled", () => {
    const ws = program([block("shape_circle")]);
    ws.disableOrphans = true;
    expect(hasBlock(ws, "shape_circle")).toBe(true);
  });
});

describe("within and isInside", () => {
  const ws = program([
    block("repeat_times", {}, { TIMES: 3, DO: [block("color_no_fill"), block("shape_circle", {}, { X: math("ADD", 1, 2), Y: 0, SIZE: 1 })] }),
    block("shape_square"),
  ]);

  test("a block is inside the statement input of an ancestor", () => {
    expect(within(first(ws, "shape_circle"), "repeat_times")).toBe(true);
  });

  test("a block later in the same stack is still inside", () => {
    expect(within(first(ws, "shape_circle"), "canvas_draw")).toBe(true);
    expect(within(first(ws, "color_no_fill"), "repeat_times")).toBe(true);
  });

  test("a value block is inside the block whose input holds it, and that block's ancestors", () => {
    const add = first(ws, "math_arithmetic");
    expect(within(add, "shape_circle")).toBe(true);
    expect(within(add, "repeat_times")).toBe(true);
  });

  test("a block is not inside itself or inside a block it merely follows", () => {
    const repeat = first(ws, "repeat_times");
    expect(within(repeat, "repeat_times")).toBe(false);
    expect(within(first(ws, "shape_square"), "repeat_times")).toBe(false);
  });

  test("a top-level block is inside nothing", () => {
    expect(within(first(ws, "canvas_draw"), "canvas_draw")).toBe(false);
  });

  test("isInside checks any block of the child type", () => {
    expect(isInside(ws, "shape_circle", "repeat_times")).toBe(true);
    expect(isInside(ws, "shape_square", "repeat_times")).toBe(false);
    expect(isInside(ws, "shape_circle", "canvas_setup")).toBe(false);
    expect(isInside(null, "shape_circle", "repeat_times")).toBe(false);
  });
});

describe("numberIn", () => {
  const ws = program([
    block("shape_circle", {}, { X: 12.5, Y: knob("size", 40, 1, 100), SIZE: math("ADD", 1, 2) }),
    block("shape_square", {}, {}),
  ]);
  const circle = () => first(ws, "shape_circle");

  test("reads the number from a plain number input", () => {
    expect(numberIn(circle(), "X")).toBe(12.5);
  });

  test("reads the current value of a knob", () => {
    expect(numberIn(circle(), "Y")).toBe(40);
  });

  test("gives null for other blocks and for empty inputs", () => {
    expect(numberIn(circle(), "SIZE")).toBeNull();
    expect(numberIn(circle(), "NOPE")).toBeNull();
  });

  test("gives null for an input with nothing plugged in", () => {
    expect(numberIn(first(ws, "shape_square"), "X")).toBeNull();
  });
});

describe("inputContains", () => {
  const ws = program([block("shape_circle", {}, { X: math("ADD", 1, math("MULTIPLY", 2, block("random_between", {}, { A: 0, B: 1 }))), Y: 0, SIZE: 1 })]);
  const circle = () => first(ws, "shape_circle");

  test("finds a block of the type anywhere inside an input", () => {
    expect(inputContains(circle(), "X", "random_between")).toBe(true);
    expect(inputContains(circle(), "X", "math_arithmetic")).toBe(true);
  });

  test("is false when the type isn't in that input, even if it is in another", () => {
    expect(inputContains(circle(), "Y", "random_between")).toBe(false);
    expect(inputContains(circle(), "X", "knob_number")).toBe(false);
  });

  test("is false for missing inputs", () => {
    expect(inputContains(circle(), "NOPE", "math_number")).toBe(false);
  });
});
