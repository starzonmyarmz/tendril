import { describe, expect, test } from "vitest";
import { block, chain } from "./programs";
import { compileWorkspaceJson, ensureBlocks, upgradeState } from "./registry";
import { Workspace, type BlockState } from "./engine/model";
import { freeKnob, knobNames, numberKnob, wouldLoop } from "./defs/knobs";

ensureBlocks();

const state = (...tops: BlockState[]) => ({ blocks: { languageVersion: 0, blocks: tops } });
const types = (s: BlockState | undefined): string[] => (s ? [s.type, ...types(s.next?.block)] : []);
const oldKnob = (name: string, value: number) => block("knob_number", { NAME: name, VALUE: value, MIN: 0, MAX: 100 });

/** blocks.json from before the knobs block: knobs sat where their values were used. */
const legacy = () =>
  state(
    { ...block("canvas_setup", { W: 400, H: 400, MODE: "still" }), x: 0, y: 0 },
    {
      ...block("canvas_draw", {}, {
        DO: [
          block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "paper", COLOR: "#f4f2ee" }) }),
          block("shape_circle", {}, { X: oldKnob("x", 10), Y: oldKnob("y", 20), SIZE: oldKnob("x", 99) }),
        ],
      }),
      x: 0,
      y: 200,
    },
  );

describe("older blocks.json", () => {
  test("knobs move into the knobs block, and their name blocks take their place", () => {
    const up = upgradeState(legacy());
    const [list] = up.blocks!.blocks!;
    expect(list.type).toBe("knob_list");
    expect(types(list.inputs?.DO?.block)).toEqual(["knob_color", "knob_number", "knob_number"]);
    const ws = new Workspace();
    ws.load(up);
    expect(knobNames(ws)).toEqual(["paper", "x", "y"]);
    expect(ws.getAllBlocks().filter((b) => b.type === "knob_get").map((b) => b.getFieldValue("NAME"))).toEqual(["paper", "x", "y", "x"]);
  });

  test("compile to the code they did before", () => {
    expect(compileWorkspaceJson(legacy())).toBe(
      [
        "const P = knobs({",
        '  paper: "#f4f2ee",',
        '  x: { type: "int", min: 0, max: 100, value: 10 },',
        '  y: { type: "int", min: 0, max: 100, value: 20 },',
        "});",
        "",
        "function setup() {",
        "  createCanvas(...canvasSize(400, 400));",
        "  angleMode(DEGREES);",
        "  rectMode(CENTER);",
        "  noLoop();",
        "}",
        "",
        "function draw() {",
        "  background(P.paper);",
        "  circle(P.x, P.y, P.x);",
        "}",
        "",
      ].join("\n"),
    );
  });

  test("the knobs block read from code keeps its lines, and is renamed", () => {
    const hat = { type: "code_params", x: 0, y: 0, inputs: { DO: { block: chain([block("code_line", { CODE: "size: 10," })]) } } };
    const fn = { type: "code_function", x: 0, y: 100, fields: { HEADER: "function draw()" }, inputs: { DO: { block: block("shape_circle", {}, { X: oldKnob("gap", 5) }) } } };
    const up = upgradeState(state(hat, fn));
    expect(up.blocks!.blocks!.map((t) => t.type)).toEqual(["knob_list", "code_function"]);
    expect(types(up.blocks!.blocks![0].inputs?.DO?.block)).toEqual(["code_line", "knob_number"]);
  });

  test("upgrading is a no-op on blocks that are up to date", () => {
    const once = upgradeState(legacy());
    expect(upgradeState(once)).toBe(once);
  });
});

describe("number knobs", () => {
  const list = (...knobs: BlockState[]) => state({ type: "knob_list", x: 0, y: 0, inputs: { DO: { block: chain(knobs) } } });
  const plug = (knob: BlockState, name: string, b: BlockState): BlockState => ({ ...knob, inputs: { ...knob.inputs, [name]: { ...knob.inputs![name], block: b } } });

  test("numbers saved as fields become inputs, and compile to the same code", () => {
    const old = list(block("knob_number", { NAME: "size", VALUE: 12.5, MIN: 2, MAX: 30 }));
    const knob = upgradeState(old).blocks!.blocks![0].inputs!.DO.block!;
    expect(knob.fields).toEqual({ NAME: "size" });
    expect(knob.inputs?.VALUE.shadow).toEqual({ type: "math_number", fields: { NUM: 12.5 } });
    expect(compileWorkspaceJson(old)).toContain("size: { min: 2, max: 30, value: 12.5 },");
  });

  test("canvas values and sums of them are written as functions", () => {
    const half = block("math_arithmetic", { OP: "MINUS" }, { A: block("canvas_value", { WHICH: "width" }), B: 40 });
    const x = plug(plug(numberKnob("x", { MIN: 0 }), "MAX", half), "VALUE", block("canvas_value", { WHICH: "cx" }));
    expect(compileWorkspaceJson(list(x))).toContain("x: { min: 0, max: () => width - 40, value: () => width / 2 },");
  });

  test("another knob is written as a function", () => {
    const jitter = plug(numberKnob("jitter", { MIN: 0, VALUE: 0 }), "MAX", block("knob_get", { NAME: "offset" }));
    expect(compileWorkspaceJson(list(jitter, numberKnob("offset")))).toContain("jitter: { min: 0, max: () => P.offset, value: 0 },");
  });

  test("a knob can't read itself, or one that reads it back", () => {
    const reads = (name: string, other: string) => plug(numberKnob(name), "MAX", block("knob_get", { NAME: other }));
    const ws = new Workspace();
    ws.load(list(reads("a", "b"), reads("b", "c"), numberKnob("c"), numberKnob("d")));
    const knob = (name: string) => ws.getAllBlocks().find((b) => b.type === "knob_number" && b.getFieldValue("NAME") === name)!;
    expect(["a", "b", "c", "d"].filter((n) => wouldLoop(ws, knob("c"), n))).toEqual(["a", "b", "c"]);
    expect(["a", "b", "c", "d"].filter((n) => wouldLoop(ws, knob("a"), n))).toEqual(["a"]);
    expect(wouldLoop(ws, knob("a").getInputTargetBlock("MAX")!, "a")).toBe(true);
    expect(wouldLoop(ws, ws.append(block("shape_circle")), "a")).toBe(false);
  });

  test.each([0, 0.5, 1])("from 0 to 1 takes decimals, even when it starts at %s", (value) => {
    expect(compileWorkspaceJson(list(numberKnob("a", { MIN: 0, MAX: 1, VALUE: value })))).toContain(`a: { min: 0, max: 1, value: ${value} },`);
  });

  test("when two knobs share a name, the first one is the one that counts for loops", () => {
    const reads = (name: string, other: string) => plug(numberKnob(name), "MAX", block("knob_get", { NAME: other }));
    const loops = (...knobs: BlockState[]) => {
      const ws = new Workspace();
      ws.load(list(...knobs, numberKnob("b")));
      return wouldLoop(ws, ws.getAllBlocks().find((b) => b.getFieldValue("NAME") === "b" && b.type === "knob_number")!, "a");
    };
    expect(loops(reads("a", "b"), numberKnob("a"))).toBe(true);
    expect(loops(numberKnob("a"), reads("a", "b"))).toBe(false);
  });

  test("a value outside the range is moved into it", () => {
    expect(compileWorkspaceJson(list(numberKnob("a", { VALUE: 500 })))).toContain('a: { type: "int", min: 10, max: 200, value: 200 },');
  });
});

describe("a new number knob", () => {
  const named = (...names: string[]) => {
    const ws = new Workspace();
    if (names.length) ws.load(state({ type: "knob_list", x: 0, y: 0, inputs: { DO: { block: chain(names.map((n) => numberKnob(n))) } } }));
    return ws;
  };
  const next = (...names: string[]) => freeKnob(named(...names), numberKnob("count"));

  test("is a count, or the most common name that's free", () => {
    expect(next().fields?.NAME).toBe("count");
    expect(next("size").fields?.NAME).toBe("count");
    expect(next("count").fields?.NAME).toBe("size");
    expect(next("count", "size").fields?.NAME).toBe("spacing");
  });

  test("has numbers that suit its name", () => {
    expect(next("count", "size", "spacing", "weight")).toEqual(numberKnob("angle", { VALUE: 45, MIN: 0, MAX: 360 }));
  });

  test("gets a number once every name is taken", () => {
    expect(next("count", "size", "spacing", "weight", "angle", "margin", "amount").fields?.NAME).toBe("count2");
  });
});

describe("knobs block", () => {
  test("a name used twice is declared once", () => {
    const list = { type: "knob_list", x: 0, y: 0, inputs: { DO: { block: chain([oldKnob("a", 1), oldKnob("a", 2)]) } } };
    expect(compileWorkspaceJson(state(list))).toContain('knobs({\n  a: { type: "int", min: 0, max: 100, value: 1 },\n});');
  });

  test("an empty knobs block adds nothing to a block sketch", () => {
    expect(compileWorkspaceJson(state({ type: "knob_list", x: 0, y: 0 }))).not.toContain("knobs(");
  });

  test("a knob's block still declares P when the knobs block is gone", () => {
    const draw = { ...block("canvas_draw", {}, { DO: [block("shape_circle", {}, { SIZE: block("knob_get", { NAME: "size" }) })] }), x: 0, y: 0 };
    expect(compileWorkspaceJson(state(draw))).toMatch(/^const P = knobs\(\{\n\}\);\n/);
    const fn = { type: "code_function", x: 0, y: 0, fields: { HEADER: "function draw()" }, inputs: { DO: { block: block("shape_circle", {}, { SIZE: block("knob_get", { NAME: "size" }) }) } } };
    expect(compileWorkspaceJson(state(fn))).toMatch(/^const P = knobs\(\{\n\}\);\n/);
  });
});
