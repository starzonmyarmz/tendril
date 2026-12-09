import type * as Blockly from "blockly/core";
import { block, buildWorkspaceJson, LEARN, type LearnLink } from "../blocks";
import type { AppState } from "../state/store";
import { blocksOf, hasBlock, inputContains, isInside, numberIn, within } from "./checks";

export interface CheckContext {
  ws: Blockly.Workspace | null;
  state: AppState;
  /** The seed when the step began. */
  startSeed: number;
  /** True once any knob has moved away from the value it had when the step began. */
  paramChanged: () => boolean;
}

export interface TutorialStep {
  title: string;
  body: string;
  /** Toolbox category to point at, and a block type to outline in the workspace. */
  highlight?: { category?: string; block?: string };
  learn?: LearnLink;
  action?: "open-data";
  /** Moves on by itself once this returns true. Steps without a check show a Next button. */
  check?: (ctx: CheckContext) => boolean;
}

export interface Tutorial {
  id: string;
  title: string;
  summary: string;
  minutes: number;
  sketchTitle: string;
  start: () => object;
  steps: TutorialStep[];
}

const learn = (type: string, index = 0): LearnLink | undefined => LEARN[type]?.links[index];
const paperKnob = () => block("canvas_background", {}, { COLOR: block("knob_color", { NAME: "paper", COLOR: "#f4f2ee" }) });
const center = () => block("transform_move", {}, { X: block("canvas_value", { WHICH: "cx" }), Y: block("canvas_value", { WHICH: "cy" }) });

function goesAllTheWayRound(ws: Blockly.Workspace | null) {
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

const firstPiece: Tutorial = {
  id: "first-piece",
  title: "A rosette of circles",
  summary: "Repeat one circle, turn it, add a knob and color. You'll end with a finished piece.",
  minutes: 8,
  sketchTitle: "My first rosette",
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
      highlight: { category: "repeat", block: "repeat_times" },
      learn: learn("repeat_times"),
      check: ({ ws }) => hasBlock(ws, "repeat_times"),
    },
    {
      title: "Put the circle inside",
      body: "Drag the circle into the repeat block's gap. Now it's drawn 10 times, but every copy lands on the same spot, so it still looks like one.",
      highlight: { block: "shape_circle" },
      check: ({ ws }) => isInside(ws, "shape_circle", "repeat_times"),
    },
    {
      title: "Turn a little each time",
      body: "Open Move and turn and drag “turn by 45°” into the repeat, under the circle. Turns add up, so each copy is drawn a little further round.",
      highlight: { category: "transform", block: "transform_rotate" },
      learn: learn("transform_rotate"),
      check: ({ ws }) => isInside(ws, "transform_rotate", "repeat_times"),
    },
    {
      title: "Go all the way round",
      body: "Click the numbers to change them: repeat 24 times and turn by 15°. 24 × 15 is 360, one full circle, so the copies close the ring evenly.",
      check: ({ ws }) => goesAllTheWayRound(ws),
    },
    {
      title: "Add a knob",
      body: "Open Knobs and drop “knob size” onto the circle's size, where it says 160. A knob turns a number into a slider in the panel on the right.",
      highlight: { category: "knobs", block: "knob_number" },
      learn: learn("knob_number"),
      check: ({ ws }) => blocksOf(ws, "shape_circle").some((c) => inputContains(c, "SIZE", "knob_number")),
    },
    {
      title: "Turn the knob",
      body: "Drag the size slider in the parameters panel and watch the rosette open and close. Knobs let you explore without touching the blocks.",
      check: ({ paramChanged }) => paramChanged(),
    },
    {
      title: "Add color",
      body: "Drag “fill with” down into the repeat, just above the circle. Then open Color and drop “random color from palette” onto its white swatch. Every circle now picks its own color.",
      highlight: { category: "color", block: "color_random_from_palette" },
      learn: learn("color_random_from_palette"),
      check: ({ ws }) => blocksOf(ws, "color_fill").some((f) => within(f, "repeat_times") && inputContains(f, "COLOR", "color_random_from_palette")),
    },
    {
      title: "Try another seed",
      body: "The random colors come from the seed. Click New seed in the parameters panel to roll a different set of colors. Keep the one you like best.",
      check: ({ state, startSeed }) => !!state.current && state.current.meta.seed !== startSeed,
    },
    {
      title: "Your first piece",
      body: "That's a finished artwork, saved in your sketches. Try more copies with smaller turns, a bigger knob range, or your own palette colors.",
    },
  ],
};

function loopSeconds(ws: Blockly.Workspace | null) {
  const b = blocksOf(ws, "canvas_loop_length").find((l) => within(l, "canvas_setup"));
  return b ? Number(b.getFieldValue("SECONDS")) : null;
}

function spinsWithPhase(ws: Blockly.Workspace | null) {
  return blocksOf(ws, "transform_rotate").some((t) => !within(t, "repeat_times") && inputContains(t, "ANGLE", "time_phase"));
}

function seamlessSpin(ws: Blockly.Workspace | null) {
  return blocksOf(ws, "transform_rotate").some((t) => {
    if (within(t, "repeat_times")) return false;
    const angle = t.getInputTargetBlock("ANGLE");
    if (!angle) return false;
    return angle.getDescendants(false).some((m) => {
      if (m.type !== "math_arithmetic" || m.getFieldValue("OP") !== "MULTIPLY") return false;
      if (!m.getDescendants(false).some((d) => d.type === "time_phase")) return false;
      const factor = numberIn(m, "A") ?? numberIn(m, "B");
      return factor != null && factor > 0 && factor % 360 === 0;
    });
  });
}

function breathesInTime(ws: Blockly.Workspace | null) {
  const loop = loopSeconds(ws);
  if (!loop) return false;
  return blocksOf(ws, "time_osc").some((o) => {
    if (!within(o, "shape_circle")) return false;
    const period = numberIn(o, "PERIOD");
    if (!period || period <= 0) return false;
    const n = loop / period;
    return Math.abs(n - Math.round(n)) < 0.01;
  });
}

const makeItLoop: Tutorial = {
  id: "make-it-loop",
  title: "Make it loop",
  summary: "Turn a still ring into an animation that loops seamlessly, using loop progress and a swing.",
  minutes: 7,
  sketchTitle: "My first loop",
  start: () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [
        paperKnob(),
        block("color_no_stroke"),
        center(),
        block("repeat_times", { VAR: "i" }, {
          TIMES: 12,
          DO: [
            block("color_fill", {}, {
              COLOR: block("color_from_palette", {}, {
                INDEX: block("variables_get", { VAR: "i" }),
                PALETTE: block("knob_palette", { NAME: "palette", C1: "#1d3557", C2: "#457b9d", C3: "#e63946", C4: "#f1c453", C5: "#2a9d8f" }),
              }),
            }),
            block("shape_circle", {}, { X: 220, Y: 0, SIZE: 70 }),
            block("transform_rotate", {}, { ANGLE: 30 }),
          ],
        }),
      ],
    }),
  steps: [
    {
      title: "Loops that never end",
      body: "Animations in Tendril are loops: the last frame leads straight back into the first, so they can play forever without a jump. Let's make this ring move.",
    },
    {
      title: "Make it an animation",
      body: "In the “at start” block, click “a still image” and choose “an animation”. The canvas starts counting time.",
      highlight: { block: "canvas_setup" },
      check: ({ ws }) => blocksOf(ws, "canvas_setup").some((b) => b.getFieldValue("MODE") === "animated"),
    },
    {
      title: "Set the loop length",
      body: "Open Canvas and drag “loop every 6 seconds” into the “at start” block. One loop now lasts 6 seconds.",
      highlight: { category: "canvas", block: "canvas_loop_length" },
      learn: learn("canvas_loop_length"),
      check: ({ ws }) => loopSeconds(ws) != null,
    },
    {
      title: "Spin with loop progress",
      body: "Drag “turn by” from Move and turn into draw, right under “move by” (not inside the repeat). Then open Time and drop “loop progress” onto its angle.",
      highlight: { category: "time", block: "time_phase" },
      learn: learn("time_phase"),
      check: ({ ws }) => spinsWithPhase(ws),
    },
    {
      title: "Make it seamless",
      body: "Loop progress goes from 0 to 1 once per loop, so the ring only turns 1°. From Numbers, put a “×” block on the angle with loop progress on one side and 360 on the other. Now the ring makes exactly one full turn per loop and ends where it began.",
      highlight: { category: "math" },
      learn: { label: "Polar noise loops", url: "https://thecodingtrain.com/challenges/136-polar-noise-loops", source: "The Coding Train" },
      check: ({ ws }) => seamlessSpin(ws),
    },
    {
      title: "Let the circles breathe",
      body: "Drop “swing between” from Time onto the circle's size. Make it swing between 40 and 110 every 6 seconds, the same as the loop, so the swing also ends where it started.",
      highlight: { category: "time", block: "time_osc" },
      learn: learn("time_osc"),
      check: ({ ws }) => breathesInTime(ws),
    },
    {
      title: "Watch it loop",
      body: "Press play under the canvas if it's paused and watch the time bar. When it wraps around, nothing jumps: that's a seamless loop.",
    },
    {
      title: "A loop of your own",
      body: "Done. Export it as a video or GIF with Export. Try a loop of 3 seconds for a snappier pace, or 720 for two turns per loop.",
    },
  ],
};

function dataFields(state: AppState): string[] {
  try {
    const rows = JSON.parse(state.current?.files["data.json"] || "[]") as Record<string, unknown>[];
    return Object.keys(rows[0] || {});
  } catch {
    return [];
  }
}

const LOOPS = ["data_each_row_numbered", "data_each_row"];
const inRowLoop = (b: Blockly.Block) => LOOPS.some((t) => within(b, t));

const yourData: Tutorial = {
  id: "your-data",
  title: "Bring your own data",
  summary: "Load a dataset, draw one dot per row and place each dot with map range.",
  minutes: 10,
  sketchTitle: "My first data piece",
  start: () =>
    buildWorkspaceJson({
      mode: "still",
      draw: [paperKnob(), block("color_no_stroke"), block("color_fill", {}, { COLOR: "#1a1917" })],
    }),
  steps: [
    {
      title: "Load some data",
      body: "Click Open data, pick “A year of weather”, then choose Use with this sketch. The data is saved inside the sketch.",
      action: "open-data",
      check: ({ state }) => (state.current?.files["data.json"]?.length ?? 0) > 2,
    },
    {
      title: "Repeat for every row",
      body: "Open Data in the toolbox and drag “for each row number n in the data” into draw, under “fill with”. Whatever goes inside runs once per row: 365 times for a year of weather.",
      highlight: { category: "data", block: "data_each_row_numbered" },
      learn: learn("data_each_row"),
      check: ({ ws }) => LOOPS.some((t) => hasBlock(ws, t)),
    },
    {
      title: "One dot per row",
      body: "Drag a circle from Shapes into the for each block and set its size to 14. All the dots land in the middle for now.",
      highlight: { category: "shapes", block: "shape_circle" },
      check: ({ ws }) => blocksOf(ws, "shape_circle").some(inRowLoop),
    },
    {
      title: "Spread them out",
      body: "Drop “map range” from Data onto the circle's x. Put “n” from Variables in its first slot and map from 0 – 365 to 0 – 1080. Day 0 lands on the left, the last day on the right.",
      highlight: { category: "data", block: "data_map" },
      learn: learn("data_map", 1),
      check: ({ ws }) =>
        blocksOf(ws, "shape_circle").some((c) => inRowLoop(c) && inputContains(c, "X", "data_map") && inputContains(c, "X", "variables_get")),
    },
    {
      title: "Height from temperature",
      body: "Drop another “map range” onto the circle's y. Put “value of row” from Data in its first slot and type high where it says value. Map from -10 – 35 to 1000 – 80, so warm days float up.",
      highlight: { category: "data", block: "data_field" },
      check: ({ ws, state }) => {
        const fields = dataFields(state);
        return blocksOf(ws, "shape_circle").some(
          (c) =>
            inRowLoop(c) &&
            inputContains(c, "Y", "data_map") &&
            blocksOf(ws, "data_field").some((f) => fields.includes(f.getFieldValue("FIELD")) && within(f, "shape_circle")),
        );
      },
    },
    {
      title: "Color by the sky",
      body: "Move “fill with” into the for each block, above the circle. Drop “color number of palette” from Color onto its swatch, then “group number of sky of row” from Data onto the number. Each kind of sky gets its own color.",
      highlight: { category: "data", block: "data_category" },
      check: ({ ws }) =>
        blocksOf(ws, "color_fill").some(
          (f) => inRowLoop(f) && (inputContains(f, "COLOR", "data_category") || inputContains(f, "COLOR", "data_field") || inputContains(f, "COLOR", "data_map")),
        ),
    },
    {
      title: "A year in dots",
      body: "Every dot is one day. Make the dots bigger, change the palette, or open the command palette and choose Suggest sketches from data for more ideas.",
    },
  ],
};

export const TUTORIALS: Tutorial[] = [firstPiece, makeItLoop, yourData];
