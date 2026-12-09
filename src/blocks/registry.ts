import * as Blockly from "blockly/core";
import "blockly/blocks";
import * as En from "blockly/msg/en";
import { TendrilGenerator, stripMarkers, type CompileResult } from "./generator";
import { LEARN } from "./learn";
import { registerFields } from "./fields";
import { registerAppearance, type CategoryKey } from "./theme";
import type { BlockModule, ToolboxBlock } from "./defs/shared";
import { canvasModule } from "./defs/canvas";
import { shapesModule } from "./defs/shapes";
import { colorModule } from "./defs/color";
import { repeatModule } from "./defs/repeat";
import { randomModule } from "./defs/random";
import { transformModule } from "./defs/transform";
import { timeModule } from "./defs/time";
import { knobsModule } from "./defs/knobs";
import { mathModule } from "./defs/math";
import { dataModule } from "./defs/data";
import { codeModule } from "./defs/code";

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

Blockly.setLocale(En as unknown as Record<string, string>);

let ready = false;
let generator: TendrilGenerator;

/** Registers fields, the renderer, every block and its generator. Safe to call more than once. */
export function ensureBlocks() {
  if (ready) return;
  ready = true;
  registerFields();
  registerAppearance();
  const defs = MODULES.flatMap((m) =>
    m.blocks.map((d) => {
      const learn = LEARN[d.type];
      return learn ? { tooltip: learn.hint, helpUrl: learn.links[0]?.url ?? "", ...d } : d;
    }),
  );
  Blockly.common.defineBlocksWithJsonArray(defs);
  for (const type of Object.keys(LEARN)) {
    const def = Blockly.Blocks[type];
    if (!def || defs.some((d) => d.type === type) || def.__tendrilPatched) continue;
    const init = def.init;
    def.init = function (this: Blockly.Block) {
      init.call(this);
      this.setTooltip(LEARN[type].hint);
      this.setHelpUrl(LEARN[type].links[0]?.url ?? "");
    };
    def.__tendrilPatched = true;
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
  return null;
}

export function toolboxJson(): Blockly.utils.toolbox.ToolboxDefinition {
  const cat = (m: BlockModule) => ({
    kind: "category",
    name: m.name,
    toolboxitemid: m.key,
    cssconfig: { icon: `tb-dot tb-dot-${m.key}` },
    contents: m.toolbox,
  });
  const trailing = new Set(["data", "code"]);
  const contents: Array<Record<string, unknown>> = MODULES.filter((m) => !trailing.has(m.key)).map(cat);
  contents.push({ kind: "category", name: "Variables", toolboxitemid: "variables", custom: "VARIABLE", cssconfig: { icon: "tb-dot tb-dot-math" } });
  for (const m of MODULES) if (trailing.has(m.key)) contents.push(cat(m));
  return { kind: "categoryToolbox", contents } as unknown as Blockly.utils.toolbox.ToolboxDefinition;
}

const DEFAULT_SIZE = 1080;
const VARIABLE_BLOCKS = new Set(["variables_get", "variables_set", "math_change"]);

/** Compiles a workspace into a readable p5 sketch that uses the Tendril runtime. */
export function compileWorkspace(ws: Blockly.Workspace): CompileResult {
  ensureBlocks();
  const g = generator;
  g.init(ws);
  const tops = ws.getTopBlocks(true).filter((b) => b.isEnabled());
  if (tops.some((b) => CODE_HATS.has(b.type))) return compileProgram(ws, tops);
  const setupHat = tops.find((b) => b.type === "canvas_setup");
  const drawHat = tops.find((b) => b.type === "canvas_draw");

  const drawBody = drawHat ? g.body(drawHat) : "";
  const setupBody = setupHat ? g.body(setupHat) : "";
  const w = setupHat ? Number(setupHat.getFieldValue("W")) || DEFAULT_SIZE : DEFAULT_SIZE;
  const h = setupHat ? Number(setupHat.getFieldValue("H")) || DEFAULT_SIZE : DEFAULT_SIZE;
  const animated = setupHat ? setupHat.getFieldValue("MODE") === "animated" : g.usesTime;
  const definitions = g.takeDefinitions();

  const globals = globalVars(ws);
  const knobs = [...g.knobs.values()];
  const usesRandom = g.usesRandom;
  g.finish("");

  const raw: string[] = [];
  const mark = (ids: string[], lines: string[]) => {
    for (const id of ids) raw.push(`//@@<${id}`);
    raw.push(...lines);
    for (const id of ids) raw.push(`//@@>${id}`);
  };
  if (knobs.length) {
    raw.push("const P = params({");
    for (const k of knobs) mark(k.blockIds, [`  ${k.name}: ${k.spec},`]);
    raw.push("});", "");
  }
  if (globals.length) raw.push(`let ${globals.join(", ")};`, "");

  const setupLines = ["function setup() {", `  createCanvas(...canvasSize(${w}, ${h}));`, "  angleMode(DEGREES);", "  rectMode(CENTER);"];
  if (!animated) setupLines.push("  noLoop();");
  else if (!setupBody.includes("loopLength(")) setupLines.push("  loopLength(6);");
  setupLines.push(...trimBody(setupBody), "}");
  mark(setupHat ? [setupHat.id] : [], setupLines);
  raw.push("");

  const drawLines = ["function draw() {"];
  if (animated && usesRandom) drawLines.push("  randomSeed(seed());");
  drawLines.push(...trimBody(drawBody), "}");
  mark(drawHat ? [drawHat.id] : [], drawLines);

  for (const d of definitions) raw.push("", ...d.split("\n"));

  const { code, lines } = stripMarkers(raw.join("\n"));
  return { code: code.replace(/\n{3,}/g, "\n\n").trimEnd() + "\n", lines, knobs: knobs.map((k) => k.name), animated };
}

/** Variables the blocks set, which the sketch declares once at the top. Loop counters declare themselves. */
function globalVars(ws: Blockly.Workspace) {
  const g = generator;
  const loopOwned = new Set(g.loopVars);
  for (const b of ws.getAllBlocks(false)) {
    if (VARIABLE_BLOCKS.has(b.type)) continue;
    for (const input of b.inputList) for (const f of input.fieldRow) if (f instanceof Blockly.FieldVariable) loopOwned.add(f.getValue()!);
  }
  return Blockly.Variables.allUsedVarModels(ws)
    .filter((v) => !loopOwned.has(v.getId()) || g.assignedVars.has(v.getId()))
    .map((v) => g.getVariableName(v.getId()));
}

const CODE_HATS = new Set(["code_function", "code_global", "code_params"]);

/**
 * Compiles a workspace read from hand-written code: its hats are functions and top-level code, laid out in
 * order, with nothing added. Knob blocks join the "knobs" hat's params({ … }), or get one at the top.
 */
function compileProgram(ws: Blockly.Workspace, tops: Blockly.Block[]): CompileResult {
  const g = generator;
  const pieces = tops
    .filter((b) => CODE_HATS.has(b.type))
    .map((b) => {
      const comment = b.getCommentText();
      const lead = comment ? comment.split("\n").map((l) => `// ${l}`) : [];
      const body = g.body(b);
      if (b.type === "code_function") return { b, lead, lines: [`${String(b.getFieldValue("HEADER")).trim()} {`, ...trimBody(body), "}"] };
      if (b.type === "code_params") return { b, lead, lines: trimBody(body) };
      return { b, lead, lines: trimBody(body.replace(/^ {2}/gm, "")) };
    });
  const globals = globalVars(ws);
  const knobs = [...g.knobs.values()];
  const definitions = g.takeDefinitions();
  g.finish("");

  const raw: string[] = [];
  const mark = (ids: string[], lines: string[]) => {
    for (const id of ids) raw.push(`//@@<${id}`);
    raw.push(...lines);
    for (const id of ids) raw.push(`//@@>${id}`);
  };
  const knobEntries = () => {
    for (const k of knobs) mark(k.blockIds, [`  ${k.name}: ${k.spec},`]);
  };
  if (knobs.length && !pieces.some((p) => p.b.type === "code_params")) {
    raw.push("const P = params({");
    knobEntries();
    raw.push("});", "");
  }
  if (globals.length) raw.push(`let ${globals.join(", ")};`, "");
  for (const p of pieces) {
    raw.push(...p.lead);
    if (p.b.type === "code_params") {
      raw.push(`//@@<${p.b.id}`, "const P = params({", ...p.lines);
      knobEntries();
      raw.push("});", `//@@>${p.b.id}`, "");
    } else {
      mark([p.b.id], p.lines);
      raw.push("");
    }
  }
  for (const d of definitions) raw.push("", ...d.split("\n"));

  const { code, lines } = stripMarkers(raw.join("\n"));
  return { code: code.replace(/\n{3,}/g, "\n\n").trimEnd() + "\n", lines, knobs: knobs.map((k) => k.name), animated: !/\bnoLoop\(/.test(code) };
}

function trimBody(body: string) {
  if (!body) return [];
  return body.replace(/\n$/, "").split("\n");
}

/** Generates one block on its own (no next blocks). Null when its generator throws. */
export function generateBlock(ws: Blockly.Workspace, block: Blockly.Block): { code: string; value: boolean; definitions: number } | null {
  ensureBlocks();
  const g = generator;
  try {
    g.init(ws);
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
export function compileWorkspaceJson(json: object | string): string {
  return compileWorkspaceJsonDetailed(json).code;
}

export function compileWorkspaceJsonDetailed(json: object | string): CompileResult {
  ensureBlocks();
  const ws = new Blockly.Workspace();
  try {
    Blockly.Events.disable();
    Blockly.serialization.workspaces.load(typeof json === "string" ? JSON.parse(json) : json, ws);
    return compileWorkspace(ws);
  } finally {
    Blockly.Events.enable();
    ws.dispose();
  }
}
