import { beforeAll, describe, expect, test } from "vitest";
import { Workspace, type BlockState } from "./engine/model";
import { canExtract, extractToVariable, nameInUse } from "./extract";
import { block, buildWorkspaceJson, math, v } from "./programs";
import { compileWorkspaceJson, ensureBlocks } from "./registry";

beforeAll(() => ensureBlocks());

const distance = () => block("math_distance", {}, { X1: 0, Y1: 0, X2: 30, Y2: 40 });
const circle = (size: BlockState | number) => block("shape_circle", {}, { X: 1, Y: 2, SIZE: size });

function load(json: object) {
  const ws = new Workspace();
  ws.load(json);
  return ws;
}

const draw = (ws: Workspace) => /function draw\(\) \{\n([\s\S]*?)\n\}/.exec(compileWorkspaceJson(ws.save()))![1];
const find = (ws: Workspace, type: string) => ws.getAllBlocks().find((b) => b.type === type)!;

describe("extractToVariable", () => {
  test("sets the variable just before the statement and reads it in the value's place", () => {
    const ws = load(buildWorkspaceJson({ draw: [block("canvas_background", {}, { COLOR: "#ffffff" }), circle(math("MULTIPLY", distance(), 2))] }));
    extractToVariable(ws, find(ws, "math_distance"), "far");
    expect(draw(ws)).toBe('  background("#ffffff");\n  far = dist(0, 0, 30, 40);\n  circle(1, 2, far * 2);');
  });

  test("goes first inside a block's mouth when the statement is first there", () => {
    const ws = load(buildWorkspaceJson({ draw: [block("repeat_times", { VAR: "i" }, { TIMES: 3, DO: [circle(distance())] })] }));
    extractToVariable(ws, find(ws, "math_distance"), "far");
    expect(draw(ws)).toContain("for (let i = 0; i < 3; i++) {\n    far = dist(0, 0, 30, 40);\n    circle(1, 2, far);\n  }");
  });

  test("is one undo step", () => {
    const ws = load(buildWorkspaceJson({ draw: [circle(distance())] }));
    const before = draw(ws);
    extractToVariable(ws, find(ws, "math_distance"), "far");
    ws.undo();
    expect(draw(ws)).toBe(before);
  });

  test("starts a loose stack with the set block where the stack was", () => {
    const ws = new Workspace();
    const top = ws.append({ ...circle(distance()), x: 120, y: 80 });
    extractToVariable(ws, find(ws, "math_distance"), "far");
    const [first] = ws.getTopBlocks();
    expect(ws.getTopBlocks()).toHaveLength(1);
    expect([first.type, first.x, first.y, first.getNextBlock()]).toEqual(["variables_set", 120, 80, top]);
  });
});

describe("nameInUse", () => {
  test("a name a block already uses, like a grid's x, but not one nothing uses", () => {
    const ws = load(buildWorkspaceJson({ draw: [block("repeat_grid", { X: "x", Y: "y", SIZE: "cell", I: "i" }, { COLS: 4, ROWS: 4, DO: [circle(distance())] })] }));
    ws.ensureVariable("spare");
    expect(nameInUse(ws, "x")).toBe(true);
    expect(nameInUse(ws, "cell")).toBe(true);
    expect(nameInUse(ws, "spare")).toBe(false);
    expect(nameInUse(ws, "far")).toBe(false);
  });
});

describe("canExtract", () => {
  test("only a value in a statement's input", () => {
    const ws = load(buildWorkspaceJson({ draw: [circle(distance())] }));
    expect(canExtract(find(ws, "math_distance"))).toBe(true);
    expect(canExtract(find(ws, "shape_circle"))).toBe(false);
    expect(canExtract(find(ws, "math_number"))).toBe(false);
    expect(canExtract(new Workspace().append(distance()))).toBe(false);
  });

  test("not a value that reads a variable its own block makes, like a branch's length", () => {
    const tree = (shrink: BlockState) => buildWorkspaceJson({ draw: [block("repeat_tree", { LEN: "len", LEVEL: "level" }, { TRUNK: 200, LEVELS: 6, SPREAD: 25, SHRINK: shrink })] });
    const ws = load(tree(math("DIVIDE", v("level"), 10)));
    expect(canExtract(find(ws, "math_arithmetic"))).toBe(false);
    const other = load(tree(math("DIVIDE", v("x"), 10)));
    expect(canExtract(find(other, "math_arithmetic"))).toBe(true);
  });

  test("works with a variable whose name has characters a pattern would read", () => {
    const ws = load(buildWorkspaceJson({ draw: [block("repeat_tree", { LEN: "a(", LEVEL: "[x" }, { TRUNK: 200, LEVELS: 6, SPREAD: 25, SHRINK: math("DIVIDE", v("x"), 10) })] }));
    expect(canExtract(find(ws, "math_arithmetic"))).toBe(true);
  });

  test("only the first condition of an if, since the others aren't always worked out", () => {
    const conditions = { IF0: block("logic_compare", { OP: "LT" }, { A: distance(), B: 1 }), IF1: block("logic_compare", { OP: "GT" }, { A: v("x"), B: 2 }) };
    const ws = load(buildWorkspaceJson({ draw: [{ ...block("controls_if", {}, conditions), extraState: { elseIfCount: 1 } }] }));
    const [first, second] = ws.getAllBlocks().filter((b) => b.type === "logic_compare");
    expect(canExtract(first)).toBe(true);
    expect(canExtract(second)).toBe(false);
  });

  test("not a knob's numbers, which a set block can't go before", () => {
    const ws = load(buildWorkspaceJson({ draw: [circle(v("x"))] }));
    const knob = ws.append(block("knob_number", { NAME: "size" }, { VALUE: distance(), MIN: 0, MAX: 100 }));
    expect(canExtract(knob.getInputTargetBlock("VALUE")!)).toBe(false);
  });
});
