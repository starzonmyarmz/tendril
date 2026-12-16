// @vitest-environment happy-dom
import { act, renderHook } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { block, buildWorkspaceJson, ensureBlocks, knob, math, type InputValue } from "../blocks";
import { Workspace, type BlockState } from "../blocks/engine/model";
import { getBlocksUi, getEditorState, setActiveWorkspace, setBlocksUi } from "../blocks/workspace";
import { backend } from "../lib/backend";
import { getState, setState } from "../state/store";
import { back, exitTutorial, next, readProgress, returnToLesson, startTutorial, useRunner } from "./runner";
import { TUTORIALS, type Tutorial } from "./tutorials";
import weather from "../../public/sample-data/weather-2025.json?raw";

const written = vi.hoisted(() => ({ files: {} as Record<string, string> }));

vi.mock("../lib/backend", () => ({
  inTauri: false,
  backend: {
    writeSketchFiles: vi.fn(async () => {}),
    createSketch: vi.fn(async (_title: string, files: Record<string, string>) => {
      written.files = files;
      return "lesson-sketch";
    }),
    listSketches: vi.fn(async () => []),
    readSketch: vi.fn(async (id: string) => ({ id, path: "", files: written.files })),
  },
}));

ensureBlocks();

const SETTLE = 60;
const LATER = 5000;

function updateSketch(patch: (s: NonNullable<ReturnType<typeof getState>["current"]>) => object) {
  setState((s) => ({ current: { ...s.current!, ...patch(s.current!) } }));
}

const setSeed = (seed: number) => updateSketch((c) => ({ meta: { ...c.meta, seed } }));
const setKnobs = (params: Record<string, number>) => updateSketch((c) => ({ meta: { ...c.meta, params } }));

function tick(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

function mountWorkspace(start: object) {
  const ws = new Workspace();
  ws.load(start as never);
  act(() => setActiveWorkspace(ws));
  return ws;
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, text: async () => (url.endsWith("weather-2025.json") ? weather : "/* runtime */") })));
  setState({ current: null, library: [], view: "canvas", dialog: null, dialogProps: {} });
});

afterEach(() => {
  vi.mocked(backend.listSketches).mockResolvedValue([]);
  act(() => exitTutorial());
  act(() => {
    vi.runAllTimers();
  });
  vi.useRealTimers();
  setActiveWorkspace(null);
});

describe("the runner", () => {
  const checks = { passes: false, throws: false };
  const demo: Tutorial = {
    id: "runner-demo",
    title: "Runner demo",
    summary: "",
    minutes: 1,
    sketchTitle: "Demo sketch",
    start: () => buildWorkspaceJson({ draw: [] }),
    finished: () => buildWorkspaceJson({ draw: [] }),
    steps: [
      { title: "Read", body: "" },
      { title: "Wait", body: "", check: () => checks.passes },
      { title: "Boom", body: "", check: () => (checks.throws ? (() => { throw new Error("bad check"); })() : false) },
      { title: "Last", body: "" },
    ],
  };

  beforeAll(() => {
    TUTORIALS.push(demo);
  });

  afterAll(() => {
    TUTORIALS.splice(TUTORIALS.indexOf(demo), 1);
  });

  beforeEach(() => {
    checks.passes = false;
    checks.throws = false;
  });

  const begin = async (opts: { fresh?: boolean } = { fresh: true }) => {
    const hook = renderHook(() => useRunner());
    await act(() => startTutorial("runner-demo", opts));
    return hook;
  };

  test("starts idle", () => {
    const { result } = renderHook(() => useRunner());
    expect(result.current).toEqual({ tutorial: null, step: 0, sketchId: null, satisfied: false, missing: null });
  });

  test("starting opens a fresh sketch in the block view on step 0 and saves progress", async () => {
    const { result } = await begin();
    expect(result.current).toMatchObject({ tutorial: demo, step: 0, sketchId: "lesson-sketch", satisfied: false });
    expect(getState()).toMatchObject({ view: "blocks", current: { id: "lesson-sketch" } });
    expect(readProgress()["runner-demo"]).toEqual({ step: 0, done: false, sketchId: "lesson-sketch" });
  });

  test("an unknown tutorial id does nothing", async () => {
    const { result } = renderHook(() => useRunner());
    await act(() => startTutorial("nope"));
    expect(result.current.tutorial).toBeNull();
    expect(readProgress()).toEqual({});
  });

  test("next and back move between steps and save the step", async () => {
    const { result } = await begin();
    act(() => next());
    expect(result.current.step).toBe(1);
    expect(readProgress()["runner-demo"]).toMatchObject({ step: 1, done: false });
    act(() => back());
    expect(result.current.step).toBe(0);
  });

  test("back does nothing on the first step", async () => {
    const { result } = await begin();
    act(() => back());
    expect(result.current.step).toBe(0);
  });

  test("next and back do nothing without a lesson", () => {
    const { result } = renderHook(() => useRunner());
    act(() => {
      next();
      back();
    });
    expect(result.current.tutorial).toBeNull();
    expect(readProgress()).toEqual({});
  });

  test("next on the last step finishes the lesson and marks it done", async () => {
    const { result } = await begin();
    act(() => {
      next();
      next();
      next();
    });
    expect(result.current.step).toBe(3);
    act(() => next());
    expect(result.current).toEqual({ tutorial: null, step: 0, sketchId: null, satisfied: false, missing: null });
    expect(readProgress()["runner-demo"]).toMatchObject({ done: true, step: 0 });
  });

  test("exiting keeps the progress", async () => {
    const { result } = await begin();
    act(() => next());
    act(() => exitTutorial());
    expect(result.current.tutorial).toBeNull();
    expect(readProgress()["runner-demo"]).toMatchObject({ step: 1, done: false });
  });

  test("starting again resumes the saved step on the same sketch, unless fresh", async () => {
    vi.mocked(backend.listSketches).mockResolvedValue([{ id: "lesson-sketch", path: "", meta: {}, modified: 0 }]);
    const first = await begin();
    act(() => next());
    act(() => exitTutorial());
    first.unmount();

    const resumed = await begin({});
    expect(resumed.result.current).toMatchObject({ step: 1, sketchId: "lesson-sketch" });
    act(() => exitTutorial());

    const fresh = await begin({ fresh: true });
    expect(fresh.result.current.step).toBe(0);
  });

  test("a finished lesson starts over instead of resuming", async () => {
    vi.mocked(backend.listSketches).mockResolvedValue([{ id: "lesson-sketch", path: "", meta: {}, modified: 0 }]);
    const { result } = await begin();
    act(() => {
      next();
      next();
      next();
      next();
    });
    await act(() => startTutorial("runner-demo"));
    expect(result.current.step).toBe(0);
    expect(readProgress()["runner-demo"]).toMatchObject({ done: false });
  });

  test("a passing check marks the step satisfied and waits for next", async () => {
    const { result } = await begin();
    act(() => next());
    expect(result.current.satisfied).toBe(false);

    checks.passes = true;
    act(() => setSeed(getState().current!.meta.seed + 1));
    tick(SETTLE);
    expect(result.current).toMatchObject({ step: 1, satisfied: true });
    tick(LATER);
    expect(result.current).toMatchObject({ step: 1, satisfied: true });
    act(() => next());
    expect(result.current).toMatchObject({ step: 2, satisfied: false });
  });

  test("a failing check leaves the step waiting", async () => {
    const { result } = await begin();
    act(() => next());
    act(() => setSeed(getState().current!.meta.seed + 1));
    tick(LATER);
    expect(result.current).toMatchObject({ step: 1, satisfied: false });
  });

  test("a check can say what's still missing, until the step is done", async () => {
    let answer: boolean | string = false;
    demo.steps[1].check = () => answer;
    const edit = () => {
      act(() => setSeed(getState().current!.meta.seed + 1));
      tick(SETTLE);
    };
    try {
      const { result } = await begin();
      act(() => next());
      expect(result.current.missing).toBeNull();

      answer = "Now add a circle.";
      edit();
      expect(result.current).toMatchObject({ satisfied: false, missing: "Now add a circle." });

      answer = true;
      edit();
      expect(result.current).toMatchObject({ satisfied: true, missing: null });
    } finally {
      demo.steps[1].check = () => checks.passes;
    }
  });

  test("a check that throws counts as not passed", async () => {
    const { result } = await begin();
    act(() => {
      next();
      next();
    });
    checks.throws = true;
    act(() => setSeed(getState().current!.meta.seed + 1));
    tick(LATER);
    expect(result.current).toMatchObject({ step: 2, satisfied: false });
  });

  test("checks are ignored while the learner is on another sketch", async () => {
    const { result } = await begin();
    act(() => next());
    checks.passes = true;
    act(() => setState((s) => ({ current: { ...s.current!, id: "other" } })));
    tick(LATER);
    expect(result.current).toMatchObject({ step: 1, satisfied: false });
  });

  test("going back to a step that's already done stays there", async () => {
    const { result } = await begin();
    act(() => next());
    checks.passes = true;
    act(() => next());
    act(() => back());
    tick(LATER);
    expect(result.current).toMatchObject({ step: 1, satisfied: true });
  });

  test("checks get no workspace outside the block view", async () => {
    let seen: unknown = "unset";
    demo.steps[1].check = ({ ws }) => {
      seen = ws;
      return false;
    };
    try {
      const { result } = await begin();
      mountWorkspace(demo.start());
      act(() => next());
      expect(seen).toBeInstanceOf(Workspace);
      act(() => setState({ view: "canvas" }));
      act(() => setSeed(99));
      tick(SETTLE);
      expect(seen).toBeNull();
      expect(result.current.step).toBe(1);
    } finally {
      demo.steps[1].check = () => checks.passes;
    }
  });

  test("returnToLesson reopens the lesson sketch in the block view", async () => {
    await begin();
    setState({ view: "canvas" });
    await act(() => returnToLesson());
    expect(getState()).toMatchObject({ view: "blocks", current: { id: "lesson-sketch" } });
  });
});

const circle = (inputs: Record<string, InputValue> = { X: 200, Y: 0, SIZE: 160 }) => block("shape_circle", {}, inputs);
const paper = () => block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "paper", COLOR: "#f4f2ee" }) });
const center = () => block("transform_move", {}, { X: block("canvas_value", { WHICH: "cx" }), Y: block("canvas_value", { WHICH: "cy" }) });
const palette = () => block("knob_palette", { NAME: "palette", C1: "#1d3557", C2: "#457b9d", C3: "#e63946", C4: "#f1c453", C5: "#2a9d8f" });
const row = (name: string) => block("variables_get", { VAR: name });

type Solve = (ws: Workspace) => void;
const load = (json: object): Solve => (ws) => ws.load(json as never);

const firstPiece = (opts: { repeat?: "empty" | "full"; turn?: number; times?: number; size?: InputValue; color?: boolean }): object => {
  const inner: BlockState[] = [];
  if (opts.color) inner.push(block("color_fill", {}, { COLOR: block("color_random_from_palette", {}, { PALETTE: palette() }) }));
  inner.push(circle({ X: 200, Y: 0, SIZE: opts.size ?? 160 }));
  if (opts.turn) inner.push(block("transform_rotate", {}, { ANGLE: opts.turn }));
  return buildWorkspaceJson({
    mode: "still",
    draw: [
      paper(),
      block("color_stroke", {}, { COLOR: "#1a1917" }),
      block("color_stroke_weight", {}, { W: 2 }),
      block("color_fill", {}, { COLOR: "#f4f2ee" }),
      center(),
      ...(opts.repeat === "empty"
        ? [circle(), block("repeat_times", { VAR: "i" }, { TIMES: 10 })]
        : [block("repeat_times", { VAR: "i" }, { TIMES: opts.times ?? 10, DO: inner })]),
    ],
  });
};

const fullTurn = () => math("MULTIPLY", block("time_phase"), 360);
const swing = (to: InputValue, seconds: number) => block("time_osc", {}, { A: 50, B: to, PERIOD: seconds });
const sizeKnob = () => knob("size", 160, 10, 300);

/** The ring that Make it loop and Breathing circles start from, with what the learner has changed. */
const loopProgram = (opts: { animated?: boolean; loop?: boolean; spin?: InputValue; size?: InputValue; color?: InputValue; times?: number; angle?: number }): object => {
  const draw: BlockState[] = [paper(), block("color_stroke", {}, { COLOR: "#1a1917" }), block("color_stroke_weight", {}, { W: 2 }), center()];
  if (opts.spin !== undefined) draw.push(block("transform_rotate", {}, { ANGLE: opts.spin }));
  draw.push(
    block("repeat_times", { VAR: "i" }, {
      TIMES: opts.times ?? 24,
      DO: [
        block("color_fill", {}, { COLOR: opts.color ?? block("color_random_from_palette", {}, { PALETTE: palette() }) }),
        circle({ X: 200, Y: 0, SIZE: opts.size ?? sizeKnob() }),
        block("transform_rotate", {}, { ANGLE: opts.angle ?? 15 }),
      ],
    }),
  );
  return buildWorkspaceJson({
    mode: opts.animated ? "animated" : "still",
    setup: opts.loop ? [block("canvas_loop_length", { SECONDS: 6 })] : [],
    draw,
  });
};

const column = (name: string) => block("data_field", { FIELD: name }, { ROW: row("row") });
const scale = (V: InputValue, A: number, B: number, C: InputValue, D: InputValue) => block("data_map", {}, { V, A, B, C, D });
const canvasSize = (which: "width" | "height") => block("canvas_value", { WHICH: which });
const warmOnTop = () => scale(column("high"), -0.9, 28.4, 1080, 0);
const fitsHeight = () => scale(column("high"), -0.9, 28.4, canvasSize("height"), 0);
const paletteColor = (INDEX: InputValue) => block("color_from_palette", {}, { INDEX, PALETTE: palette() });

/** The weather lesson's program, with whatever the learner has put in the circle, and in a fill above it. */
const dataProgram = (circleInputs: Record<string, InputValue>, fill?: InputValue) =>
  buildWorkspaceJson({
    mode: "still",
    draw: [
      paper(),
      block("color_no_stroke"),
      ...(fill ? [] : [block("color_fill", {}, { COLOR: "#1a1917" })]),
      block("data_each_row_numbered", { ROW: "row", I: "n" }, {
        DO: [...(fill ? [block("color_fill", {}, { COLOR: fill })] : []), circle({ X: 540, Y: 540, SIZE: 200, ...circleInputs })],
      }),
    ],
  });

const mazeProgram = (opts: { grid?: boolean; inside?: boolean; place?: boolean; turn?: Record<string, InputValue> }): object => {
  const tile = block("transform_saved", {}, {
    DO: [
      block("transform_move", {}, opts.place ? { X: row("x"), Y: row("y") } : { X: 540, Y: 540 }),
      ...(opts.turn ? [block("transform_rotate", {}, { ANGLE: block("random_pick", {}, opts.turn) })] : []),
      block("shape_line", {}, { X1: -60, Y1: -60, X2: 60, Y2: 60 }),
    ],
  });
  const grid = (DO: BlockState[]) => block("repeat_grid", { X: "x", Y: "y", SIZE: "cell", I: "i" }, { COLS: 9, ROWS: 9, DO });
  const draw: BlockState[] = [paper(), block("color_stroke", {}, { COLOR: "#1a1917" }), block("color_stroke_weight", {}, { W: 8 })];
  if (opts.inside) draw.push(grid([tile]));
  else draw.push(tile, ...(opts.grid ? [grid([])] : []));
  return buildWorkspaceJson({ mode: "still", draw });
};

const mirrorProgram = (opts: { wander?: boolean; mirror?: "x" | "y" | "xy" }): object => {
  const corner = (x: InputValue, y: number) => block("shape_vertex", {}, { X: x, Y: y });
  const shape = block("shape_custom", { CLOSED: true }, {
    DO: [
      corner(540, 160),
      corner(opts.wander ? block("random_between", {}, { A: 120, B: 480 }) : 300, 360),
      corner(440, 540),
      corner(220, 760),
      corner(540, 900),
    ],
  });
  return buildWorkspaceJson({
    mode: "still",
    draw: [
      paper(),
      block("color_no_stroke"),
      block("color_fill", {}, { COLOR: block("knob_color", { NAME: "ink", COLOR: "#1d3557" }) }),
      opts.mirror ? block("transform_mirror", { AXIS: opts.mirror }, { DO: [shape] }) : shape,
    ],
  });
};

const stringArtProgram = (opts: { repeat?: "beside" | "around"; y1?: InputValue; x2?: InputValue; mirror?: "x" | "xy"; color?: InputValue }): object => {
  const line = block("shape_line", {}, { X1: 0, Y1: opts.y1 ?? 400, X2: opts.x2 ?? 400, Y2: 1080 });
  const ink = block("color_stroke", {}, { COLOR: opts.color ?? "#1a1917" });
  const repeat = block("repeat_times", { VAR: "i" }, { TIMES: 28, DO: opts.repeat === "around" ? [...(opts.color ? [ink] : []), line] : [] });
  const art = opts.mirror ? block("transform_mirror", { AXIS: opts.mirror }, { DO: [repeat] }) : repeat;
  const strings = opts.repeat === "around" ? [art] : [line, ...(opts.repeat ? [art] : [])];
  return buildWorkspaceJson({ mode: "still", draw: [paper(), ...(opts.color ? [] : [ink]), block("color_stroke_weight", {}, { W: 2 }), ...strings] });
};

const timesForty = () => math("MULTIPLY", row("i"), 40);
const fanned = { repeat: "around", y1: timesForty(), x2: timesForty() } as const;

const ripplesProgram = (size: InputValue, animated = false): object =>
  buildWorkspaceJson({
    mode: animated ? "animated" : "still",
    setup: animated ? [block("canvas_loop_length", { SECONDS: 6 })] : [],
    draw: [
      paper(),
      block("color_no_stroke"),
      block("color_fill", {}, { COLOR: "#1d3557" }),
      block("repeat_grid", { X: "x", Y: "y", SIZE: "cell", I: "i" }, { COLS: 24, ROWS: 24, DO: [block("shape_square", {}, { X: row("x"), Y: row("y"), SIZE: size })] }),
    ],
  });

const toMiddle = () => block("math_distance", {}, { X1: row("x"), Y1: row("y"), X2: block("canvas_value", { WHICH: "cx" }), Y2: block("canvas_value", { WHICH: "cy" }) });
const quarter = (size: InputValue) => math("DIVIDE", size, 4);
const remainder = (DIVIDEND: InputValue) => block("math_modulo", {}, { DIVIDEND, DIVISOR: 180 });

const windProgram = (turn: InputValue, animated = false): object =>
  buildWorkspaceJson({
    mode: animated ? "animated" : "still",
    setup: animated ? [block("canvas_loop_length", { SECONDS: 6 })] : [],
    draw: [
      paper(),
      block("color_stroke", {}, { COLOR: "#1d3557" }),
      block("color_stroke_weight", {}, { W: 6 }),
      block("repeat_grid", { X: "x", Y: "y", SIZE: "cell", I: "i" }, {
        COLS: 18,
        ROWS: 18,
        DO: [
          block("transform_saved", {}, {
            DO: [
              block("transform_move", {}, { X: row("x"), Y: row("y") }),
              block("transform_rotate", {}, { ANGLE: turn }),
              block("shape_line", {}, { X1: -22, Y1: 0, X2: 22, Y2: 0 }),
            ],
          }),
        ],
      }),
    ],
  });

const blown = (X: InputValue, Y: InputValue, R = 1) => math("MULTIPLY", block("time_loop_noise", {}, { X, Y, R }), 360);
const zoomed = (name: string) => math("DIVIDE", row(name), 300);

interface Solution {
  /** What the learner does on this step; omitted for read-only steps that offer Next. */
  solve?: Solve;
}

const SOLUTIONS: Record<string, Solution[]> = {
  "first-piece": [
    {},
    { solve: load(firstPiece({ repeat: "empty" })) },
    { solve: load(firstPiece({})) },
    { solve: load(firstPiece({ turn: 45 })) },
    { solve: load(firstPiece({ turn: 15, times: 24 })) },
    {},
  ],
  "knobs-and-seeds": [
    {},
    {
      solve: (ws) => {
        ws.load(firstPiece({ turn: 15, times: 24, size: knob("size", 160, 10, 300) }) as never);
        setKnobs({ size: 160 });
      },
    },
    { solve: () => setKnobs({ size: 220 }) },
    { solve: load(firstPiece({ turn: 15, times: 24, size: knob("size", 160, 10, 300), color: true })) },
    { solve: () => setSeed(getState().current!.meta.seed + 1) },
    {},
  ],
  "make-it-loop": [
    {},
    { solve: load(loopProgram({ animated: true })) },
    { solve: load(loopProgram({ animated: true, loop: true })) },
    { solve: load(loopProgram({ animated: true, loop: true, spin: 45 })) },
    { solve: load(loopProgram({ animated: true, loop: true, spin: math("ADD", 1, 1) })) },
    { solve: load(loopProgram({ animated: true, loop: true, spin: math("ADD", block("time_phase"), 1) })) },
    { solve: load(loopProgram({ animated: true, loop: true, spin: math("MULTIPLY", block("time_phase"), 1) })) },
    { solve: load(loopProgram({ animated: true, loop: true, spin: fullTurn() })) },
    {},
    {},
  ],
  breathing: [
    {},
    { solve: load(loopProgram({ animated: true, loop: true, spin: fullTurn(), size: swing(300, 3) })) },
    { solve: load(loopProgram({ animated: true, loop: true, spin: fullTurn(), size: swing(sizeKnob(), 3) })) },
    { solve: load(loopProgram({ animated: true, loop: true, spin: fullTurn(), size: swing(sizeKnob(), 6) })) },
    { solve: load(loopProgram({ animated: true, loop: true, spin: fullTurn(), size: swing(sizeKnob(), 6), color: paletteColor(0) })) },
    { solve: load(loopProgram({ animated: true, loop: true, spin: fullTurn(), size: swing(sizeKnob(), 6), color: paletteColor(row("i")) })) },
    { solve: load(loopProgram({ animated: true, loop: true, spin: fullTurn(), size: swing(sizeKnob(), 6), color: paletteColor(row("i")), times: 20, angle: 18 })) },
    {},
  ],
  "your-data": [
    {},
    { solve: load(dataProgram({})) },
    { solve: load(dataProgram({ SIZE: column("rain") })) },
    { solve: load(dataProgram({ SIZE: column("rain"), X: row("n") })) },
    { solve: load(dataProgram({ SIZE: column("rain"), X: row("n"), Y: column("high") })) },
    { solve: load(dataProgram({ SIZE: column("rain"), X: row("n"), Y: scale(column("high"), -0.9, 28.4, 0, 1080) })) },
    { solve: load(dataProgram({ SIZE: column("rain"), X: row("n"), Y: warmOnTop() })) },
    { solve: load(dataProgram({ SIZE: column("rain"), X: row("n"), Y: fitsHeight() })) },
    { solve: load(dataProgram({ SIZE: column("rain"), X: scale(row("n"), 0, 364, 0, canvasSize("width")), Y: fitsHeight() })) },
    { solve: load(dataProgram({ Y: fitsHeight() }, paletteColor(0))) },
    { solve: load(dataProgram({ Y: fitsHeight() }, paletteColor(block("data_category", { FIELD: "sky" }, { ROW: row("row") })))) },
    {},
  ],
  "tile-maze": [
    {},
    { solve: load(mazeProgram({ grid: true })) },
    { solve: load(mazeProgram({ inside: true })) },
    { solve: load(mazeProgram({ inside: true, place: true })) },
    { solve: load(mazeProgram({ inside: true, place: true, turn: { A: 0, B: 90 } })) },
    { solve: () => setSeed(getState().current!.meta.seed + 1) },
    {},
  ],
  "mirror-shape": [
    {},
    { solve: load(mirrorProgram({ wander: true })) },
    { solve: load(mirrorProgram({ wander: true, mirror: "x" })) },
    { solve: load(mirrorProgram({ wander: true, mirror: "xy" })) },
    { solve: () => setSeed(getState().current!.meta.seed + 1) },
    {},
  ],
  "string-art": [
    {},
    { solve: load(stringArtProgram({ repeat: "beside" })) },
    { solve: load(stringArtProgram({ repeat: "around" })) },
    { solve: load(stringArtProgram({ repeat: "around", y1: math("MULTIPLY", 1, 1) })) },
    { solve: load(stringArtProgram({ repeat: "around", y1: timesForty() })) },
    { solve: load(stringArtProgram(fanned)) },
    { solve: load(stringArtProgram({ ...fanned, mirror: "x" })) },
    { solve: load(stringArtProgram({ ...fanned, mirror: "xy" })) },
    { solve: load(stringArtProgram({ ...fanned, mirror: "xy", color: paletteColor(0) })) },
    { solve: load(stringArtProgram({ ...fanned, mirror: "xy", color: paletteColor(row("i")) })) },
    {},
  ],
  ripples: [
    {},
    { solve: load(ripplesProgram(toMiddle())) },
    { solve: load(ripplesProgram(quarter(toMiddle()))) },
    { solve: load(ripplesProgram(quarter(remainder(toMiddle())))) },
    { solve: load(ripplesProgram(quarter(remainder(toMiddle())), true)) },
    { solve: load(ripplesProgram(quarter(remainder(math("ADD", toMiddle(), 1))), true)) },
    { solve: load(ripplesProgram(quarter(remainder(math("ADD", toMiddle(), math("MULTIPLY", 1, 180)))), true)) },
    { solve: load(ripplesProgram(quarter(remainder(math("ADD", toMiddle(), math("MULTIPLY", block("time_phase"), 180)))), true)) },
    {},
  ],
  wind: [
    {},
    { solve: load(windProgram(45)) },
    { solve: load(windProgram(math("MULTIPLY", 1, 360))) },
    { solve: load(windProgram(blown(0, 0))) },
    { solve: load(windProgram(blown(row("x"), row("y")))) },
    { solve: load(windProgram(blown(zoomed("x"), zoomed("y")))) },
    { solve: load(windProgram(blown(zoomed("x"), zoomed("y")), true)) },
    { solve: load(windProgram(blown(zoomed("x"), zoomed("y"), 0.4), true)) },
    {},
  ],
};

test("the maze only turns tiles by quarter turns", () => {
  const step = TUTORIALS.find((t) => t.id === "tile-maze")!.steps.find((s) => s.title === "Turn some tiles")!;
  const passes = (turn: Record<string, InputValue>) => {
    const ws = new Workspace();
    ws.load(mazeProgram({ inside: true, place: true, turn }) as never);
    return step.check!({ ws, state: getState(), startSeed: 0, knobChanged: () => false });
  };
  expect(passes({ A: 0, B: 90 })).toBe(true);
  expect(passes({ A: 90, B: 180, C: 0 })).toBe(true);
  expect(passes({ A: 10, B: 20, C: 40 })).toBe(false);
  expect(passes({ A: 0, B: 90, C: 40 })).toBe(false);
  expect(passes({ A: 90, B: 90 })).toBe(false);
  expect(passes({ A: 0, B: 180 })).toBe(false);
  expect(passes({ A: 90, B: 270, C: -90 })).toBe(false);
});

test("the mirror step needs the shape mirrored left and right", () => {
  const step = TUTORIALS.find((t) => t.id === "mirror-shape")!.steps.find((s) => s.title === "Mirror it")!;
  const passes = (mirror: "x" | "y" | "xy") => {
    const ws = new Workspace();
    ws.load(mirrorProgram({ wander: true, mirror }) as never);
    return step.check!({ ws, state: getState(), startSeed: 0, knobChanged: () => false });
  };
  expect(passes("x")).toBe(true);
  expect(passes("xy")).toBe(true);
  expect(passes("y")).toBe(false);
});

describe("the data lesson", () => {
  const begin = (opts: { fresh?: boolean } = { fresh: true }) => act(() => startTutorial("your-data", opts));

  test("starts with the weather attached", async () => {
    await begin();
    const { files, meta } = getState().current!;
    expect(JSON.parse(files["data.json"])).toHaveLength(365);
    expect(meta.dataFile).toBe("weather-2025.json");
  });

  test("opens the table for the first step and closes it for the next", async () => {
    setBlocksUi({ openPanel: null });
    await begin();
    expect(getBlocksUi().openPanel).toBe("data");
    act(() => next());
    expect(getBlocksUi().openPanel).toBeNull();
    act(() => back());
    expect(getBlocksUi().openPanel).toBe("data");
  });

  test("leaves a table someone opened on a later step alone", async () => {
    await begin();
    act(() => next());
    setBlocksUi({ openPanel: "data" });
    act(() => next());
    expect(getBlocksUi().openPanel).toBe("data");
  });

  test("doesn't start when the weather can't be loaded", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("offline"));
    const { result } = renderHook(() => useRunner());
    await begin();
    expect(result.current.tutorial).toBeNull();
    expect(getState().current).toBeNull();
  });

  test("starts over on a sketch left before it had any data", async () => {
    vi.mocked(backend.listSketches).mockResolvedValue([{ id: "lesson-sketch", path: "", meta: {}, modified: 0 }]);
    await begin();
    act(() => next());
    act(() => exitTutorial());
    setState({ current: null });
    delete written.files["data.json"];

    const { result } = renderHook(() => useRunner());
    await begin({});
    expect(result.current.step).toBe(0);
    expect(getState().current!.files["data.json"]).toBeTruthy();
  });

  test("stops when a sketch left without data can't be replaced", async () => {
    vi.mocked(backend.listSketches).mockResolvedValue([{ id: "lesson-sketch", path: "", meta: {}, modified: 0 }]);
    await begin();
    act(() => next());
    act(() => exitTutorial());
    setState({ current: null });
    delete written.files["data.json"];
    vi.mocked(fetch).mockRejectedValue(new TypeError("offline"));

    const { result } = renderHook(() => useRunner());
    await begin({});
    expect(result.current.tutorial).toBeNull();
  });
});

describe("every finished program", () => {
  test.each(TUTORIALS.map((t) => [t.id, t] as const))("%s passes every check of its lesson", (_id, tutorial) => {
    const ws = new Workspace();
    ws.load(tutorial.finished() as never);
    setState({ current: { id: "x", path: "", files: { "data.json": weather }, meta: { title: "x", seed: 1 } } });
    for (const step of tutorial.steps) {
      if (step.check) expect(step.check({ ws, state: getState(), startSeed: 0, knobChanged: () => true }), step.title).toBe(true);
    }
  });
});

describe("the block to pick", () => {
  const pointedAt = () => [getEditorState().highlightedCategory, getEditorState().highlightedPick?.type ?? null];
  const add = (ws: Workspace, ...blocks: BlockState[]) =>
    act(() =>
      ws.transact(() => {
        for (const b of blocks) ws.append(b);
      }),
    );
  const reach = async (id: string, title: string) => {
    const tutorial = TUTORIALS.find((t) => t.id === id)!;
    await act(() => startTutorial(id, { fresh: true }));
    const ws = mountWorkspace(tutorial.start());
    act(() => {
      for (let i = 0; tutorial.steps[i].title !== title; i++) next();
    });
    return ws;
  };

  test("moves to the next block once one is dragged out, wherever it lands", async () => {
    const ws = await reach("your-data", "A circle for every day");
    expect(pointedAt()).toEqual(["data", "data_each_row_numbered"]);
    add(ws, block("data_each_row_numbered", { ROW: "row", I: "n" }));
    expect(pointedAt()).toEqual(["shapes", "shape_circle"]);
    add(ws, circle());
    expect(pointedAt()).toEqual([null, null]);
  });

  test("tells blocks of one type apart by their fields", async () => {
    const ws = await reach("tile-maze", "Move to each cell");
    expect(getEditorState().highlightedPick?.fields).toEqual({ VAR: "x" });
    add(ws, row("x"));
    expect(getEditorState().highlightedPick?.fields).toEqual({ VAR: "y" });
  });

  test("comes back when the block is deleted", async () => {
    const ws = await reach("first-piece", "Add a repeat");
    add(ws, block("repeat_grid"));
    expect(pointedAt()).toEqual(["repeat", "repeat_times"]);
    add(ws, block("repeat_times", { VAR: "i" }));
    expect(pointedAt()).toEqual([null, null]);
    act(() => ws.transact(() => ws.deleteBlock(ws.getAllBlocks(false).find((b) => b.type === "repeat_times")!, true)));
    expect(pointedAt()).toEqual(["repeat", "repeat_times"]);
  });

  test("isn't pointed at after leaving the lesson", async () => {
    await reach("first-piece", "Add a repeat");
    act(() => exitTutorial());
    expect(pointedAt()).toEqual([null, null]);
  });
});

describe("every tutorial can be completed", () => {
  test.each(TUTORIALS.map((t) => [t.id, t] as const))("%s", async (id, tutorial) => {
    const solutions = SOLUTIONS[id];
    expect(solutions, `no solutions written for ${id}`).toHaveLength(tutorial.steps.length);

    const { result } = renderHook(() => useRunner());
    await act(() => startTutorial(id, { fresh: true }));
    const ws = mountWorkspace(tutorial.start());

    for (const [i, step] of tutorial.steps.entries()) {
      expect(result.current, `step ${i + 1} "${step.title}" is current`).toMatchObject({ step: i, satisfied: false });
      tick(LATER);
      expect(result.current.step, `step ${i + 1} "${step.title}" must not pass before the learner acts`).toBe(i);

      if (!step.check) {
        act(() => next());
        continue;
      }
      const { pick } = step.highlight ?? {};
      if (pick) expect(getEditorState().highlightedPick, `step ${i + 1} "${step.title}" points at its first block`).toBe(pick[0]);
      solutions[i].solve!(ws);
      tick(SETTLE);
      expect(result.current.satisfied, `step ${i + 1} "${step.title}" is satisfied by its solution`).toBe(true);
      act(() => next());
    }

    expect(result.current.tutorial).toBeNull();
    expect(readProgress()[id]).toMatchObject({ done: true });
  });
});
