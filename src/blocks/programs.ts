import { MODULES, upgradeState } from "./registry";
import { numberKnob } from "./defs/knobs";
import { canvasValue, type BlockState, type InputState } from "./defs/shared";

/** A value for an input: a number or "#hex" become editable shadows; a block is plugged in; an array is a stack of statements. */
export type InputValue = number | string | BlockState | BlockState[];

let varFields: Map<string, Set<string>> | null = null;
function variableFields(type: string) {
  if (!varFields) {
    varFields = new Map([
      ["variables_get", new Set(["VAR"])],
      ["variables_set", new Set(["VAR"])],
      ["math_change", new Set(["VAR"])],
    ]);
    for (const m of MODULES) {
      for (const def of m.blocks) {
        const names = new Set<string>();
        for (const [k, v] of Object.entries(def)) {
          if (!k.startsWith("args") || !Array.isArray(v)) continue;
          for (const a of v as Array<{ type?: string; name?: string }>) if (a.type === "field_variable" && a.name) names.add(a.name);
        }
        if (names.size) varFields.set(def.type, names);
      }
    }
  }
  return varFields.get(type);
}

function toInput(v: InputValue): InputState | undefined {
  if (typeof v === "number") return { shadow: { type: "math_number", fields: { NUM: v } } };
  if (typeof v === "string") return { shadow: { type: "color_value", fields: { COLOR: v } } };
  if (Array.isArray(v)) return v.length ? { block: chain(v) } : undefined;
  return { block: v };
}

/** Links statement blocks into one stack (each becomes the previous one's `next`). */
export function chain(blocks: BlockState[]): BlockState {
  const copy = blocks.map((b) => ({ ...b }));
  for (let i = copy.length - 2; i >= 0; i--) copy[i].next = { block: copy[i + 1] };
  return copy[0];
}

/**
 * Builds one block for workspace JSON.
 * Variable fields take a plain name: `block("repeat_grid", { X: "x" }, { COLS: 8, ROWS: 8, DO: [...] })`.
 */
export function block(type: string, fields: Record<string, unknown> = {}, inputs: Record<string, InputValue> = {}): BlockState {
  const vf = variableFields(type);
  const f: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) f[k] = vf?.has(k) && typeof v === "string" ? { name: v } : v;
  const ins: Record<string, InputState> = {};
  for (const [k, v] of Object.entries(inputs)) {
    const s = toInput(v);
    if (s) ins[k] = s;
  }
  return { type, ...(Object.keys(f).length ? { fields: f } : {}), ...(Object.keys(ins).length ? { inputs: ins } : {}) };
}

/** Shorthand for a variable getter block. */
export const v = (name: string) => block("variables_get", { VAR: name });

/** Shorthand for a number knob, used where its value goes. buildWorkspaceJson moves it into the knobs block. */
export const knob = (name: string, value: number, min: number, max: number) => numberKnob(name, { VALUE: value, MIN: min, MAX: max });

/** Shorthand for `a op b`, op one of ADD, MINUS, MULTIPLY, DIVIDE, POWER. */
export const math = (op: "ADD" | "MINUS" | "MULTIPLY" | "DIVIDE" | "POWER", a: InputValue, b: InputValue) =>
  block("math_arithmetic", { OP: op }, { A: a, B: b });

export interface ProgramSpec {
  width?: number;
  height?: number;
  mode?: "still" | "animated";
  /** Statements for the "setup" block. */
  setup?: BlockState[];
  /** Statements for the "draw" block. */
  draw: BlockState[];
}

/**
 * Builds complete workspace JSON (what blocks.json holds) from a "setup" and a "draw" stack. Knob blocks
 * can sit where their values are used: they're declared in a knobs block above, in the order they're used.
 */
export function buildWorkspaceJson(spec: ProgramSpec) {
  const setup = block("canvas_setup", { W: spec.width ?? 1080, H: spec.height ?? 1080, MODE: spec.mode ?? "still" }, { DO: spec.setup ?? [] });
  const draw = block("canvas_draw", {}, { DO: spec.draw });
  const setupHeight = 150 + (spec.setup?.length ?? 0) * 48;
  return upgradeState({
    blocks: {
      languageVersion: 0,
      blocks: [
        { ...setup, x: 40, y: 40 },
        { ...draw, x: 40, y: 40 + setupHeight },
      ],
    },
  }) as { blocks: { languageVersion: number; blocks: BlockState[] } };
}

const PALETTE = { NAME: "palette", C1: "#264653", C2: "#2a9d8f", C3: "#e9c46a", C4: "#f4a261", C5: "#e76f51" };

/** The program a new sketch starts with: a background and one circle in the middle. */
export function starterWorkspace() {
  const circle = block("shape_circle", {}, { SIZE: 400 });
  circle.inputs = { X: canvasValue("cx"), Y: canvasValue("cy"), ...circle.inputs };
  return buildWorkspaceJson({ mode: "still", draw: [block("canvas_background", {}, { COLOR: "#f4f2ee" }), circle] });
}

const trig = (op: "SIN" | "COS", n: InputValue) => block("math_trig", { OP: op }, { NUM: n });
const loopTurn = () => math("MULTIPLY", block("time_phase"), 360);
/** A scale block that stays in range. */
const scale = (value: InputValue, a: InputValue, b: InputValue, c: InputValue, d: InputValue) => block("data_map", { CLAMP: "TRUE" }, { V: value, A: a, B: b, C: c, D: d });
const center = () => block("transform_move", {}, { X: block("canvas_value", { WHICH: "cx" }), Y: block("canvas_value", { WHICH: "cy" }) });
const distanceToMiddle = (x: InputValue, y: InputValue) =>
  block("math_distance", {}, { X1: x, Y1: y, X2: block("canvas_value", { WHICH: "cx" }), Y2: block("canvas_value", { WHICH: "cy" }) });

/** Example programs shipped in examples/ (kept here so they can be recompiled). */
export const EXAMPLE_PROGRAMS = {
  "block-seed-head": () =>
    buildWorkspaceJson({
      mode: "animated",
      setup: [block("canvas_loop_length", { SECONDS: 6 })],
      draw: [
        block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "paper", COLOR: "#f3eee3" }) }),
        block("color_no_stroke"),
        center(),
        block("repeat_times", { VAR: "i" }, {
          TIMES: knob("seeds", 700, 50, 1500),
          DO: [
            block("color_fill", {}, {
              COLOR: block("color_from_palette", {}, { INDEX: v("i"), PALETTE: block("knob_palette", { NAME: "palette", C1: "#3d2c1e", C2: "#c8553d", C3: "#f2a541", C4: "#588b8b", C5: "#2f4858" }) }),
            }),
            block("shape_circle", {}, {
              X: math("MULTIPLY", knob("spacing", 17, 6, 40), block("math_single", { OP: "ROOT" }, { NUM: v("i") })),
              Y: 0,
              SIZE: math("ADD", knob("dot", 15, 4, 40), math("MULTIPLY", 7, trig("SIN", math("MINUS", math("MULTIPLY", block("math_single", { OP: "ROOT" }, { NUM: v("i") }), 40), loopTurn())))),
            }),
            block("transform_rotate", {}, { ANGLE: knob("angle", 137.5, 130, 145) }),
          ],
        }),
      ],
    }),
  "block-knot": () =>
    buildWorkspaceJson({
      mode: "animated",
      setup: [block("canvas_loop_length", { SECONDS: 12 })],
      draw: [
        block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "night", COLOR: "#0e1120" }) }),
        block("color_blend", { MODE: "SCREEN" }),
        block("color_no_stroke"),
        center(),
        block("repeat_times", { VAR: "i" }, {
          TIMES: knob("copies", 360, 60, 720),
          DO: [
            block("variables_set", { VAR: "t" }, { VALUE: math("ADD", math("DIVIDE", math("MULTIPLY", 360, v("i")), knob("copies", 360, 60, 720)), loopTurn()) }),
            block("variables_set", { VAR: "ring" }, { VALUE: math("ADD", 2, trig("COS", math("MULTIPLY", knob("twists", 3, 1, 9), v("t")))) }),
            block("variables_set", { VAR: "depth" }, { VALUE: trig("SIN", math("MULTIPLY", knob("twists", 3, 1, 9), v("t"))) }),
            block("color_fill", {}, {
              COLOR: block("color_lerp", {}, {
                A: block("knob_color", { NAME: "far", COLOR: "#1c2452" }),
                B: block("knob_color", { NAME: "near", COLOR: "#6e4426" }),
                T: math("DIVIDE", math("ADD", v("depth"), 1), 2),
              }),
            }),
            block("shape_circle", {}, {
              X: math("MULTIPLY", math("MULTIPLY", knob("size", 125, 60, 160), v("ring")), trig("COS", math("MULTIPLY", 2, v("t")))),
              Y: math("MULTIPLY", math("MULTIPLY", knob("size", 125, 60, 160), v("ring")), trig("SIN", math("MULTIPLY", 2, v("t")))),
              SIZE: math("ADD", 60, math("MULTIPLY", 30, v("depth"))),
            }),
          ],
        }),
      ],
    }),
  "block-sunburst": () =>
    buildWorkspaceJson({
      mode: "animated",
      setup: [block("canvas_loop_length", { SECONDS: 8 })],
      draw: [
        block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "paper", COLOR: "#1c1410" }) }),
        block("color_no_stroke"),
        block("repeat_radial", { ANGLE: "angle", I: "i" }, {
          COUNT: knob("bars", 150, 12, 300),
          RADIUS: knob("hole", 70, 0, 300),
          DO: [
            block("variables_set", { VAR: "heat" }, {
              VALUE: block("time_loop_noise", {}, {
                X: math("MULTIPLY", trig("COS", v("angle")), knob("roughness", 2, 0.2, 6)),
                Y: math("MULTIPLY", trig("SIN", v("angle")), knob("roughness", 2, 0.2, 6)),
                R: 0.8,
              }),
            }),
            block("variables_set", { VAR: "flare" }, { VALUE: math("MULTIPLY", math("MULTIPLY", v("heat"), v("heat")), knob("reach", 750, 200, 1400)) }),
            block("color_fill", {}, {
              COLOR: block("color_lerp", {}, {
                A: block("knob_color", { NAME: "ember", COLOR: "#9e1f1a" }),
                B: block("knob_color", { NAME: "flame", COLOR: "#ffe08a" }),
                T: block("math_constrain", {}, { VALUE: math("DIVIDE", v("flare"), 380), LOW: 0, HIGH: 1 }),
              }),
            }),
            block("shape_rect", {}, { X: math("DIVIDE", v("flare"), 2), Y: 0, W: v("flare"), H: knob("thickness", 8, 2, 40) }),
          ],
        }),
      ],
    }),
  "block-frost": () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [
        block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "sky", COLOR: "#1f3b57" }) }),
        block("color_stroke", {}, { COLOR: block("knob_color", { NAME: "ice", COLOR: "#e8f1f8" }) }),
        block("color_stroke_weight", {}, { W: knob("thickness", 8, 1, 20) }),
        block("color_no_fill"),
        block("repeat_radial", { ANGLE: "angle", I: "arm" }, {
          COUNT: 6,
          RADIUS: 0,
          DO: [
            block("shape_line", {}, { X1: 40, Y1: 0, X2: knob("reach", 420, 200, 500), Y2: 0 }),
            block("repeat_times", { VAR: "j" }, {
              TIMES: knob("branches", 6, 1, 12),
              DO: [
                block("variables_set", { VAR: "x" }, { VALUE: math("DIVIDE", math("MULTIPLY", math("ADD", v("j"), 1), knob("reach", 420, 200, 500)), math("ADD", knob("branches", 6, 1, 12), 1)) }),
                block("variables_set", { VAR: "twig" }, {
                  VALUE: math(
                    "DIVIDE",
                    math("MULTIPLY", math("MULTIPLY", math("MULTIPLY", 2, block("random_noise", {}, { X: v("j"), Y: 0, ZOOM: 0.6 })), v("x")), math("MINUS", knob("reach", 420, 200, 500), v("x"))),
                    knob("reach", 420, 200, 500),
                  ),
                }),
                block("shape_line", {}, { X1: v("x"), Y1: 0, X2: math("ADD", v("x"), math("MULTIPLY", v("twig"), 0.5)), Y2: math("MULTIPLY", v("twig"), 0.87) }),
                block("shape_line", {}, { X1: v("x"), Y1: 0, X2: math("ADD", v("x"), math("MULTIPLY", v("twig"), 0.5)), Y2: math("MULTIPLY", v("twig"), -0.87) }),
              ],
            }),
            block("shape_circle", {}, { X: knob("reach", 420, 200, 500), Y: 0, SIZE: 40 }),
          ],
        }),
        center(),
        block("shape_circle", {}, { X: 0, Y: 0, SIZE: 70 }),
      ],
    }),
  "block-pivots": () =>
    buildWorkspaceJson({
      mode: "animated",
      setup: [block("canvas_loop_length", { SECONDS: 6 })],
      draw: [
        block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "paper", COLOR: "#efe9dd" }) }),
        block("color_no_stroke"),
        block("repeat_grid", { X: "x", Y: "y", SIZE: "cell", I: "i" }, {
          COLS: knob("cells", 14, 4, 30),
          ROWS: knob("cells", 14, 4, 30),
          DO: [
            block("transform_saved", {}, {
              DO: [
                block("transform_move", {}, { X: v("x"), Y: v("y") }),
                block("variables_set", { VAR: "turn" }, {
                  VALUE: block("time_ease", { CURVE: "inOut" }, {
                    T: block("math_constrain", {}, {
                      VALUE: math(
                        "MULTIPLY",
                        block("math_modulo", {}, {
                          DIVIDEND: math("MINUS", math("ADD", block("time_phase"), 1), math("DIVIDE", distanceToMiddle(v("x"), v("y")), knob("wave", 1200, 800, 4000))),
                          DIVISOR: 1,
                        }),
                        3,
                      ),
                      LOW: 0,
                      HIGH: 1,
                    }),
                  }),
                }),
                block("transform_rotate", {}, { ANGLE: math("MULTIPLY", v("turn"), 180) }),
                block("color_fill", {}, {
                  COLOR: block("color_lerp", {}, {
                    A: block("knob_color", { NAME: "ink", COLOR: "#243447" }),
                    B: block("knob_color", { NAME: "flash", COLOR: "#e4572e" }),
                    T: trig("SIN", math("MULTIPLY", v("turn"), 180)),
                  }),
                }),
                block("shape_rect", {}, { X: 0, Y: 0, W: math("MULTIPLY", v("cell"), 0.85), H: math("MULTIPLY", v("cell"), 0.2) }),
              ],
            }),
          ],
        }),
      ],
    }),
  "block-halftone-moon": () =>
    buildWorkspaceJson({
      mode: "animated",
      setup: [block("canvas_loop_length", { SECONDS: 10 })],
      draw: [
        block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "night", COLOR: "#11161c" }) }),
        block("color_no_stroke"),
        block("color_fill", {}, { COLOR: block("knob_color", { NAME: "moon", COLOR: "#f3e7c9" }) }),
        block("variables_set", { VAR: "lightX" }, {
          VALUE: block("math_around", { AXIS: "X" }, { CENTER: block("canvas_value", { WHICH: "cx" }), ANGLE: loopTurn(), DISTANCE: knob("orbit", 380, 0, 600) }),
        }),
        block("variables_set", { VAR: "lightY" }, {
          VALUE: block("math_around", { AXIS: "Y" }, { CENTER: block("canvas_value", { WHICH: "cy" }), ANGLE: loopTurn(), DISTANCE: knob("orbit", 380, 0, 600) }),
        }),
        block("repeat_grid", { X: "x", Y: "y", SIZE: "cell", I: "i" }, {
          COLS: knob("dots", 44, 16, 90),
          ROWS: knob("dots", 44, 16, 90),
          DO: [
            block("variables_set", { VAR: "toMiddle" }, { VALUE: distanceToMiddle(v("x"), v("y")) }),
            block("variables_set", { VAR: "toLight" }, { VALUE: block("math_distance", {}, { X1: v("x"), Y1: v("y"), X2: v("lightX"), Y2: v("lightY") }) }),
            block("variables_set", { VAR: "inside" }, {
              VALUE: scale(v("toMiddle"), knob("radius", 420, 150, 520), math("MINUS", knob("radius", 420, 150, 520), 15), 0, 1),
            }),
            block("variables_set", { VAR: "lit" }, { VALUE: scale(v("toLight"), 0, knob("glow", 750, 300, 1500), 1, 0) }),
            block("shape_circle", {}, { X: v("x"), Y: v("y"), SIZE: math("MULTIPLY", math("MULTIPLY", v("cell"), v("inside")), v("lit")) }),
          ],
        }),
      ],
    }),
  "block-crescendo": () =>
    buildWorkspaceJson({
      mode: "animated",
      setup: [block("canvas_loop_length", { SECONDS: 8 })],
      draw: [
        block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "paper", COLOR: "#f5efe4" }) }),
        block("color_no_fill"),
        block("color_stroke_weight", {}, { W: knob("thickness", 22, 2, 40) }),
        center(),
        block("repeat_times", { VAR: "i" }, {
          TIMES: knob("rings", 10, 2, 16),
          DO: [
            block("color_stroke", {}, {
              COLOR: block("color_from_palette", {}, { INDEX: v("i"), PALETTE: block("knob_palette", { NAME: "palette", C1: "#1b3a4b", C2: "#e07a5f", C3: "#3d8a7a", C4: "#f2cc8f", C5: "#81425b" }) }),
            }),
            block("variables_set", { VAR: "start" }, {
              VALUE: math("ADD", math("MULTIPLY", v("i"), 37), math("MULTIPLY", loopTurn(), math("MINUS", math("MULTIPLY", block("math_modulo", {}, { DIVIDEND: v("i"), DIVISOR: 2 }), 2), 1))),
            }),
            block("variables_set", { VAR: "sweep" }, {
              VALUE: math("ADD", knob("sweep", 190, 30, 330), math("MULTIPLY", 110, trig("SIN", math("ADD", math("MULTIPLY", loopTurn(), 2), math("MULTIPLY", v("i"), 40))))),
            }),
            block("shape_arc", { MODE: "OPEN_EDGE" }, {
              X: 0,
              Y: 0,
              W: math("ADD", 110, math("MULTIPLY", v("i"), knob("gap", 80, 40, 120))),
              H: math("ADD", 110, math("MULTIPLY", v("i"), knob("gap", 80, 40, 120))),
              START: v("start"),
              STOP: math("ADD", v("start"), v("sweep")),
            }),
          ],
        }),
      ],
    }),
  "block-weave": () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [
        block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "paper", COLOR: "#f2ede3" }) }),
        block("color_stroke_weight", {}, { W: knob("thread", 4, 1, 12) }),
        block("repeat_grid", { X: "x", Y: "y", SIZE: "cell", I: "i" }, {
          COLS: knob("cells", 9, 3, 20),
          ROWS: knob("cells", 9, 3, 20),
          DO: [
            block("transform_saved", {}, {
              DO: [
                block("transform_move", {}, { X: v("x"), Y: v("y") }),
                block("transform_rotate", {}, { ANGLE: block("random_pick", {}, { A: 0, B: 90 }) }),
                block("color_stroke", {}, {
                  COLOR: block("color_random_from_palette", {}, { PALETTE: block("knob_palette", { NAME: "palette", C1: "#2b2d42", C2: "#8d5a97", C3: "#d17a22", C4: "#3e7cb1", C5: "#6b8f71" }) }),
                }),
                block("variables_set", { VAR: "threads" }, { VALUE: block("random_int", {}, { A: 4, B: knob("most", 10, 4, 20) }) }),
                block("repeat_times", { VAR: "j" }, {
                  TIMES: v("threads"),
                  DO: [
                    block("variables_set", { VAR: "across" }, {
                      VALUE: math("MULTIPLY", math("MULTIPLY", math("MINUS", math("DIVIDE", math("ADD", v("j"), 0.5), v("threads")), 0.5), v("cell")), 0.8),
                    }),
                    block("shape_line", {}, {
                      X1: math("MULTIPLY", v("cell"), -0.4),
                      Y1: v("across"),
                      X2: math("MULTIPLY", v("cell"), 0.4),
                      Y2: v("across"),
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  "block-dot-grid": () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [
        block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "paper", COLOR: "#f4f2ee" }) }),
        block("color_no_stroke"),
        block(
          "repeat_grid",
          { X: "x", Y: "y", SIZE: "cell", I: "i" },
          {
            COLS: knob("count", 9, 2, 30),
            ROWS: knob("count", 9, 2, 30),
            DO: [
              block("color_fill", {}, { COLOR: block("color_random_from_palette", {}, { PALETTE: block("knob_palette", PALETTE) }) }),
              block("shape_circle", {}, { X: v("x"), Y: v("y"), SIZE: math("MULTIPLY", v("cell"), block("random_between", {}, { A: 0.3, B: 0.95 })) }),
            ],
          },
        ),
      ],
    }),
  "block-split": () =>
    buildWorkspaceJson({
      width: 1080,
      height: 1350,
      mode: "still",
      draw: [
        block("canvas_background", {}, { COLOR: "#1a1917" }),
        block("color_stroke", {}, { COLOR: "#1a1917" }),
        block("color_stroke_weight", {}, { W: knob("lines", 10, 1, 30) }),
        block(
          "repeat_split",
          { X: "x", Y: "y", W: "w", H: "h" },
          {
            DEPTH: knob("depth", 7, 1, 12),
            CHANCE: knob("splitChance", 80, 30, 100),
            DO: [
              block("color_fill", {}, {
                COLOR: block("random_pick", {}, {
                  A: "#f2efe6",
                  B: "#f2efe6",
                  C: block("color_random_from_palette", {}, { PALETTE: block("knob_palette", { NAME: "palette", C1: "#d62828", C2: "#1d3557", C3: "#f2c14e", C4: "#f2efe6", C5: "#f2efe6" }) }),
                }),
              }),
              block("shape_rect", {}, { X: v("x"), Y: v("y"), W: v("w"), H: v("h") }),
            ],
          },
        ),
      ],
    }),
  "block-breathing-rings": () =>
    buildWorkspaceJson({
      mode: "animated",
      setup: [block("canvas_loop_length", { SECONDS: 6 })],
      draw: [
        block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "paper", COLOR: "#f4f2ee" }) }),
        block("color_no_fill"),
        block("color_stroke_weight", {}, { W: knob("thickness", 2, 1, 8) }),
        block(
          "repeat_times",
          { VAR: "ring" },
          {
            TIMES: knob("rings", 5, 1, 12),
            DO: [
              block("color_stroke", {}, {
                COLOR: block("color_from_palette", {}, { INDEX: v("ring"), PALETTE: block("knob_palette", { NAME: "palette", C1: "#1d3557", C2: "#457b9d", C3: "#e63946", C4: "#a8dadc", C5: "#1a1917" }) }),
              }),
              block(
                "repeat_radial",
                { ANGLE: "angle", I: "i" },
                {
                  COUNT: knob("copies", 12, 3, 36),
                  RADIUS: math("ADD", math("MULTIPLY", v("ring"), 50), block("time_osc", {}, { A: 40, B: 160, PERIOD: 6 })),
                  DO: [block("shape_circle", {}, { X: 0, Y: 0, SIZE: knob("size", 90, 10, 300) })],
                },
              ),
            ],
          },
        ),
      ],
    }),
  "block-windy-tree": () =>
    buildWorkspaceJson({
      width: 1080,
      height: 1350,
      mode: "animated",
      setup: [block("canvas_loop_length", { SECONDS: 8 })],
      draw: [
        block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "sky", COLOR: "#eef0ea" }) }),
        block("color_stroke", {}, { COLOR: block("knob_color", { NAME: "bark", COLOR: "#2b2a26" }) }),
        block(
          "repeat_tree",
          { LEN: "len", LEVEL: "level" },
          {
            TRUNK: knob("trunk", 300, 100, 450),
            LEVELS: knob("levels", 10, 2, 13),
            SPREAD: math("ADD", knob("spread", 22, 5, 60), block("time_osc", {}, { A: -6, B: 6, PERIOD: 8 })),
            SHRINK: knob("shrink", 0.72, 0.5, 0.85),
            DO: [block("color_stroke_weight", {}, { W: math("MULTIPLY", v("level"), 1.4) })],
          },
        ),
      ],
    }),
};

