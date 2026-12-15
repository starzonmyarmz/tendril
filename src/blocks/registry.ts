import { TendrilGenerator, stripMarkers, type CompileResult } from "./generator";
import { withoutBackticks } from "../ui/CodeText";
import { LEARN } from "./learn";
import type { CategoryKey } from "./theme";
import { defineBuiltins } from "./engine/builtins";
import { defineBlocks, getSpec } from "./engine/spec";
import { Workspace, type Block, type WorkspaceState } from "./engine/model";
import type { BlockModule, ToolboxBlock } from "./defs/shared";
import { canvasModule } from "./defs/canvas";
import { shapesModule } from "./defs/shapes";
import { colorModule } from "./defs/color";
import { repeatModule } from "./defs/repeat";
import { randomModule } from "./defs/random";
import { transformModule } from "./defs/transform";
import { timeModule } from "./defs/time";
import { KNOB_LIST, knobsModule, upgradeKnobs } from "./defs/knobs";
import { mathModule } from "./defs/math";
import { dataModule, upgradeRowLoops } from "./defs/data";
import { codeModule } from "./defs/code";
import { setsDegrees } from "./angles";
import { DATA_CALL, isAsyncSetup, loadedInto, loadLine, ROWS, usesUndeclared } from "./rows";

/** Toolbox order. Add a module here to add a category. */
export const MODULES: BlockModule[] = [
  canvasModule,
  shapesModule,
  colorModule,
  repeatModule,
  randomModule,
  transformModule,
  timeModule,
  knobsModule,
  mathModule,
  dataModule,
  codeModule,
];

let ready = false;
let generator: TendrilGenerator;

/** Registers every block and its generator. Safe to call more than once. */
export function ensureBlocks() {
  if (ready) return;
  ready = true;
  defineBuiltins();
  defineBlocks(MODULES.flatMap((m) => m.blocks));
  Workspace.upgrade = upgradeState;
  for (const [type, learn] of Object.entries(LEARN)) {
    const spec = getSpec(type);
    if (!spec) continue;
    spec.tooltip ??= withoutBackticks(learn.hint);
  }
  generator = new TendrilGenerator();
  for (const m of MODULES) Object.assign(generator.forBlock, m.generators);
}

/** Every block type the toolbox offers, with its category. */
export function blockCatalog(): Array<{ type: string; category: CategoryKey; categoryName: string; label: string; entry: ToolboxBlock }> {
  const seen = new Set<string>();
  const out = [];
  for (const m of MODULES) {
    for (const item of m.toolbox) {
      if (item.kind !== "block" || seen.has(item.type)) continue;
      seen.add(item.type);
      out.push({ type: item.type, category: m.key, categoryName: m.name, label: LEARN[item.type]?.label ?? item.type, entry: item });
    }
  }
  return out;
}

export function categoryOf(type: string): CategoryKey | null {
  for (const m of MODULES) if (m.toolbox.some((t) => t.kind === "block" && t.type === type)) return m.key;
  if (type.startsWith("variables_") || type === "math_change") return "math";
  if (type.startsWith("knob_")) return "knobs";
  return null;
}

export interface ToolboxCategory {
  key: string;
  name: string;
  /** Category color key for the dot. */
  dot: CategoryKey;
  items: BlockModule["toolbox"];
  /** The variables category lists blocks for the sketch's variables instead. */
  variables?: boolean;
  /** The knobs category also lists a block for each of the sketch's knobs. */
  knobs?: boolean;
}

/** Toolbox categories in display order. */
export function toolboxCategories(): ToolboxCategory[] {
  const trailing = new Set(["data", "code"]);
  const cat = (m: BlockModule): ToolboxCategory => ({ key: m.key, name: m.name, dot: m.key, items: m.toolbox, ...(m.key === "knobs" ? { knobs: true } : {}) });
  const out = MODULES.filter((m) => !trailing.has(m.key)).map(cat);
  out.push({ key: "variables", name: "Variables", dot: "math", items: [], variables: true });
  for (const m of MODULES) if (trailing.has(m.key)) out.push(cat(m));
  return out;
}

/**
 * Brings older sketches' blocks up to date. Knobs are declared in the order the code reads them, which is how
 * older sketches listed them.
 */
export function upgradeState(saved: WorkspaceState): WorkspaceState {
  ensureBlocks();
  const json = upgradeRowLoops(saved);
  const upgraded = upgradeKnobs(json);
  if (upgraded === json) return json;
  const ws = new Workspace();
  ws.load(upgraded);
  compileWorkspace(ws);
  return upgradeKnobs(json, generator.knobReads);
}

const DEFAULT_SIZE = 1080;
const VARIABLE_BLOCKS = new Set(["variables_get", "variables_set", "math_change"]);

/**
 * Compiles a workspace into a readable p5 sketch that uses the Tendril runtime. With `rowsFrom`, blocks
 * read the data from that variable or `data()`, and no code is added to load it. `degrees` says whether
 * p5 works in degrees, for blocks that are only part of a hand-written sketch.
 */
export function compileWorkspace(ws: Workspace, rowsFrom?: string, degrees?: boolean): CompileResult {
  ensureBlocks();
  const g = generator;
  const tops = ws.getTopBlocks(true).filter((b) => b.isEnabled());
  const handWritten = tops.some((b) => CODE_HATS.has(b.type));
  g.start(ws, !handWritten || (degrees ?? setsDegrees(codeText(tops))));
  if (rowsFrom) g.readRowsFrom(rowsFrom);
  if (handWritten) return compileProgram(ws, tops);
  const setupHat = tops.find((b) => b.type === "canvas_setup");
  const drawHat = tops.find((b) => b.type === "canvas_draw");
  const knobsHat = tops.find((b) => b.type === KNOB_LIST);

  const knobsBody = knobsHat ? g.body(knobsHat) : "";
  const drawBody = drawHat ? g.body(drawHat) : "";
  const drawBlends = g.usesBlend;
  const setupBody = setupHat ? g.body(setupHat) : "";
  const w = setupHat ? Number(setupHat.getFieldValue("W")) || DEFAULT_SIZE : DEFAULT_SIZE;
  const h = setupHat ? Number(setupHat.getFieldValue("H")) || DEFAULT_SIZE : DEFAULT_SIZE;
  const animated = setupHat ? setupHat.getFieldValue("MODE") === "animated" : g.usesTime;
  const definitions = g.takeDefinitions();

  const globals = globalVars(ws);
  const knobs = [...g.knobs];
  const readsKnobs = g.knobReads.length > 0;
  const ownLines = ["knobs({", knobsBody, "});", globals.length ? `let ${globals.join(", ")};` : "", "function setup() {", setupBody, "}", "function draw() {", drawBody, "}"].join("\n");
  const load = rowsFrom ? null : (g.rowsToLoad() ?? (usesUndeclared(ownLines, ROWS) ? ROWS : null));
  if (load) globals.unshift(load);
  const usesRandom = g.usesRandom;
  g.finish("");

  const raw: string[] = [];
  const mark = (hat: Block | undefined, lines: string[]) => {
    if (hat) raw.push(...commentLines(hat), `//@@<${hat.id}`, ...lines, `//@@>${hat.id}`);
    else raw.push(...lines);
  };
  if (knobsHat && knobsBody) {
    mark(knobsHat, ["const P = knobs({", ...trimBody(knobsBody), "});"]);
    raw.push("");
  } else if (readsKnobs) raw.push("const P = knobs({", "});", "");
  if (globals.length) raw.push(`let ${globals.join(", ")};`, "");

  const setupLines = [...(load ? ["async function setup() {", `  ${loadLine(load)}`] : ["function setup() {"]), `  createCanvas(...canvasSize(${w}, ${h}));`, "  angleMode(DEGREES);", "  rectMode(CENTER);"];
  if (!animated) setupLines.push("  noLoop();");
  else if (!setupBody.includes("loopLength(")) setupLines.push("  loopLength(6);");
  setupLines.push(...trimBody(setupBody), "}");
  mark(setupHat, setupLines);
  raw.push("");

  const drawLines = ["function draw() {"];
  if (animated && usesRandom) drawLines.push("  randomSeed(seed());");
  // p5 keeps the blend mode for the next frame, where it would mix the background with this one.
  if (drawBlends) drawLines.push("  blendMode(BLEND);");
  drawLines.push(...trimBody(drawBody), "}");
  mark(drawHat, drawLines);

  for (const d of definitions) raw.push("", ...d.split("\n"));

  const { code, lines } = stripMarkers(raw.join("\n"));
  return { code: code.replace(/\n{3,}/g, "\n\n").trimEnd() + "\n", lines, knobs, animated };
}

/** Variables the blocks set, which the sketch declares once at the top. Loop counters declare themselves. */
function globalVars(ws: Workspace) {
  const g = generator;
  const loopOwned = new Set(g.loopVars);
  for (const b of ws.getAllBlocks(false)) {
    if (VARIABLE_BLOCKS.has(b.type)) continue;
    for (const f of b.fieldSpecs()) if (f.kind === "variable") loopOwned.add(String(b.getFieldValue(f.name)));
  }
  return ws
    .usedVariables()
    .filter((v) => !loopOwned.has(v) || g.assignedVars.has(v))
    .map((v) => g.getVariableName(v));
}

const CODE_HATS = new Set(["code_function", "code_global"]);

/**
 * Compiles a workspace read from hand-written code: its hats are functions, top-level code and the knobs
 * block, laid out in order, with nothing added. Data blocks read the variable its setup() loads data.json
 * into, or `data()` when it loads none. Angles are in degrees or radians, whichever its code has p5 use.
 */
function compileProgram(ws: Workspace, tops: Block[]): CompileResult {
  const g = generator;
  if (!g.rowsFrom) g.readRowsFrom(loadedRows(tops) ?? DATA_CALL);
  const pieces = tops
    .filter((b) => CODE_HATS.has(b.type) || b.type === KNOB_LIST)
    .map((b) => {
      const lead = commentLines(b);
      const body = g.body(b);
      if (b.type === "code_function") return { b, lead, lines: [`${String(b.getFieldValue("HEADER")).trim()} {`, ...trimBody(body), "}"] };
      if (b.type === KNOB_LIST) return { b, lead, lines: ["const P = knobs({", ...trimBody(body), "});"] };
      return { b, lead, lines: trimBody(body.replace(/^ {2}/gm, "")) };
    });
  const globals = globalVars(ws);
  const knobs = [...g.knobs];
  const declaresP = g.knobReads.length > 0 && !pieces.some((p) => p.b.type === KNOB_LIST);
  const definitions = g.takeDefinitions();
  g.finish("");

  const raw: string[] = [];
  if (declaresP) raw.push("const P = knobs({", "});", "");
  if (globals.length) raw.push(`let ${globals.join(", ")};`, "");
  for (const p of pieces) {
    raw.push(...p.lead, `//@@<${p.b.id}`, ...p.lines, `//@@>${p.b.id}`, "");
  }
  for (const d of definitions) raw.push("", ...d.split("\n"));

  const { code, lines } = stripMarkers(raw.join("\n"));
  return { code: code.replace(/\n{3,}/g, "\n\n").trimEnd() + "\n", lines, knobs, animated: !/\bnoLoop\(/.test(code) };
}

function loadedRows(tops: Block[]) {
  for (const hat of tops) {
    if (hat.type !== "code_function" || !isAsyncSetup(String(hat.getFieldValue("HEADER")))) continue;
    for (let b = hat.getInputTargetBlock("DO"); b; b = b.getNextBlock()) {
      const name = b.type === "code_line" && b.isEnabled() && loadedInto(String(b.getFieldValue("CODE")));
      if (name) return name;
    }
  }
  return null;
}

/** The code that blocks hold as text. */
function codeText(tops: Block[]) {
  return tops
    .flatMap((hat) => hat.getDescendants(false))
    .filter((b) => b.type.startsWith("code_") && b.isEnabled())
    .map((b) => String(b.getFieldValue("CODE") ?? b.getFieldValue("HEADER") ?? ""))
    .join("\n");
}

function commentLines(b: Block) {
  const comment = b.getCommentText();
  return comment ? comment.split("\n").map((l) => `// ${l}`) : [];
}

function trimBody(body: string) {
  if (!body) return [];
  return body.replace(/\n$/, "").split("\n");
}

/** Generates one block on its own (no next blocks). Null when its generator throws. */
export function generateBlock(ws: Workspace, block: Block, rowsFrom?: string, degrees = true): { code: string; value: boolean; definitions: number } | null {
  ensureBlocks();
  const g = generator;
  try {
    g.start(ws, degrees);
    if (rowsFrom) g.readRowsFrom(rowsFrom);
    const out = g.blockToCode(block, true);
    const definitions = g.takeDefinitions().length;
    g.finish("");
    if (Array.isArray(out)) return { code: out[0], value: true, definitions };
    return { code: stripMarkers(out).code, value: false, definitions };
  } catch {
    return null;
  }
}

/** Compiles serialized workspace JSON (the contents of blocks.json) without a visible editor. */
export function compileWorkspaceJson(json: object | string, rowsFrom?: string, degrees?: boolean): string {
  return compileWorkspaceJsonDetailed(json, rowsFrom, degrees).code;
}

export function compileWorkspaceJsonDetailed(json: object | string, rowsFrom?: string, degrees?: boolean): CompileResult {
  ensureBlocks();
  const ws = new Workspace();
  ws.load((typeof json === "string" ? JSON.parse(json) : json) as WorkspaceState);
  return compileWorkspace(ws, rowsFrom, degrees);
}
