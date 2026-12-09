import { block, buildWorkspaceJson, compileWorkspaceJson, knob, math, v, type InputValue } from "../blocks";
import type { BlockState } from "../blocks";
import type { FieldInfo, LoadedData } from "./schema";

export interface Suggestion {
  id: string;
  title: string;
  description: string;
  workspace: object;
  code: string;
}

const TREE_FIELDS = ["depth", "parent", "childCount"];
const DAY = 86400000;

interface Measure {
  name: string;
  expr: () => BlockState;
  min: number;
  max: number;
  gaps: boolean;
}

interface Picked {
  rows: number;
  tree: boolean;
  maxDepth: number;
  maxChildren: number;
  measures: Measure[];
  category: FieldInfo | null;
  date: { name: string; expr: () => BlockState; min: number; max: number } | null;
  lat: FieldInfo | null;
  lon: FieldInfo | null;
}

const round = (n: number) => Number(n.toPrecision(6));
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

const row = () => v("row");
const field = (name: string) => block("data_field", { FIELD: name }, { ROW: row() });
const mapRange = (value: InputValue, a: InputValue, b: InputValue, c: InputValue, d: InputValue) =>
  block("data_map", {}, { V: value, A: a, B: b, C: c, D: d });
const canvas = (which: "cx" | "cy" | "width" | "height") => block("canvas_value", { WHICH: which });
const cos = (a: InputValue) => block("math_trig", { OP: "COS" }, { NUM: a });
const sin = (a: InputValue) => block("math_trig", { OP: "SIN" }, { NUM: a });
const sqrt = (a: InputValue) => block("math_single", { OP: "ROOT" }, { NUM: a });
const setVar = (name: string, value: InputValue) => block("variables_set", { VAR: name }, { VALUE: value });
const colorKnob = (name: string, color: string) => block("knob_color", { NAME: name, COLOR: color });
const paper = () => block("canvas_background", {}, { COLOR: colorKnob("paper", "#f4f2ee") });
const eachRow = (body: BlockState[]) => block("data_each_row_numbered", { ROW: "row", I: "n" }, { DO: body });

const PALETTE = { NAME: "palette", C1: "#264653", C2: "#2a9d8f", C3: "#e9c46a", C4: "#f4a261", C5: "#e76f51" };
const palette = () => block("knob_palette", PALETTE);

function pick(data: LoadedData): Picked {
  const { schema, records } = data;
  const names = new Set(schema.fields.map((f) => f.name));
  const tree = schema.shape === "tree" || TREE_FIELDS.every((n) => names.has(n));
  const usable = (f: FieldInfo) => !(tree && TREE_FIELDS.includes(f.name));
  const measures: Measure[] = schema.fields
    .filter((f) => f.kind === "number" && usable(f) && f.min != null && f.max != null && f.max > f.min)
    .map((f) => ({ name: f.name, expr: () => field(f.name), min: f.min!, max: f.max!, gaps: f.missing > 0 }));
  for (const f of schema.fields.filter((f) => f.kind === "array")) {
    const lengths = records.map((r) => (Array.isArray(r[f.name]) ? (r[f.name] as unknown[]).length : 0));
    const min = Math.min(...lengths);
    const max = Math.max(...lengths);
    if (max > min) measures.push({ name: f.name, expr: () => block("data_list_length", { FIELD: f.name }, { ROW: row() }), min, max, gaps: false });
  }
  const category =
    schema.fields.find((f) => (f.kind === "category" || f.kind === "boolean") && usable(f) && f.distinct >= 2 && f.distinct <= 12) ?? null;
  const dateField = schema.fields.find((f) => f.kind === "date" && f.min != null && f.max != null && f.max > f.min);
  let date: Picked["date"] = null;
  if (dateField) {
    const numeric = typeof dateField.sample[0] === "number";
    date = numeric
      ? { name: dateField.name, expr: () => field(dateField.name), min: dateField.min!, max: dateField.max! }
      : {
          name: dateField.name,
          expr: () => block("data_days", { FIELD: dateField.name }, { ROW: row() }),
          min: round(dateField.min! / DAY),
          max: round(dateField.max! / DAY),
        };
  }
  const depth = schema.fields.find((f) => f.name === "depth");
  return {
    rows: schema.rows,
    tree,
    maxChildren: Math.max(1, schema.fields.find((f) => f.name === "childCount")?.max ?? 1),
    maxDepth: tree ? Math.max(1, schema.depth ? schema.depth - 1 : (depth?.max ?? 1)) : 0,
    measures,
    category,
    date,
    lat: schema.fields.find((f) => f.kind === "lat") ?? null,
    lon: schema.fields.find((f) => f.kind === "lon") ?? null,
  };
}

function categoryColor(p: Picked) {
  if (!p.category) return block("color_random_from_palette", {}, { PALETTE: palette() });
  return block("color_from_palette", {}, {
    INDEX: block("data_category", { FIELD: p.category.name }, { ROW: row() }),
    PALETTE: palette(),
  });
}

function measureColor(m: Measure) {
  return block("color_lerp", {}, {
    A: colorKnob("low", "#2b4c7e"),
    B: colorKnob("high", "#e07a5f"),
    T: mapRange(m.expr(), round(m.min), round(m.max), 0, 1),
  });
}

/** A size that grows with the measure's area, so big values don't swamp the picture. */
function areaSize(m: Measure, smallest: InputValue, largest: InputValue) {
  const size =
    m.min >= 0
      ? mapRange(sqrt(m.expr()), round(Math.sqrt(m.min)), round(Math.sqrt(m.max)), smallest, largest)
      : mapRange(m.expr(), round(m.min), round(m.max), smallest, largest);
  return m.gaps ? block("math_constrain", {}, { VALUE: size, LOW: 0, HIGH: 10000 }) : size;
}

function spiral(p: Picked): Omit<Suggestion, "code"> {
  const m = p.measures[0];
  const turns = clamp(Math.round(Math.sqrt(p.rows) / 2), 2, 8);
  const spacing = (1600 * turns) / Math.max(1, p.rows);
  const dot = clamp(Math.round(spacing * 1.3), 12, 110);
  const size = m ? mapRange(m.expr(), round(m.min), round(m.max), 4, knob("dotSize", dot, 4, 200)) : knob("dotSize", dot, 4, 200);
  const workspace = buildWorkspaceJson({
    draw: [
      paper(),
      block("color_no_stroke"),
      eachRow([
        setVar("angle", math("MULTIPLY", mapRange(v("n"), 0, block("data_count"), 0, 360), knob("turns", turns, 1, 24))),
        setVar("radius", mapRange(v("n"), 0, block("data_count"), knob("inner", 40, 0, 300), knob("outer", 470, 100, 540))),
        block("color_fill", {}, { COLOR: block("color_alpha", {}, { COLOR: categoryColor(p), ALPHA: knob("opacity", 85, 10, 100) }) }),
        block("shape_circle", {}, {
          X: math("ADD", canvas("cx"), math("MULTIPLY", cos(v("angle")), v("radius"))),
          Y: math("ADD", canvas("cy"), math("MULTIPLY", sin(v("angle")), v("radius"))),
          SIZE: size,
        }),
      ]),
    ],
  });
  return {
    id: "spiral",
    title: "Your data as a spiral",
    description: m
      ? `Every row is a dot, winding outward in order. Bigger dots mean more ${m.name}.`
      : "Every row is a dot, winding outward from the center in order.",
    workspace,
  };
}

function gridSetup(): BlockState[] {
  return [
    setVar("cols", block("math_round", { OP: "ROUNDUP" }, { NUM: sqrt(block("data_count")) })),
    setVar("cell", math("DIVIDE", canvas("width"), v("cols"))),
    setVar(
      "top",
      math("DIVIDE", math("MINUS", canvas("height"), math("MULTIPLY", block("math_round", { OP: "ROUNDUP" }, { NUM: math("DIVIDE", block("data_count"), v("cols")) }), v("cell"))), 2),
    ),
  ];
}

const gridX = () => math("MULTIPLY", math("ADD", block("math_modulo", {}, { DIVIDEND: v("n"), DIVISOR: v("cols") }), 0.5), v("cell"));
const gridY = () =>
  math("ADD", v("top"), math("MULTIPLY", math("ADD", block("math_round", { OP: "ROUNDDOWN" }, { NUM: math("DIVIDE", v("n"), v("cols")) }), 0.5), v("cell")));

function bubbles(p: Picked): Omit<Suggestion, "code"> {
  const m = p.measures[0];
  const workspace = buildWorkspaceJson({
    draw: [
      paper(),
      block("color_no_stroke"),
      ...gridSetup(),
      eachRow([
        block("color_fill", {}, { COLOR: categoryColor(p) }),
        block("shape_circle", {}, {
          X: gridX(),
          Y: gridY(),
          SIZE: math("MULTIPLY", v("cell"), areaSize(m, 0.12, knob("bubbleSize", 1, 0.2, 2))),
        }),
      ]),
    ],
  });
  return {
    id: "bubbles",
    title: `Bubbles by ${m.name}`,
    description: p.category
      ? `One bubble per row, sized by ${m.name} and colored by ${p.category.name}.`
      : `One bubble per row, in reading order, sized by ${m.name}.`,
    workspace,
  };
}

function mosaic(p: Picked): Omit<Suggestion, "code"> {
  const workspace = buildWorkspaceJson({
    draw: [
      paper(),
      block("color_no_stroke"),
      ...gridSetup(),
      eachRow([
        block("color_fill", {}, { COLOR: categoryColor(p) }),
        block("shape_square", {}, { X: gridX(), Y: gridY(), SIZE: math("MULTIPLY", v("cell"), knob("tile", 0.86, 0.2, 1)) }),
      ]),
    ],
  });
  return {
    id: "mosaic",
    title: p.category ? `A mosaic of ${p.category.name}` : "A mosaic of your rows",
    description: p.category ? `One tile per row, colored by ${p.category.name}.` : "One tile per row, in reading order.",
    workspace,
  };
}

function timeline(p: Picked): Omit<Suggestion, "code"> {
  const date = p.date!;
  const [a, b] = p.measures;
  const pair = b && b.min < a.max && a.min < b.max;
  const lo = pair ? Math.min(a.min, b.min) : a.min;
  const hi = pair ? Math.max(a.max, b.max) : a.max;
  const y = (value: InputValue) => mapRange(value, round(lo), round(hi), math("MINUS", canvas("height"), knob("margin", 120, 0, 400)), knob("margin", 120, 0, 400));
  const weight = clamp(Math.round((1000 / Math.max(1, p.rows)) * 0.7), 1, 24);
  const workspace = buildWorkspaceJson({
    width: 1500,
    height: 1000,
    draw: [
      paper(),
      block("color_stroke_weight", {}, { W: knob("lineWeight", weight, 1, 40) }),
      eachRow([
        setVar("x", mapRange(date.expr(), date.min, date.max, knob("margin", 120, 0, 400), math("MINUS", canvas("width"), knob("margin", 120, 0, 400)))),
        block("color_stroke", {}, { COLOR: measureColor(a) }),
        block("shape_line", {}, {
          X1: v("x"),
          Y1: pair ? y(b.expr()) : math("MINUS", canvas("height"), knob("margin", 120, 0, 400)),
          X2: v("x"),
          Y2: y(a.expr()),
        }),
      ]),
    ],
  });
  return {
    id: "timeline",
    title: `A timeline of ${a.name}`,
    description: pair
      ? `Each row is a line along ${date.name}, from ${b.name} up to ${a.name}.`
      : `Each row is a line along ${date.name}, as tall as its ${a.name}.`,
    workspace,
  };
}

function stripes(p: Picked): Omit<Suggestion, "code"> {
  const m = p.measures[0];
  const workspace = buildWorkspaceJson({
    width: 1500,
    height: 900,
    draw: [
      paper(),
      block("color_no_stroke"),
      setVar("stripe", math("DIVIDE", canvas("width"), block("data_count"))),
      eachRow([
        block("color_fill", {}, { COLOR: measureColor(m) }),
        block("shape_rect", {}, {
          X: math("MULTIPLY", math("ADD", v("n"), 0.5), v("stripe")),
          Y: canvas("cy"),
          W: math("ADD", v("stripe"), 1),
          H: math("MULTIPLY", canvas("height"), knob("stripeHeight", 1, 0.1, 1)),
        }),
      ]),
    ],
  });
  return {
    id: "stripes",
    title: `Stripes of ${m.name}`,
    description: `One stripe per row, shading from the lowest ${m.name} to the highest.`,
    workspace,
  };
}

function worldMap(p: Picked): Omit<Suggestion, "code"> {
  const lat = p.lat!;
  const lon = p.lon!;
  const lonSpan = Math.max(1, lon.max! - lon.min!);
  const latSpan = Math.max(1, lat.max! - lat.min!);
  const pad = Math.max(lonSpan, latSpan) * 0.08;
  const west = Math.max(-180, lon.min! - pad);
  const east = Math.min(180, lon.max! + pad);
  const south = Math.max(-90, lat.min! - pad);
  const north = Math.min(90, lat.max! + pad);
  const width = 1500;
  const height = clamp(Math.round((width * (north - south)) / (east - west)), 600, 1500);
  const step = east - west > 90 ? 30 : 10;
  const firstLon = Math.ceil(west / step) * step;
  const firstLat = Math.ceil(south / step) * step;
  const lonLines = Math.floor((east - firstLon) / step) + 1;
  const latLines = Math.floor((north - firstLat) / step) + 1;
  const xOf = (value: InputValue) => mapRange(value, round(west), round(east), 0, canvas("width"));
  const yOf = (value: InputValue) => mapRange(value, round(north), round(south), 0, canvas("height"));
  const m = p.measures[0];
  const dot = clamp(Math.round(500 / Math.sqrt(Math.max(1, p.rows))), 10, 90);
  const workspace = buildWorkspaceJson({
    width,
    height,
    draw: [
      paper(),
      block("color_stroke", {}, { COLOR: block("color_alpha", {}, { COLOR: colorKnob("ink", "#1a1917"), ALPHA: 14 }) }),
      block("color_stroke_weight", {}, { W: 1 }),
      block("repeat_times", { VAR: "k" }, {
        TIMES: lonLines,
        DO: [
          setVar("x", xOf(math("ADD", firstLon, math("MULTIPLY", v("k"), step)))),
          block("shape_line", {}, { X1: v("x"), Y1: 0, X2: v("x"), Y2: canvas("height") }),
        ],
      }),
      block("repeat_times", { VAR: "k" }, {
        TIMES: latLines,
        DO: [
          setVar("y", yOf(math("ADD", firstLat, math("MULTIPLY", v("k"), step)))),
          block("shape_line", {}, { X1: 0, Y1: v("y"), X2: canvas("width"), Y2: v("y") }),
        ],
      }),
      block("color_stroke", {}, { COLOR: colorKnob("paper", "#f4f2ee") }),
      block("color_stroke_weight", {}, { W: 2 }),
      eachRow([
        block("color_fill", {}, { COLOR: block("color_alpha", {}, { COLOR: categoryColor(p), ALPHA: knob("opacity", 80, 10, 100) }) }),
        block("shape_circle", {}, {
          X: xOf(block("data_field", { FIELD: lon.name }, { ROW: row() })),
          Y: yOf(block("data_field", { FIELD: lat.name }, { ROW: row() })),
          SIZE: m ? areaSize(m, 6, knob("dotSize", dot * 2, 10, 300)) : knob("dotSize", dot, 4, 200),
        }),
      ]),
    ],
  });
  const name = p.measures[0]?.name;
  return {
    id: "map",
    title: "Your data on a map",
    description: name
      ? `Each row sits at its latitude and longitude, sized by ${name}.`
      : "Each row sits at its latitude and longitude on a simple flat map.",
    workspace,
  };
}

function radialTree(p: Picked): Omit<Suggestion, "code"> {
  const ring = clamp(Math.round(470 / p.maxDepth), 30, 300);
  const m = p.measures[0];
  const depth = () => field("depth");
  const nodeSize = math(
    "ADD",
    mapRange(field("childCount"), 0, p.maxChildren, 10, knob("dotSize", 48, 6, 160)),
    m ? block("math_constrain", {}, { VALUE: mapRange(m.expr(), round(m.min), round(m.max), 0, knob("dotSize", 48, 6, 160)), LOW: 0, HIGH: 400 }) : 0,
  );
  const at = (radius: InputValue, axis: "x" | "y") =>
    math("ADD", canvas(axis === "x" ? "cx" : "cy"), math("MULTIPLY", axis === "x" ? cos(v("angle")) : sin(v("angle")), radius));
  const inner = () => block("math_constrain", {}, { VALUE: math("MINUS", v("radius"), knob("ring", ring, 20, 400)), LOW: 0, HIGH: 2000 });
  const workspace = buildWorkspaceJson({
    draw: [
      paper(),
      block("color_no_fill"),
      block("color_stroke", {}, { COLOR: block("color_alpha", {}, { COLOR: colorKnob("ink", "#1a1917"), ALPHA: 18 }) }),
      block("repeat_times", { VAR: "k" }, {
        TIMES: p.maxDepth,
        DO: [block("shape_circle", {}, { X: canvas("cx"), Y: canvas("cy"), SIZE: math("MULTIPLY", math("MULTIPLY", math("ADD", v("k"), 1), knob("ring", ring, 20, 400)), 2) })],
      }),
      eachRow([
        setVar("angle", mapRange(v("n"), 0, block("data_count"), 0, 360)),
        setVar("radius", math("MULTIPLY", depth(), knob("ring", ring, 20, 400))),
        block("color_stroke", {}, { COLOR: block("color_alpha", {}, { COLOR: colorKnob("ink", "#1a1917"), ALPHA: 50 }) }),
        block("color_stroke_weight", {}, { W: 2 }),
        block("shape_line", {}, { X1: at(inner(), "x"), Y1: at(inner(), "y"), X2: at(v("radius"), "x"), Y2: at(v("radius"), "y") }),
        block("color_no_stroke"),
        block("color_fill", {}, { COLOR: block("color_from_palette", {}, { INDEX: depth(), PALETTE: palette() }) }),
        block("shape_circle", {}, { X: at(v("radius"), "x"), Y: at(v("radius"), "y"), SIZE: nodeSize }),
      ]),
    ],
  });
  return {
    id: "rings",
    title: "Your tree in rings",
    description: "The root sits in the middle and each level of the tree is one ring further out.",
    workspace,
  };
}

function branchingTree(p: Picked): Omit<Suggestion, "code"> {
  const levels = clamp(p.maxDepth * 3, 5, 10);
  const workspace = buildWorkspaceJson({
    width: 1080,
    height: 1350,
    draw: [
      paper(),
      block("repeat_tree", { LEN: "length", LEVEL: "level" }, {
        TRUNK: knob("trunk", 270, 100, 450),
        LEVELS: knob("levels", levels, 2, 13),
        SPREAD: knob("spread", 24, 5, 60),
        SHRINK: knob("shrink", 0.7, 0.5, 0.85),
        DO: [
          block("color_stroke", {}, { COLOR: block("color_from_palette", {}, { INDEX: v("level"), PALETTE: palette() }) }),
          block("color_stroke_weight", {}, { W: math("MULTIPLY", v("level"), 1.4) }),
        ],
      }),
    ],
  });
  return {
    id: "branches",
    title: "A branching tree",
    description: `Your data is a tree ${p.maxDepth + 1} levels deep. This one branches the same way, with a color per level.`,
    workspace,
  };
}

/** Rule-based sketch ideas for a dataset: each one is a ready block program. */
export function suggestSketches(data: LoadedData): Suggestion[] {
  const p = pick(data);
  if (!p.rows) return [];
  const out: Array<Omit<Suggestion, "code">> = [];
  if (p.lat && p.lon) out.push(worldMap(p));
  if (p.tree) out.push(radialTree(p));
  out.push(spiral(p));
  if (p.measures.length) {
    if (p.date) out.push(timeline(p));
    if (p.rows <= 600) out.push(bubbles(p));
    if (p.rows >= 12 && !p.measures[0].gaps) out.push(stripes(p));
  } else out.push(mosaic(p));
  if (p.tree) out.push(branchingTree(p));
  return out.slice(0, 6).map((s) => ({ ...s, code: compileWorkspaceJson(s.workspace) }));
}
