import * as Blockly from "blockly/core";
import { javascriptGenerator, JavascriptGenerator, Order } from "blockly/javascript";

export { Order };

export type GenFn = (block: Blockly.Block, g: TendrilGenerator) => string | [string, number] | null;

const P5_WORDS =
  "P,setup,draw,width,height,frameCount,mouseX,mouseY,key,fill,stroke,noFill,noStroke,strokeWeight,background,circle,ellipse,rect,square,line,point,arc,triangle,quad,beginShape,endShape,vertex,curveVertex,translate,rotate,scale,push,pop,random,noise,map,lerp,lerpColor,color,red,green,blue,alpha,min,max,abs,floor,ceil,round,sqrt,sin,cos,tan,atan2,dist,constrain,text,image,createCanvas,noLoop,loop,redraw,angleMode,rectMode,randomSeed,noiseSeed,params,seed,rand,randInt,pick,chance,canvasSize,loopLength,time,phase,loopNoise,osc,ease,data,PI,TWO_PI,HALF_PI,CLOSE,CENTER,DEGREES";

const START = "//@@<";
const END = "//@@>";

export interface KnobDef {
  name: string;
  spec: string;
  blockIds: string[];
}

/** JS generator that tracks knobs, time and randomness use, and wraps statements with line markers. */
export class TendrilGenerator extends JavascriptGenerator {
  knobs = new Map<string, KnobDef>();
  usesRandom = false;
  usesTime = false;
  assignedVars = new Set<string>();
  loopVars = new Set<string>();

  constructor() {
    super("Tendril");
    this.addReservedWords(P5_WORDS);
    Object.assign(this.forBlock, javascriptGenerator.forBlock);
  }

  override init(workspace: Blockly.Workspace) {
    super.init(workspace);
    this.knobs = new Map();
    this.usesRandom = false;
    this.usesTime = false;
    this.assignedVars = new Set();
    this.loopVars = new Set();
    delete this.definitions_["variables"];
  }

  override scrub_(block: Blockly.Block, code: string, thisOnly?: boolean): string {
    if (!block.outputConnection && code) code = `${START}${block.id}\n${code}${code.endsWith("\n") ? "" : "\n"}${END}${block.id}\n`;
    return super.scrub_(block, code, thisOnly);
  }

  /** Code for a value input, or `fallback` when it's empty. */
  value(block: Blockly.Block, name: string, order: number = Order.NONE, fallback = "0") {
    return this.valueToCode(block, name, order) || fallback;
  }

  body(block: Blockly.Block, name = "DO") {
    return this.statementToCode(block, name);
  }

  varName(block: Blockly.Block, field: string) {
    return this.getVariableName(block.getFieldValue(field));
  }

  loopVar(block: Blockly.Block, field: string) {
    const id = block.getFieldValue(field) as string;
    this.loopVars.add(id);
    return this.getVariableName(id);
  }

  /** True when a variable field's variable is read somewhere inside `block`. */
  usesVar(block: Blockly.Block, field: string) {
    const id = block.getFieldValue(field);
    return block.getDescendants(false).some((b) => b !== block && b.type === "variables_get" && b.getFieldValue("VAR") === id);
  }

  distinct(name: string) {
    return this.nameDB_!.getDistinctName(name, Blockly.Names.NameType.VARIABLE);
  }

  /** Adds a helper function (like polygon) once, and returns its name. */
  helper(name: string, lines: string[]) {
    return this.provideFunction_(name, lines);
  }

  addKnob(name: string, spec: string, blockId: string) {
    const existing = this.knobs.get(name);
    if (existing) existing.blockIds.push(blockId);
    else this.knobs.set(name, { name, spec, blockIds: [blockId] });
  }

  /** Helper definitions collected while generating (polygon, withAlpha, …). */
  takeDefinitions() {
    const defs = Object.entries(this.definitions_)
      .filter(([k]) => k !== "variables")
      .map(([, v]) => v);
    return defs;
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
