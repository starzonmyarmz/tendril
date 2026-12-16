import type { Block, Workspace } from "../blocks/engine/model";
import { block, buildWorkspaceJson, knob, LEARN, math, type BlockPick, type BlockState, type LearnLink } from "../blocks";
import type { AppState } from "../state/store";
import { blocksOf, hasBlock, inputContains, isInside, numberIn, within } from "./checks";
import { circleForEveryRow, circleReads, circleUsesRowNumber, coloredBySky, fillsFromPalette, heightFollowsCanvas, heightScaled, warmDaysOnTop, yearFillsWidth } from "./dataChecks";

export interface CheckContext {
  ws: Workspace | null;
  state: AppState;
  /** The seed when the step began. */
  startSeed: number;
  /** True once any knob has moved away from the value it had when the step began. */
  knobChanged: () => boolean;
}

/** True once a step is done. Until then false, or what's still missing when the learner is partway there. */
export type CheckResult = boolean | string;

export interface StepPick extends BlockPick {
  /** How many of these the sketch has when the step begins, if any. */
  already?: number;
}

export interface TutorialStep {
  title: string;
  /** “Block names and menu choices” in quotes are shown in bold, without the quotes, and `column, variable and knob names` in backticks as code. */
  body: string;
  /** A block type to outline in the workspace, and the blocks to drag out of the toolbox, pointed at one after the other. */
  highlight?: { block?: string; pick?: StepPick[] };
  learn?: LearnLink;
  action?: "open-data";
  /** Happens in the knobs panel: the panel opens in Edit, and the step carries on in Play. */
  panel?: boolean;
  /** Opens the sketch's data under the blocks. The next step closes it, to leave room for dragging. */
  table?: boolean;
  /** Until this returns true, the step's Next button says Skip. */
  check?: (ctx: CheckContext) => CheckResult;
}

export interface Tutorial {
  id: string;
  title: string;
  summary: string;
  minutes: number;
  sketchTitle: string;
  start: () => object;
  /** The program a learner ends with, drawn as the lesson's picture. */
  finished: () => object;
  /** A file in public/sample-data. The lesson's sketch starts with it, and the finished program draws from it. */
  sampleData?: string;
  steps: TutorialStep[];
}

const learn = (type: string, index = 0): LearnLink | undefined => LEARN[type]?.links[index];
const paperKnob = () => block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "paper", COLOR: "#f4f2ee" }) });
const palette = () => block("knob_palette", { NAME: "palette", C1: "#1d3557", C2: "#457b9d", C3: "#e63946", C4: "#f1c453", C5: "#2a9d8f" });
const center = () => block("transform_move", {}, { X: block("canvas_value", { WHICH: "cx" }), Y: block("canvas_value", { WHICH: "cy" }) });

function goesAllTheWayRound(ws: Workspace | null) {
  return blocksOf(ws, "repeat_times").some((r) => {
    const times = numberIn(r, "TIMES");
    if (times == null || times < 12) return false;
    return blocksOf(ws, "transform_rotate").some((t) => {
      if (!within(t, "repeat_times")) return false;
      const angle = numberIn(t, "ANGLE");
      if (!angle) return false;
      const turns = (times * angle) / 360;
      return Math.abs(turns - Math.round(turns)) < 0.02 && Math.round(turns) >= 1;
    });
  });
}

/** The ring the first four lessons build on, with what goes inside its repeat. */
const rosette = (inner: BlockState[], opts: { times?: number; plainFill?: boolean; spin?: boolean } = {}) =>
  buildWorkspaceJson({
    mode: opts.spin ? "animated" : "still",
    setup: opts.spin ? [block("canvas_loop_length", { SECONDS: 6 })] : [],
    draw: [
      paperKnob(),
      block("color_stroke", {}, { COLOR: "#1a1917" }),
      block("color_stroke_weight", {}, { W: 2 }),
      ...(opts.plainFill ? [block("color_fill", {}, { COLOR: "#f4f2ee" })] : []),
      center(),
      ...(opts.spin ? [block("transform_rotate", {}, { ANGLE: math("MULTIPLY", block("time_phase"), 360) })] : []),
      block("repeat_times", { VAR: "i" }, { TIMES: opts.times ?? 24, DO: inner }),
    ],
  });

const sizeKnob = () => knob("size", 160, 10, 300);
const randomFill = () => block("color_fill", {}, { COLOR: block("color_random_from_palette", {}, { PALETTE: palette() }) });
const turn = (angle: number) => block("transform_rotate", {}, { ANGLE: angle });

const firstPiece: Tutorial = {
  id: "first-piece",
  title: "A rosette of circles",
  summary: "Repeat one circle and turn it a little each time, until the copies close into a ring.",
  minutes: 5,
  sketchTitle: "My first rosette",
  finished: () => rosette([block("shape_circle", {}, { X: 200, Y: 0, SIZE: 160 }), turn(15)], { plainFill: true }),
  start: () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [
        paperKnob(),
        block("color_stroke", {}, { COLOR: "#1a1917" }),
        block("color_stroke_weight", {}, { W: 2 }),
        block("color_fill", {}, { COLOR: "#f4f2ee" }),
        center(),
        block("shape_circle", {}, { X: 200, Y: 0, SIZE: 160 }),
      ],
    }),
  steps: [
    {
      title: "One circle to start",
      body: "This sketch draws a single circle. The draw block runs the blocks inside it from top to bottom. “move by” puts the middle of the canvas at 0, 0, so the circle sits 200 to the right of the center.",
      learn: learn("shape_circle"),
    },
    {
      title: "Add a repeat",
      body: "Open Repeat in the toolbox and drag “repeat 10 times” into the draw block, right under the circle.",
      highlight: { block: "repeat_times", pick: [{ type: "repeat_times" }] },
      learn: learn("repeat_times"),
      check: ({ ws }) => hasBlock(ws, "repeat_times"),
    },
    {
      title: "Put the circle inside",
      body: "Drag the circle into the repeat block’s gap. Now it’s drawn 10 times, but every copy lands on the same spot, so it still looks like one.",
      highlight: { block: "shape_circle" },
      check: ({ ws }) => isInside(ws, "shape_circle", "repeat_times"),
    },
    {
      title: "Turn a little each time",
      body: "Open Move and turn and drag “turn by 45 degrees” into the repeat, under the circle. Turns add up, so each copy is drawn a little further round.",
      highlight: { block: "transform_rotate", pick: [{ type: "transform_rotate" }] },
      learn: learn("transform_rotate"),
      check: ({ ws }) => isInside(ws, "transform_rotate", "repeat_times"),
    },
    {
      title: "Go all the way round",
      body: "Click the numbers to change them: repeat 24 times and turn by 15 degrees. 24 × 15 is 360, one full circle, so the copies close the ring evenly.",
      check: ({ ws }) => goesAllTheWayRound(ws),
    },
    {
      title: "Your first piece",
      body: "That’s a finished drawing, saved in your sketches. Try 36 copies turned by 10, or move the circle further out. The next lesson, Knobs and seeds, picks up from this ring.",
    },
  ],
};

const knobsAndSeeds: Tutorial = {
  id: "knobs-and-seeds",
  title: "Knobs and seeds",
  summary: "Turn a number into a slider, then give every circle a random color and roll the seed for new ones.",
  minutes: 5,
  sketchTitle: "My colored rosette",
  finished: () => rosette([randomFill(), block("shape_circle", {}, { X: 200, Y: 0, SIZE: sizeKnob() }), turn(15)]),
  start: () => firstPiece.finished(),
  steps: [
    {
      title: "Where you left off",
      body: "This is the ring from the first lesson: 24 circles, each turned 15 degrees from the one before. You’ll add a slider for their size, then give each one its own color.",
    },
    {
      title: "Add a knob",
      body: "Open Knobs, click New knob… and call it `size`. Then drag the new “size” block onto the circle’s size, where it says 160. A knob turns a number into a slider in the panel on the right.",
      highlight: { pick: [{ type: "knob_get", not: { NAME: "paper" } }] },
      learn: learn("knob_number"),
      check: ({ ws }) => blocksOf(ws, "shape_circle").some((c) => inputContains(c, "SIZE", "knob_get")),
    },
    {
      title: "Turn the knob",
      body: "Drag the `size` slider in the knobs panel and watch the rosette open and close. Knobs let you explore without touching the blocks.",
      panel: true,
      check: ({ knobChanged }) => knobChanged(),
    },
    {
      title: "Add color",
      body: "Drag “fill with” down into the repeat, just above the circle. Then open Color and drop “random color from palette” onto its white swatch. Every circle now picks its own color.",
      highlight: { block: "color_random_from_palette", pick: [{ type: "color_random_from_palette" }] },
      learn: learn("color_random_from_palette"),
      check: ({ ws }) => blocksOf(ws, "color_fill").some((f) => within(f, "repeat_times") && inputContains(f, "COLOR", "color_random_from_palette")),
    },
    {
      title: "Try another seed",
      body: "The random colors come from the seed. Click New seed in the knobs panel to roll a different set of colors. Keep the one you like best.",
      panel: true,
      check: ({ state, startSeed }) => !!state.current && state.current.meta.seed !== startSeed,
    },
    {
      title: "Your colored rosette",
      body: "Knobs let you explore without touching the blocks, and the seed keeps random choices the same until you roll it. Try a bigger knob range, or your own palette colors.",
    },
  ],
};

function loopSeconds(ws: Workspace | null) {
  const b = blocksOf(ws, "canvas_loop_length").find((l) => within(l, "canvas_setup"));
  return b ? Number(b.getFieldValue("SECONDS")) : null;
}

const ringTurns = (ws: Workspace | null) => blocksOf(ws, "transform_rotate").filter((t) => !within(t, "repeat_times"));

function ringMath(ws: Workspace | null) {
  return ringTurns(ws).flatMap((t) => t.getInputTargetBlock("ANGLE")?.getDescendants(false).filter((d) => d.type === "math_arithmetic") ?? []);
}

const usesProgress = (m: Block) => m.getDescendants(false).some((d) => d.type === "time_phase");
const multipliesProgress = (m: Block) => m.getFieldValue("OP") === "MULTIPLY" && usesProgress(m);

function seamlessSpin(ws: Workspace | null) {
  return ringMath(ws).some((m) => {
    if (!multipliesProgress(m)) return false;
    const factor = numberIn(m, "A") ?? numberIn(m, "B");
    return factor != null && factor > 0 && factor % 360 === 0;
  });
}

const circleSwings = (ws: Workspace | null) => blocksOf(ws, "time_osc").filter((o) => within(o, "shape_circle"));

function swingsOncePerLoop(ws: Workspace | null) {
  const loop = loopSeconds(ws);
  return loop != null && circleSwings(ws).some((o) => numberIn(o, "PERIOD") === loop);
}

const makeItLoop: Tutorial = {
  id: "make-it-loop",
  title: "Make it loop",
  summary: "Turn the still ring into an animation that loops seamlessly, using loop progress.",
  minutes: 6,
  sketchTitle: "My first loop",
  finished: () => rosette([randomFill(), block("shape_circle", {}, { X: 200, Y: 0, SIZE: sizeKnob() }), turn(15)], { spin: true }),
  start: () => knobsAndSeeds.finished(),
  steps: [
    {
      title: "Loops that never end",
      body: "Animations in Tendril are loops: the last frame leads straight back into the first, so they can play forever without a jump. Let’s make the ring from Knobs and seeds move.",
    },
    {
      title: "Make it an animation",
      body: "In the “setup” block, click “a still image” and choose “an animation”. The canvas starts counting time.",
      highlight: { block: "canvas_setup" },
      check: ({ ws }) => blocksOf(ws, "canvas_setup").some((b) => b.getFieldValue("MODE") === "animated"),
    },
    {
      title: "Set the loop length",
      body: "Open Canvas in the toolbox and drag “loop every 6 seconds” into the “setup” block. One loop now lasts 6 seconds.",
      highlight: { block: "canvas_loop_length", pick: [{ type: "canvas_loop_length" }] },
      learn: learn("canvas_loop_length"),
      check: ({ ws }) => loopSeconds(ws) != null,
    },
    {
      title: "Turn the whole ring",
      body: "Open Move and turn, then drag “turn by 45 degrees” into the “draw” block, between “move by” and the repeat. The ring tilts, but it doesn’t move yet, because 45 never changes.",
      highlight: { block: "transform_move", pick: [{ type: "transform_rotate", already: 1 }] },
      learn: learn("transform_rotate"),
      check: ({ ws }) => ringTurns(ws).length > 0,
    },
    {
      title: "Make room for some math",
      body: "Open Numbers and drop “1 + 1” onto the 45. The angle is now worked out from two numbers. Next, you’ll swap them for ones that make the ring spin.",
      highlight: { pick: [{ type: "math_arithmetic" }] },
      check: ({ ws }) => ringMath(ws).length > 0,
    },
    {
      title: "Add loop progress",
      body: "Open Time and drop “loop progress” onto the first 1. It goes from 0 to 1 during each loop, so the ring now moves, but only by 1 degree. Look closely!",
      highlight: { block: "math_arithmetic", pick: [{ type: "time_phase" }] },
      learn: learn("time_phase"),
      check: ({ ws }) => ringMath(ws).some(usesProgress),
    },
    {
      title: "Switch to multiplying",
      body: "Click the + next to “loop progress” and choose ×. Multiplying lets you stretch that tiny turn into a bigger one.",
      highlight: { block: "math_arithmetic" },
      check: ({ ws }) => ringMath(ws).some(multipliesProgress),
    },
    {
      title: "Make a full turn",
      body: "Change the 1 after the × to 360. The angle now goes from 0 to 360 degrees, so the ring makes one full turn per loop and ends where it began.",
      highlight: { block: "math_arithmetic" },
      learn: { label: "Polar noise loops", url: "https://thecodingtrain.com/challenges/136-polar-noise-loops", source: "The Coding Train" },
      check: ({ ws }) => seamlessSpin(ws),
    },
    {
      title: "Watch it loop",
      body: "Watch the time bar under the canvas. When it wraps around, nothing jumps: that’s a seamless loop.",
    },
    {
      title: "A loop of your own",
      body: "That’s a finished loop, and you can save it as a video or GIF with Export. Change 360 to 720 for two turns per loop, or to -360 to turn the other way.",
    },
  ],
};

const ringFill = (ws: Workspace | null) => blocksOf(ws, "color_fill").filter((f) => within(f, "repeat_times"));

/** True when the ring has a whole number of rounds through the palette’s 5 colors, so they don’t jump where it closes. */
function colorsComeRoundEvenly(ws: Workspace | null) {
  return goesAllTheWayRound(ws) && blocksOf(ws, "repeat_times").some((r) => (numberIn(r, "TIMES") ?? 1) % 5 === 0);
}

const breathing: Tutorial = {
  id: "breathing",
  title: "Breathing circles",
  summary: "Let every circle grow and shrink once a loop, then color them in order around the ring.",
  minutes: 6,
  sketchTitle: "My breathing ring",
  finished: () =>
    rosette(
      [
        block("color_fill", {}, { COLOR: block("color_from_palette", {}, { INDEX: block("variables_get", { VAR: "i" }), PALETTE: palette() }) }),
        block("shape_circle", {}, { X: 200, Y: 0, SIZE: block("time_osc", {}, { A: 50, B: sizeKnob(), PERIOD: 6 }) }),
        turn(18),
      ],
      { spin: true, times: 20 },
    ),
  start: () => makeItLoop.finished(),
  steps: [
    {
      title: "Where you left off",
      body: "The ring from Make it loop turns once every 6 seconds. Now each circle will grow and shrink as it turns, and take its color in order instead of at random.",
    },
    {
      title: "Let the circles breathe",
      body: "Open Time and drop “swing between 50 and 300” onto the circle’s size, where the `size` knob is. The knob pops out, above draw. The circles now grow and shrink, from 50 to 300 and back every 3 seconds.",
      highlight: { block: "shape_circle", pick: [{ type: "time_osc" }] },
      learn: learn("time_osc"),
      check: ({ ws }) => circleSwings(ws).length > 0,
    },
    {
      title: "Keep the knob",
      body: "Drag the `size` knob that popped out onto the swing’s 300. Now the knob sets how big the circles grow.",
      highlight: { block: "time_osc" },
      check: ({ ws }) => circleSwings(ws).some((o) => inputContains(o, "B", "knob_get")),
    },
    {
      title: "Breathe once per loop",
      body: "In the swing block, change 3 seconds to 6, the same as the loop. Each circle now breathes once per loop and ends at the size it started.",
      highlight: { block: "time_osc" },
      check: ({ ws }) => swingsOncePerLoop(ws),
    },
    {
      title: "Colors in order",
      body: "Open Color and drop “color number 0 of palette” onto “random color from” in “fill with”. The random color pops out: select it and press Delete. Every circle now takes the first color.",
      highlight: { block: "color_fill", pick: [{ type: "color_from_palette" }] },
      learn: learn("color_from_palette"),
      check: ({ ws }) => ringFill(ws).some((f) => inputContains(f, "COLOR", "color_from_palette")),
    },
    {
      title: "Count through the colors",
      body: "The repeat counts with `i`: 0 the first time round, then 1, 2 and so on. Drop “i” from Variables onto the 0. Circle 0 takes the first color, circle 1 the next, and after the last color the palette starts again.",
      highlight: { block: "color_from_palette", pick: [{ type: "variables_get", fields: { VAR: "i" } }] },
      check: ({ ws }) =>
        ringFill(ws).some((f) => {
          const color = f.getInputTargetBlock("COLOR");
          return color?.type === "color_from_palette" && inputContains(color, "INDEX", "variables_get");
        }),
    },
    {
      title: "Close the ring evenly",
      body: "The palette has 5 colors, but there are 24 circles, so the order jumps where the ring closes. Make it repeat 20 times and turn by 18 degrees. 20 is 4 rounds of 5 colors, and 20 × 18 is still 360.",
      highlight: { block: "repeat_times" },
      check: ({ ws }) => colorsComeRoundEvenly(ws),
    },
    {
      title: "Your breathing ring",
      body: "That’s a finished loop. Change the swing to 3 seconds for two breaths per loop, or try 15 circles turned by 24.",
    },
  ],
};

const canvasSize = (which: "width" | "height") => block("canvas_value", { WHICH: which });
const rowValue = (type: string, column: string) => block(type, { FIELD: column }, { ROW: block("variables_get", { VAR: "row" }) });

const yourData: Tutorial = {
  id: "your-data",
  title: "Bring your own data",
  summary: "Turn a year of weather into a picture, one circle per day, then swap in data of your own.",
  minutes: 12,
  sketchTitle: "My first data piece",
  sampleData: "weather-2025.json",
  finished: () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [
        paperKnob(),
        block("color_no_stroke"),
        block("data_each_row_numbered", { ROW: "row", I: "n" }, {
          DO: [
            block("color_fill", {}, { COLOR: block("color_from_palette", {}, { INDEX: rowValue("data_category", "sky"), PALETTE: palette() }) }),
            block("shape_circle", {}, {
              X: block("data_map", {}, { V: block("variables_get", { VAR: "n" }), A: 0, B: 364, C: 0, D: canvasSize("width") }),
              Y: block("data_map", {}, { V: rowValue("data_field", "high"), A: -0.9, B: 28.4, C: canvasSize("height"), D: 0 }),
              SIZE: rowValue("data_field", "rain"),
            }),
          ],
        }),
      ],
    }),
  start: () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [paperKnob(), block("color_no_stroke"), block("color_fill", {}, { COLOR: "#1a1917" })],
    }),
  steps: [
    {
      title: "One row is one day",
      body: "The table under the blocks holds a year of weather. Each row is one day, and each column is something measured that day: the high, the low, the rain and the sky. The next step hides the table to make room, and Show data brings it back.",
      table: true,
    },
    {
      title: "A circle for every day",
      body: "Open Data in the toolbox and drag “for each row number n in the data” into draw, under “fill with”. Then drag a circle from Shapes into its gap. That draws 365 circles, but they’re stacked up, so they look like one.",
      highlight: { block: "data_each_row_numbered", pick: [{ type: "data_each_row_numbered" }, { type: "shape_circle" }] },
      learn: learn("data_each_row_numbered"),
      check: ({ ws }) => circleForEveryRow(ws),
    },
    {
      title: "Size from the rain",
      body: "Drop “high of row” from Data onto the circle’s size, where it says 200. Then click `high` and choose `rain`. Each circle is now as wide as that day’s rain, so the stack shrinks to the wettest day.",
      highlight: { block: "shape_circle", pick: [{ type: "data_field" }] },
      learn: learn("data_field"),
      check: ({ ws }) => circleReads(ws, "SIZE", "rain"),
    },
    {
      title: "Spread out the days",
      body: "`n` is the row’s number, from 0 to 364. Drop “n” from Variables onto the circle’s x. Each day moves one pixel further right, so the year fills the left third of the canvas. Dry days have size 0, so they leave gaps.",
      highlight: { block: "shape_circle", pick: [{ type: "variables_get", fields: { VAR: "n" } }] },
      check: ({ ws }) => circleUsesRowNumber(ws),
    },
    {
      title: "Height from temperature",
      body: "Drop “high of row” from Data onto the circle’s y. The days bunch up at the top, because the highs only go from -0.9 to 28.4 and the canvas is 1080 tall.",
      highlight: { block: "shape_circle", pick: [{ type: "data_field", already: 1 }] },
      check: ({ ws }) => circleReads(ws, "Y", "high"),
    },
    {
      title: "Scale it to fit",
      body: "Drop “scale … from … to …” from Data onto the circle’s y. “high of row” pops out, above draw: drag it into the scale block’s first slot. The from numbers fill in with the coldest and warmest day. The to numbers are places on the canvas: y is 0 at the top edge and 1080 at the bottom, so they stretch the days over its whole height.",
      highlight: { block: "data_map", pick: [{ type: "data_map" }] },
      learn: learn("data_map"),
      check: ({ ws }) => heightScaled(ws),
    },
    {
      title: "Put warm days on top",
      body: "The warm summer days are at the bottom, because y counts down from the top of the canvas. Change the to numbers to 1080 – 0. The coldest day now lands at the bottom and the warmest at the top.",
      highlight: { block: "data_map" },
      learn: learn("data_map", 1),
      check: ({ ws }) => warmDaysOnTop(ws),
    },
    {
      title: "Follow the canvas",
      body: "1080 is how tall the canvas is now. Make it shorter in setup, and the coldest days would fall off the bottom. Open Canvas and drop “width” onto the 1080, then click `width` and choose `height`. `height` is always the canvas’s height, so the days fit at any size.",
      highlight: { block: "data_map", pick: [{ type: "canvas_value", fields: { WHICH: "width" } }] },
      check: ({ ws }) => heightFollowsCanvas(ws),
    },
    {
      title: "Use the whole width",
      body: "The days need the same help going across. Drop another scale block onto the circle’s x, then drag “n” from above draw into its first slot. Then drop “width” from Canvas onto its 1080. The first row lands on the left edge and the last on the right, however wide the canvas is.",
      highlight: { block: "shape_circle", pick: [{ type: "data_map", already: 1 }, { type: "canvas_value", fields: { WHICH: "width" } }] },
      check: ({ ws }) => yearFillsWidth(ws),
    },
    {
      title: "Pick from a palette",
      body: "Drag “fill with” into the “for each” block, above the circle, so it runs for every day. Then drop “color number 0 of palette” from Color onto its swatch. Every circle takes the first color.",
      highlight: { block: "color_fill", pick: [{ type: "color_from_palette" }] },
      check: ({ ws }) => fillsFromPalette(ws),
    },
    {
      title: "Color by the sky",
      body: "Drop “group number of sky of row” from Data onto the 0. It counts each kind of sky: the first is 0, the next 1, and so on. Every kind gets its own color.",
      highlight: { block: "color_from_palette", pick: [{ type: "data_category" }] },
      check: ({ ws }) => coloredBySky(ws),
    },
    {
      title: "Now bring your own",
      body: "That’s a year of rain. To put your own data in its place, click Open data, choose a CSV or JSON file, then Use with this sketch. Where a block says its column isn’t in the data, click the name and choose one of yours.",
      action: "open-data",
    },
  ],
};

const inGrid = (b: Block) => within(b, "repeat_grid");

function gridOfNine(ws: Workspace | null) {
  return blocksOf(ws, "repeat_grid").some((g) => numberIn(g, "COLS") === 9 && numberIn(g, "ROWS") === 9);
}

function picksQuarterTurns(ws: Workspace | null) {
  return blocksOf(ws, "transform_rotate").some((t) => {
    const pick = t.getInputTargetBlock("ANGLE");
    if (!inGrid(t) || pick?.type !== "random_pick") return false;
    const angles = pick.inputParts().filter((p) => pick.getInputTargetBlock(p.name)).map((p) => numberIn(pick, p.name));
    if (angles.length < 2 || !angles.every((a) => a != null && a % 90 === 0)) return false;
    return new Set(angles.map((a) => (((a ?? 0) % 180) + 180) % 180)).size > 1;
  });
}

const tileMaze: Tutorial = {
  id: "tile-maze",
  title: "A maze of tiles",
  summary: "Fill a grid with one tile and turn each copy at random. Two ways of turning make a maze.",
  minutes: 8,
  sketchTitle: "My first maze",
  finished: () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [
        paperKnob(),
        block("color_stroke", {}, { COLOR: "#1a1917" }),
        block("color_stroke_weight", {}, { W: 8 }),
        block("repeat_grid", { X: "x", Y: "y", SIZE: "cell", I: "i" }, {
          COLS: 9,
          ROWS: 9,
          DO: [
            block("transform_saved", {}, {
              DO: [
                block("transform_move", {}, { X: block("variables_get", { VAR: "x" }), Y: block("variables_get", { VAR: "y" }) }),
                block("transform_rotate", {}, { ANGLE: block("random_pick", {}, { A: 0, B: 90 }) }),
                block("shape_line", {}, { X1: -60, Y1: -60, X2: 60, Y2: 60 }),
              ],
            }),
          ],
        }),
      ],
    }),
  start: () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [
        paperKnob(),
        block("color_stroke", {}, { COLOR: "#1a1917" }),
        block("color_stroke_weight", {}, { W: 8 }),
        block("transform_saved", {}, {
          DO: [block("transform_move", {}, { X: 540, Y: 540 }), block("shape_line", {}, { X1: -60, Y1: -60, X2: 60, Y2: 60 })],
        }),
      ],
    }),
  steps: [
    {
      title: "One tile",
      body: "This sketch draws one tile: a slanted line in the middle of the canvas. “with saved position” keeps the move inside it, so blocks after it start from the corner again.",
      learn: learn("transform_saved"),
    },
    {
      title: "Add a grid",
      body: "Open Repeat and drag “grid of 8 columns and 8 rows” into draw, under the tile. Then make it 9 columns and 9 rows. The canvas is 1080 wide, so each cell is 120, the same size as the tile.",
      highlight: { block: "repeat_grid", pick: [{ type: "repeat_grid" }] },
      learn: learn("repeat_grid"),
      check: ({ ws }) => gridOfNine(ws),
    },
    {
      title: "Put the tile inside",
      body: "Drag “with saved position” into the grid’s gap. The tile is now drawn 81 times, but every copy lands in the middle.",
      highlight: { block: "transform_saved" },
      check: ({ ws }) => isInside(ws, "transform_saved", "repeat_grid"),
    },
    {
      title: "Move to each cell",
      body: "The grid hands you `x` and `y`, the middle of each cell. Drop “x” from Variables onto the 540 in “move by” x, and “y” onto the 540 in y. Now every cell gets its own tile.",
      highlight: { block: "transform_move", pick: [{ type: "variables_get", fields: { VAR: "x" } }, { type: "variables_get", fields: { VAR: "y" } }] },
      check: ({ ws }) =>
        blocksOf(ws, "transform_move").some((m) => inGrid(m) && inputContains(m, "X", "variables_get") && inputContains(m, "Y", "variables_get")),
    },
    {
      title: "Turn some tiles",
      body: "Drag “turn by” from Move and turn under “move by”. Drop “pick one of” from Randomness onto its angle and make it 0 and 90. Each tile now leans one way or the other, and the lines join up into a maze.",
      highlight: { block: "random_pick", pick: [{ type: "transform_rotate" }, { type: "random_pick" }] },
      learn: learn("random_pick"),
      check: ({ ws }) => picksQuarterTurns(ws),
    },
    {
      title: "Try another seed",
      body: "Which way each tile turns comes from the seed. Click New seed in the knobs panel for a different maze.",
      panel: true,
      check: ({ state, startSeed }) => !!state.current && state.current.meta.seed !== startSeed,
    },
    {
      title: "Your maze",
      body: "Any tile works the same way. Try a smaller grid, a thicker outline, or swap the line for a quarter circle or two.",
    },
  ],
};

const corner = (x: number, y: number) => block("shape_vertex", {}, { X: x, Y: y });

function wanderingCorner(ws: Workspace | null) {
  return blocksOf(ws, "shape_vertex").some(
    (v) => within(v, "shape_custom") && (inputContains(v, "X", "random_between") || inputContains(v, "Y", "random_between")),
  );
}

const mirrorShape: Tutorial = {
  id: "mirror-shape",
  title: "Mirror, mirror",
  summary: "Build a shape from corners, let one corner wander, then mirror it into a symmetrical form.",
  minutes: 6,
  sketchTitle: "My first mirror",
  finished: () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [
        paperKnob(),
        block("color_no_stroke"),
        block("color_fill", {}, { COLOR: block("knob_color", { NAME: "ink", COLOR: "#1d3557" }) }),
        block("transform_mirror", { AXIS: "xy" }, {
          DO: [
            block("shape_custom", { CLOSED: true }, {
              DO: [
                corner(540, 160),
                block("shape_vertex", {}, { X: block("random_between", {}, { A: 120, B: 480 }), Y: 360 }),
                corner(440, 540),
                corner(220, 760),
                corner(540, 900),
              ],
            }),
          ],
        }),
      ],
    }),
  start: () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [
        paperKnob(),
        block("color_no_stroke"),
        block("color_fill", {}, { COLOR: block("knob_color", { NAME: "ink", COLOR: "#1d3557" }) }),
        block("shape_custom", { CLOSED: true }, {
          DO: [corner(540, 160), corner(300, 360), corner(440, 540), corner(220, 760), corner(540, 900)],
        }),
      ],
    }),
  steps: [
    {
      title: "A shape of corners",
      body: "“custom shape” joins its corners in order, top to bottom, and closes the gap back to the first one. This shape only covers the left half of the canvas.",
      learn: learn("shape_custom"),
    },
    {
      title: "Let a corner wander",
      body: "Open Randomness and drop “random between” onto the x of a corner, then make it random between 120 and 480. The corner moves each time the seed changes.",
      highlight: { block: "random_between", pick: [{ type: "random_between" }] },
      learn: learn("random_between"),
      check: ({ ws }) => wanderingCorner(ws),
    },
    {
      title: "Mirror it",
      body: "Open Move and turn and drag “mirror left and right” into draw. Then drag the custom shape into its gap. The shape is drawn again, flipped, to fill the right half.",
      highlight: { block: "transform_mirror", pick: [{ type: "transform_mirror" }] },
      learn: learn("transform_mirror"),
      check: ({ ws }) =>
        blocksOf(ws, "transform_mirror").some((m) => m.getFieldValue("AXIS") !== "y" && m.getDescendants(false).some((d) => d.type === "shape_custom")),
    },
    {
      title: "Four ways",
      body: "Click “left and right” on the mirror block and choose “four ways”. Now the shape flips top to bottom as well.",
      highlight: { block: "transform_mirror" },
      check: ({ ws }) => blocksOf(ws, "transform_mirror").some((m) => m.getFieldValue("AXIS") === "xy" && m.getDescendants(false).some((d) => d.type === "shape_custom")),
    },
    {
      title: "Roll the seed",
      body: "Click New seed a few times. Every copy uses the same random numbers, so the halves always match.",
      panel: true,
      check: ({ state, startSeed }) => !!state.current && state.current.meta.seed !== startSeed,
    },
    {
      title: "Your mirrored form",
      body: "Let more corners wander, or swap corners for “curve through” blocks from Shapes for soft, rounded forms.",
    },
  ],
};

const strings = (ws: Workspace | null) => blocksOf(ws, "shape_line").filter((l) => within(l, "repeat_times"));
const isCounter = (b: Block | null) => b?.type === "variables_get";

function multiplies(b: Block, input: string) {
  const m = b.getInputTargetBlock(input);
  return m?.type === "math_arithmetic" && m.getFieldValue("OP") === "MULTIPLY";
}

/** True when `input` of `b` is the counter times `step`, either way round. */
function countsBy(b: Block, input: string, step: number) {
  const m = b.getInputTargetBlock(input);
  if (!m || !multiplies(b, input)) return false;
  return (isCounter(m.getInputTargetBlock("A")) && numberIn(m, "B") === step) || (isCounter(m.getInputTargetBlock("B")) && numberIn(m, "A") === step);
}

const mirrorsStrings = (ws: Workspace | null, axis?: string) =>
  blocksOf(ws, "transform_mirror").some((m) => (!axis || m.getFieldValue("AXIS") === axis) && m.getDescendants(false).some((d) => d.type === "repeat_times"));

const stringArt: Tutorial = {
  id: "string-art",
  title: "Curves from straight lines",
  summary: "Draw a row of straight strings, each one a little further along, until a curve appears between them.",
  minutes: 8,
  sketchTitle: "My string art",
  finished: () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [
        paperKnob(),
        block("color_stroke_weight", {}, { W: 2 }),
        block("transform_mirror", { AXIS: "xy" }, {
          DO: [
            block("repeat_times", { VAR: "i" }, {
              TIMES: 28,
              DO: [
                block("color_stroke", {}, { COLOR: block("color_from_palette", {}, { INDEX: block("variables_get", { VAR: "i" }), PALETTE: palette() }) }),
                block("shape_line", {}, {
                  X1: 0,
                  Y1: math("MULTIPLY", block("variables_get", { VAR: "i" }), 40),
                  X2: math("MULTIPLY", block("variables_get", { VAR: "i" }), 40),
                  Y2: 1080,
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  start: () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [
        paperKnob(),
        block("color_stroke", {}, { COLOR: "#1a1917" }),
        block("color_stroke_weight", {}, { W: 2 }),
        block("shape_line", {}, { X1: 0, Y1: 400, X2: 400, Y2: 1080 }),
      ],
    }),
  steps: [
    {
      title: "One string",
      body: "This sketch draws one straight line, from the left edge of the canvas to the bottom edge. A line can’t bend, but lots of them together can draw a curve.",
      learn: learn("shape_line"),
    },
    {
      title: "Add a repeat",
      body: "Open Repeat and drag “repeat 10 times” into draw, under the line. Then make it repeat 28 times.",
      highlight: { block: "repeat_times", pick: [{ type: "repeat_times" }] },
      learn: learn("repeat_times"),
      check: ({ ws }) => blocksOf(ws, "repeat_times").some((r) => numberIn(r, "TIMES") === 28),
    },
    {
      title: "Put the line inside",
      body: "Drag the line into the repeat’s gap. It’s drawn 28 times now, but every copy lands in the same place.",
      highlight: { block: "shape_line" },
      check: ({ ws }) => strings(ws).length > 0,
    },
    {
      title: "Make room for some math",
      body: "Open Numbers and drop “1 + 1” onto the line’s first y, where it says 400. Then click the + and choose ×.",
      highlight: { block: "shape_line", pick: [{ type: "math_arithmetic" }] },
      check: ({ ws }) => strings(ws).some((l) => multiplies(l, "Y1")),
    },
    {
      title: "Slide the start down",
      body: "The repeat counts with `i`: 0 the first time round, then 1, 2 and so on up to 27. Drop “i” from Variables onto the first 1, and change the other 1 to 40. Each string now starts 40 further down the left edge, so they fan out.",
      highlight: { block: "shape_line", pick: [{ type: "variables_get", fields: { VAR: "i" } }] },
      check: ({ ws }) => strings(ws).some((l) => countsBy(l, "Y1", 40)),
    },
    {
      title: "Slide the end along",
      body: "Do the same for the line’s second x, where it says 400: drop “1 + 1”, choose ×, then make it `i` × 40. As each string’s start moves down, its end moves right, and a curve appears that none of the strings draws on its own.",
      highlight: { block: "shape_line", pick: [{ type: "math_arithmetic", already: 1 }, { type: "variables_get", fields: { VAR: "i" }, already: 1 }] },
      check: ({ ws }) => strings(ws).some((l) => countsBy(l, "Y1", 40) && countsBy(l, "X2", 40)),
    },
    {
      title: "Mirror it",
      body: "Open Move and turn and drag “mirror left and right” into draw. Then drag the repeat into its gap. The curve is drawn again in the bottom-right corner.",
      highlight: { block: "transform_mirror", pick: [{ type: "transform_mirror" }] },
      learn: learn("transform_mirror"),
      check: ({ ws }) => mirrorsStrings(ws),
    },
    {
      title: "Four corners",
      body: "Click “left and right” on the mirror block and choose “four ways”. Now every corner has a curve, and the strings cross in the middle.",
      highlight: { block: "transform_mirror" },
      check: ({ ws }) => mirrorsStrings(ws, "xy"),
    },
    {
      title: "Color each string",
      body: "Drag “outline with” down into the repeat, just above the line, so it runs for every string. Then open Color and drop “color number 0 of palette” onto its swatch.",
      highlight: { block: "color_stroke", pick: [{ type: "color_from_palette" }] },
      learn: learn("color_from_palette"),
      check: ({ ws }) => blocksOf(ws, "color_stroke").some((s) => within(s, "repeat_times") && inputContains(s, "COLOR", "color_from_palette")),
    },
    {
      title: "Count through the colors",
      body: "Drop “i” from Variables onto the 0. String 0 takes the first color, string 1 the next, and after the last color the palette starts again.",
      highlight: { block: "color_from_palette", pick: [{ type: "variables_get", fields: { VAR: "i" }, already: 2 }] },
      check: ({ ws }) => blocksOf(ws, "color_from_palette").some((c) => within(c, "repeat_times") && inputContains(c, "INDEX", "variables_get")),
    },
    {
      title: "Your string art",
      body: "Try 55 strings 20 apart, a thicker outline, or start the strings somewhere other than the edge.",
    },
  ],
};

const ripplesIn = (ws: Workspace | null) => blocksOf(ws, "math_modulo").filter((m) => within(m, "shape_square"));
const sides = (b: Block) => [b.getInputTargetBlock("A"), b.getInputTargetBlock("B")];
const holds = (b: Block | null, type: string) => !!b?.getDescendants(false).some((d) => d.type === type);

/** The `distance + …` a ripple’s remainder is worked out from, once there is one. */
function rippleSum(m: Block) {
  const sum = m.getInputTargetBlock("DIVIDEND");
  if (sum?.type !== "math_arithmetic" || sum.getFieldValue("OP") !== "ADD") return null;
  return sides(sum).some((s) => holds(s, "math_distance")) ? sum : null;
}

/** What the ripple’s sum adds to the distance, when it’s something × 180. */
function rippleStep(m: Block) {
  const sum = rippleSum(m);
  if (!sum) return null;
  return sides(sum).find((s) => s?.type === "math_arithmetic" && s.getFieldValue("OP") === "MULTIPLY" && (numberIn(s, "A") === 180 || numberIn(s, "B") === 180)) ?? null;
}

function measuresFromCells(ws: Workspace | null) {
  return blocksOf(ws, "math_distance").some((d) => within(d, "shape_square") && inputContains(d, "X1", "variables_get") && inputContains(d, "Y1", "variables_get"));
}

function shrunk(ws: Workspace | null) {
  return blocksOf(ws, "shape_square").some((s) => {
    const size = s.getInputTargetBlock("SIZE");
    return size?.type === "math_arithmetic" && size.getFieldValue("OP") === "DIVIDE" && holds(size.getInputTargetBlock("A"), "math_distance") && numberIn(size, "B") === 4;
  });
}

const cellVar = (name: string) => block("variables_get", { VAR: name });

const ripples: Tutorial = {
  id: "ripples",
  title: "Ripples",
  summary: "Size a grid of squares by how far they are from the middle, then set the rings flowing in a loop.",
  minutes: 10,
  sketchTitle: "My ripples",
  finished: () =>
    buildWorkspaceJson({
      mode: "animated",
      setup: [block("canvas_loop_length", { SECONDS: 6 })],
      draw: [
        paperKnob(),
        block("color_no_stroke"),
        block("color_fill", {}, { COLOR: "#1d3557" }),
        block("repeat_grid", { X: "x", Y: "y", SIZE: "cell", I: "i" }, {
          COLS: 24,
          ROWS: 24,
          DO: [
            block("shape_square", {}, {
              X: cellVar("x"),
              Y: cellVar("y"),
              SIZE: math(
                "DIVIDE",
                block("math_modulo", {}, {
                  DIVIDEND: math(
                    "ADD",
                    block("math_distance", {}, { X1: cellVar("x"), Y1: cellVar("y"), X2: block("canvas_value", { WHICH: "cx" }), Y2: block("canvas_value", { WHICH: "cy" }) }),
                    math("MULTIPLY", block("time_phase"), 180),
                  ),
                  DIVISOR: 180,
                }),
                4,
              ),
            }),
          ],
        }),
      ],
    }),
  start: () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [
        paperKnob(),
        block("color_no_stroke"),
        block("color_fill", {}, { COLOR: "#1d3557" }),
        block("repeat_grid", { X: "x", Y: "y", SIZE: "cell", I: "i" }, {
          COLS: 24,
          ROWS: 24,
          DO: [block("shape_square", {}, { X: cellVar("x"), Y: cellVar("y"), SIZE: 30 })],
        }),
      ],
    }),
  steps: [
    {
      title: "A grid of squares",
      body: "Every cell of this 24 by 24 grid gets a square of size 30. You’ll make their sizes ripple out from the middle, then set the ripples moving.",
      learn: learn("repeat_grid"),
    },
    {
      title: "Measure to the middle",
      body: "Open Numbers and drop “distance from x 0 y 0 to …” onto the square’s size, where it says 30. Then drop “x” and “y” from Variables onto its two 0s. Each square is now as wide as its distance from the middle, so most of them are huge.",
      highlight: { block: "shape_square", pick: [{ type: "math_distance" }, { type: "variables_get", fields: { VAR: "x" }, already: 1 }, { type: "variables_get", fields: { VAR: "y" }, already: 1 }] },
      learn: learn("math_distance"),
      check: ({ ws }) => measuresFromCells(ws),
    },
    {
      title: "Shrink them",
      body: "Drop “1 + 1” from Numbers onto the square’s size. The distance pops out, above draw: drag it into the first 1. Then click the + and choose ÷, and change the other 1 to 4. The squares shrink, but the ones further out still grow past their cells, which are 45 wide.",
      highlight: { block: "shape_square", pick: [{ type: "math_arithmetic" }] },
      check: ({ ws }) => shrunk(ws),
    },
    {
      title: "Start again every 180",
      body: "Drop “remainder of 7 ÷ 2” onto the first slot of the ÷. The distance pops out again: drag it into the 7, then change 2 to 180. The distance now counts up to 180 and starts again from 0, so the squares grow to fill their cells, vanish and grow again, in rings.",
      highlight: { block: "shape_square", pick: [{ type: "math_modulo" }] },
      learn: learn("math_modulo"),
      check: ({ ws }) => ripplesIn(ws).some((m) => inputContains(m, "DIVIDEND", "math_distance") && numberIn(m, "DIVISOR") === 180),
    },
    {
      title: "Make it an animation",
      body: "In the “setup” block, click “a still image” and choose “an animation”. Then open Canvas and drag “loop every 6 seconds” into setup.",
      highlight: { block: "canvas_setup", pick: [{ type: "canvas_loop_length" }] },
      learn: learn("canvas_loop_length"),
      check: ({ ws }) => blocksOf(ws, "canvas_setup").some((b) => b.getFieldValue("MODE") === "animated") && loopSeconds(ws) != null,
    },
    {
      title: "Make room to move",
      body: "Drop “1 + 1” from Numbers onto the remainder’s first slot. The distance pops out again: drag it into the first 1.",
      highlight: { block: "math_modulo", pick: [{ type: "math_arithmetic", already: 1 }] },
      check: ({ ws }) => ripplesIn(ws).some((m) => rippleSum(m) != null),
    },
    {
      title: "A step of 180",
      body: "Drop another “1 + 1” onto the other 1. Click its + and choose ×, then change its second 1 to 180.",
      highlight: { block: "math_modulo", pick: [{ type: "math_arithmetic", already: 2 }] },
      check: ({ ws }) => ripplesIn(ws).some((m) => rippleStep(m) != null),
    },
    {
      title: "Add loop progress",
      body: "Open Time and drop “loop progress” onto the last 1. It goes from 0 to 1 each loop, so every distance grows by 180, exactly one ring, and the loop ends where it began. The rings flow into the middle without a jump.",
      highlight: { block: "math_modulo", pick: [{ type: "time_phase" }] },
      learn: learn("time_phase"),
      check: ({ ws }) => ripplesIn(ws).some((m) => holds(rippleStep(m), "time_phase")),
    },
    {
      title: "Your ripples",
      body: "That’s a finished loop. For rings half as wide, change both 180s to 90 and ÷ 4 to ÷ 2, so the biggest squares still just fill their cells.",
    },
  ],
};

const dashTurns = (ws: Workspace | null) => blocksOf(ws, "transform_rotate").filter((t) => within(t, "transform_saved") && inGrid(t));

/** A dash’s turn once it’s something × 360. */
function wholeTurn(t: Block) {
  const turn = t.getInputTargetBlock("ANGLE");
  if (!turn || !multiplies(t, "ANGLE")) return null;
  return numberIn(turn, "A") === 360 || numberIn(turn, "B") === 360 ? turn : null;
}

/** The looping noise each dash’s whole turn is multiplied by. */
const winds = (ws: Workspace | null) =>
  dashTurns(ws).flatMap((t) => {
    const turn = wholeTurn(t);
    return turn ? sides(turn).filter((s): s is Block => s?.type === "time_loop_noise") : [];
  });
const isCell = (b: Block | null, name: string) => b?.type === "variables_get" && b.getFieldValue("VAR") === name;
const readsCell = (b: Block, input: string, name: string) => !!b.getInputTargetBlock(input)?.getDescendants(false).some((d) => isCell(d, name));

function zoomedIn(b: Block, input: string, name: string) {
  const part = b.getInputTargetBlock(input);
  if (part?.type !== "math_arithmetic" || part.getFieldValue("OP") !== "DIVIDE") return false;
  return isCell(part.getInputTargetBlock("A"), name) && (numberIn(part, "B") ?? 0) >= 100;
}

const dash = () => block("shape_line", {}, { X1: -22, Y1: 0, X2: 22, Y2: 0 });

const windField = (turn: BlockState[], mode: "still" | "animated" = "still") =>
  buildWorkspaceJson({
    mode,
    setup: mode === "animated" ? [block("canvas_loop_length", { SECONDS: 6 })] : [],
    draw: [
      paperKnob(),
      block("color_stroke", {}, { COLOR: "#1d3557" }),
      block("color_stroke_weight", {}, { W: 6 }),
      block("repeat_grid", { X: "x", Y: "y", SIZE: "cell", I: "i" }, {
        COLS: 18,
        ROWS: 18,
        DO: [block("transform_saved", {}, { DO: [block("transform_move", {}, { X: cellVar("x"), Y: cellVar("y") }), ...turn, dash()] })],
      }),
    ],
  });

const wind: Tutorial = {
  id: "wind",
  title: "A field in the wind",
  summary: "Turn a grid of dashes with noise until they flow in currents, then let looping noise set them swaying.",
  minutes: 10,
  sketchTitle: "My windy field",
  finished: () =>
    windField(
      [
        block("transform_rotate", {}, {
          ANGLE: math(
            "MULTIPLY",
            block("time_loop_noise", {}, { X: math("DIVIDE", cellVar("x"), 300), Y: math("DIVIDE", cellVar("y"), 300), R: 0.4 }),
            360,
          ),
        }),
      ],
      "animated",
    ),
  start: () => windField([]),
  steps: [
    {
      title: "A field of dashes",
      body: "Every cell of this 18 by 18 grid moves to its middle and draws a short dash. You’ll turn each dash with noise, so they flow like grass in the wind, then set them swaying.",
      learn: learn("repeat_grid"),
    },
    {
      title: "Turn them",
      body: "Open Move and turn and drag “turn by 45” into “with saved position”, between “move by” and the line. Every dash leans the same way.",
      highlight: { block: "transform_saved", pick: [{ type: "transform_rotate" }] },
      learn: learn("transform_rotate"),
      check: ({ ws }) => dashTurns(ws).length > 0,
    },
    {
      title: "Make room for some math",
      body: "Drop “1 + 1” from Numbers onto the 45. Click the + and choose ×, then change the second 1 to 360. That’s one whole turn, so the dashes lie flat again.",
      highlight: { block: "transform_rotate", pick: [{ type: "math_arithmetic" }] },
      check: ({ ws }) => dashTurns(ws).some((t) => wholeTurn(t) != null),
    },
    {
      title: "Add some noise",
      body: "Open Time and drop “looping noise at x 0 y 0” onto the first 1. Noise is a number between 0 and 1 that changes smoothly from place to place. Every dash reads it at the same place, 0 and 0, so they all turn together.",
      highlight: { block: "transform_rotate", pick: [{ type: "time_loop_noise" }] },
      learn: learn("time_loop_noise"),
      check: ({ ws }) => winds(ws).length > 0,
    },
    {
      title: "A place for every dash",
      body: "Drop “x” from Variables onto the noise’s x, and “y” onto its y. Each dash now reads the noise at its own cell and turns its own way. But the cells are far apart in the noise, so the dashes look scattered.",
      highlight: { block: "time_loop_noise", pick: [{ type: "variables_get", fields: { VAR: "x" }, already: 1 }, { type: "variables_get", fields: { VAR: "y" }, already: 1 }] },
      check: ({ ws }) => winds(ws).some((n) => readsCell(n, "X", "x") && readsCell(n, "Y", "y")),
    },
    {
      title: "Zoom in",
      body: "Drop “1 + 1” onto the noise’s x. The `x` pops out, above draw: drag it into the first 1, then choose ÷ and make the other 1 300. Do the same for y. Neighbors now read the noise close together, so they turn nearly alike, and the dashes flow in currents.",
      highlight: { block: "time_loop_noise", pick: [{ type: "math_arithmetic", already: 1 }, { type: "math_arithmetic", already: 2 }] },
      check: ({ ws }) => winds(ws).some((n) => zoomedIn(n, "X", "x") && zoomedIn(n, "Y", "y")),
    },
    {
      title: "Make it an animation",
      body: "In the “setup” block, click “a still image” and choose “an animation”. Then open Canvas and drag “loop every 6 seconds” into setup. Looping noise walks a small circle through the noise once a loop, so the dashes sway and come back to where they began.",
      highlight: { block: "canvas_setup", pick: [{ type: "canvas_loop_length" }] },
      learn: learn("canvas_loop_length"),
      check: ({ ws }) => blocksOf(ws, "canvas_setup").some((b) => b.getFieldValue("MODE") === "animated") && loopSeconds(ws) != null,
    },
    {
      title: "Calm the wind",
      body: "The noise’s radius is how big that circle is. Change it from 1 to 0.4 and the dashes sway gently instead of spinning.",
      highlight: { block: "time_loop_noise" },
      check: ({ ws }) => winds(ws).some((n) => {
        const r = numberIn(n, "R");
        return r != null && r > 0 && r < 1;
      }),
    },
    {
      title: "Your windy field",
      body: "That’s a finished loop. Try ÷ 150 for smaller gusts, a longer dash, or a grid of 30 with a thinner outline.",
    },
  ],
};

export const TUTORIALS: Tutorial[] = [firstPiece, knobsAndSeeds, makeItLoop, breathing, yourData, tileMaze, mirrorShape, stringArt, ripples, wind];
