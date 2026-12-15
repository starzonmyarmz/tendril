import { ANGLE_FUNCTIONS } from "./angles";
import { builtinGenerators } from "./engine/builtins";
import { CodeGenerator, Order } from "./engine/codegen";
import type { Block, Workspace } from "./engine/model";
import { DATA_CALL, ROWS } from "./rows";

export { Order };

export type GenFn = (block: Block, g: TendrilGenerator) => string | [string, number] | null;

const P5_WORDS =
  "P,setup,draw,width,height,frameCount,mouseX,mouseY,key,fill,stroke,noFill,noStroke,strokeWeight,background,circle,ellipse,rect,square,line,point,arc,triangle,quad,beginShape,endShape,vertex,splineVertex,translate,rotate,scale,push,pop,random,noise,map,lerp,lerpColor,color,red,green,blue,alpha,min,max,abs,floor,ceil,round,sqrt,sin,cos,tan,atan2,dist,constrain,text,image,createCanvas,noLoop,loop,redraw,angleMode,rectMode,blendMode,randomSeed,noiseSeed,knobs,params,seed,rand,randInt,pick,chance,canvasSize,loopLength,time,phase,loopNoise,osc,ease,data,loadJSON,PI,TWO_PI,HALF_PI,CLOSE,PIE,CHORD,BLEND,MULTIPLY,SCREEN,ADD,OVERLAY,SOFT_LIGHT,HARD_LIGHT,DARKEST,LIGHTEST,DIFFERENCE,EXCLUSION,DODGE,BURN,CENTER,DEGREES";

const START = "//@@<";
const END = "//@@>";

/** JS generator that tracks knobs, time and randomness use, and wraps statements with line markers. */
export class TendrilGenerator extends CodeGenerator {
  knobs = new Set<string>();
  /** Knob names in the order the code first reads them. */
  knobReads: string[] = [];
  usesRandom = false;
  usesTime = false;
  usesBlend = false;
  assignedVars = new Set<string>();
  loopVars = new Set<string>();
  /** What the data is read from. Null until a block reads it, unless the code around the blocks settles it. */
  rowsFrom: string | null = null;
  /** Whether the code around the blocks has p5 working in degrees. */
  degrees = true;

  constructor() {
    super("Tendril");
    this.addReservedWords(P5_WORDS);
    Object.assign(this.forBlock, builtinGenerators);
  }

  /** Starts on a workspace whose sketch has p5 work in degrees or in radians. */
  start(workspace: Workspace, degrees: boolean) {
    this.init(workspace, degrees ? [] : ANGLE_FUNCTIONS);
    this.degrees = degrees;
  }

  override init(workspace: Workspace, taken: string[] = []) {
    super.init(workspace, taken);
    this.knobs = new Set();
    this.knobReads = [];
    this.usesRandom = false;
    this.usesTime = false;
    this.usesBlend = false;
    this.assignedVars = new Set();
    this.loopVars = new Set();
    this.rowsFrom = null;
    this.degrees = true;
  }

  override scrub_(block: Block, code: string, thisOnly?: boolean): string {
    if (!block.outputConnection && code) code = `${START}${block.id}\n${code}${code.endsWith("\n") ? "" : "\n"}${END}${block.id}\n`;
    return super.scrub_(block, code, thisOnly);
  }

  /** Code for a value input, or `fallback` when it's empty. */
  value(block: Block, name: string, order: number = Order.NONE, fallback = "0") {
    return this.valueToCode(block, name, order) || fallback;
  }

  /** An angle in degrees, as p5 takes it in this sketch. */
  angle(code: string) {
    return this.degrees ? code : `radians(${code})`;
  }

  body(block: Block, name = "DO") {
    return this.statementToCode(block, name);
  }

  varName(block: Block, field: string) {
    return this.getVariableName(String(block.getFieldValue(field)));
  }

  loopVar(block: Block, field: string) {
    const name = String(block.getFieldValue(field));
    this.loopVars.add(name);
    return this.getVariableName(name);
  }

  /** True when a variable field's variable is read somewhere inside `block`, by a variable block or in code typed into a block. */
  usesVar(block: Block, field: string) {
    const name = String(block.getFieldValue(field));
    const word = new RegExp(`(?<![\\w$])${this.getVariableName(name).replace(/\$/g, "\\$")}(?![\\w$])`);
    return block.getDescendants(false).some((b) => {
      if (b === block) return false;
      if (b.type === "variables_get") return b.getFieldValue("VAR") === name;
      return b.type.startsWith("code_") && word.test(String(b.getFieldValue("CODE") ?? b.getFieldValue("HEADER") ?? ""));
    });
  }

  distinct(name: string) {
    return this.nameDB_!.getDistinctName(name, "VARIABLE");
  }

  /** Code for the list of rows: a variable the sketch loads them into, or `data()`. */
  rows() {
    return (this.rowsFrom ??= this.distinct(ROWS));
  }

  /** Settles what the data is read from, and keeps other variables off its name. */
  readRowsFrom(source: string) {
    this.rowsFrom = source;
    if (source !== DATA_CALL) this.distinct(source);
  }

  /** The variable setup() has to load the data into, if a block reads it. */
  rowsToLoad() {
    return this.rowsFrom === DATA_CALL ? null : this.rowsFrom;
  }

  /** Adds a helper function (like polygon) once, and returns its name. */
  helper(name: string, lines: string[]) {
    return this.provideFunction_(name, lines);
  }

  /** The `name: spec,` line for a knob block inside the knobs block. A repeated name gives nothing. */
  knob(block: Block, spec: string) {
    const name = String(block.getFieldValue("NAME"));
    if (this.knobs.has(name)) return "";
    this.knobs.add(name);
    return `${name}: ${spec},\n`;
  }

  /** Helper definitions collected while generating (polygon, withAlpha, …). */
  takeDefinitions() {
    return Object.values(this.definitions_);
  }

  indent(code: string) {
    return this.prefixLines(code, this.INDENT);
  }
}

/** Expressions that are safe to repeat without hoisting into a variable. */
export function isSimple(code: string) {
  return /^[\w$.]+$/.test(code);
}

export function numberLiteral(code: string): number | null {
  return /^-?\d+(\.\d+)?$/.test(code) ? Number(code) : null;
}

export function fmt(n: number) {
  return String(Math.round(n * 1000) / 1000);
}

export interface CompileResult {
  code: string;
  /** Block id → 0-based inclusive line ranges in `code`. */
  lines: Record<string, Array<[number, number]>>;
  /** Knob names, in order. */
  knobs: string[];
  animated: boolean;
}

/** Removes the marker lines and returns the clean code plus block → line ranges. */
export function stripMarkers(raw: string) {
  const out: string[] = [];
  const lines: Record<string, Array<[number, number]>> = {};
  const stack: Array<{ id: string; start: number }> = [];
  for (const line of raw.split("\n")) {
    const t = line.trim();
    if (t.startsWith(START)) {
      stack.push({ id: t.slice(START.length), start: out.length });
      continue;
    }
    if (t.startsWith(END)) {
      const id = t.slice(END.length);
      const idx = stack.map((s) => s.id).lastIndexOf(id);
      if (idx >= 0) {
        const [open] = stack.splice(idx, 1);
        if (out.length > open.start) (lines[id] ||= []).push([open.start, out.length - 1]);
      }
      continue;
    }
    out.push(line);
  }
  return { code: out.join("\n"), lines };
}
