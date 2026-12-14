import { parse, parseExpressionAt, type Comment, type Program } from "acorn";
import { ANGLE_FUNCTIONS, setsDegrees } from "./angles";
import type { AnyNode } from "./ast";
import { randomReader, readAsRandom, type RandomReader } from "./oldRandom";
import { readAsRounding, readSketchAsRounding, roundingNames } from "./oldRounding";
import { compileWorkspaceJson, ensureBlocks, generateBlock, MODULES } from "./registry";
import { chain } from "./programs";
import { num, type BlockState, type InputState } from "./defs/shared";
import { validateField } from "./engine/fields";
import { fieldSpecs, getSpec, inputParts, listInput } from "./engine/spec";
import { Workspace, type Block } from "./engine/model";
import { DATA_CALL, isAsyncSetup, loadedInto } from "./rows";
import { fitsInKnob, KNOB_LIST, knobName } from "./defs/knobs";

/*
 * Reads sketch.js into blocks. Statements and values whose code a Tendril block generates exactly become
 * that block; everything else is kept as text in code blocks (defs/code.ts). Every guess is checked by
 * compiling it back and comparing syntax trees, so the blocks always run the same code as the file.
 */

type Check = string[] | null;

const IGNORED_KEYS = new Set(["start", "end", "raw", "loc", "range"]);
const HIDDEN_TYPES = /^(code_|knob_|canvas_setup$|canvas_draw$)/;
const CENTER_TYPES = new Set(["shape_rect", "shape_square"]);
const KNOBS_CALLEES = new Set(["knobs", "params"]);
const MAX_COMBOS = 32;

interface FieldSlot {
  field: string;
  kind: "number" | "string";
  accepts: (v: unknown) => boolean;
}

interface Template {
  type: string;
  fields: Record<string, unknown>;
  fieldSlots: Map<unknown, FieldSlot>;
  /** Placeholder variable name → variable field. */
  varSlots: Map<string, string>;
  /** Names a variable block would change, so code that uses them stays text. */
  taken: string[];
  /** Placeholder identifier → input name. */
  inputs: Map<string, string>;
  checks: Record<string, Check>;
  /** Output check for value blocks; undefined for statements. */
  output?: Check;
  value: boolean;
  ast: AnyNode | AnyNode[];
  /** Where the statement input's blocks go: at an index of the top-level statements, or -1 inside braces. */
  body?: { input: string; at: number };
  /** Its one input stands for a list of any length. */
  grows: boolean;
  size: number;
}

interface Bindings {
  /** What the code reads the data from: the variable it loads data.json into, or `data()`. */
  rows?: AnyNode;
  inputs: Map<string, AnyNode>;
  fields: Record<string, unknown>;
  /** The values in place of a growing block's input. */
  list?: AnyNode[];
  /** Statements in place of a body placeholder inside braces, and where the braces end. */
  body?: AnyNode[];
  bodyEnd?: number;
}

const inputPlaceholder = (name: string) => `__tendril_in_${name}`;
const BODY_PLACEHOLDER = "__tendril_body";
const ROWS_PLACEHOLDER = "__tendril_rows";
const USE_VAR = "__tendril_use";
const MAX_VARS = 4;

/** Templates for sketches that work in degrees, and for ones that work in radians. */
const templates = new Map<boolean, Template[]>();

function sizeOf(n: unknown): number {
  if (!n || typeof n !== "object") return 0;
  if (Array.isArray(n)) return n.reduce((s, x) => s + sizeOf(x), 0);
  let s = 1;
  for (const [k, v] of Object.entries(n)) if (!IGNORED_KEYS.has(k)) s += sizeOf(v);
  return s;
}

const VARIABLE_TYPES = new Set(["variables_get", "variables_set", "math_change"]);

function blockTypes() {
  const types = new Set<string>(VARIABLE_TYPES);
  for (const m of MODULES) {
    for (const d of m.blocks) types.add(d.type);
    for (const t of m.toolbox) if (t.kind === "block") types.add(t.type);
  }
  return [...types].filter((t) => !HIDDEN_TYPES.test(t) && getSpec(t));
}

const NUMBER_SENTINELS = [7919.375, 613.625, 97.125, 7919, 613, 97, 37, 0.375];
let stringSentinel = 0;

function templatesFor(degrees: boolean) {
  if (!templates.has(degrees)) templates.set(degrees, buildTemplates(degrees));
  return templates.get(degrees)!;
}

function buildTemplates(degrees: boolean): Template[] {
  ensureBlocks();
  const ws = new Workspace();
  const out: Template[] = [];
  {
    for (const type of blockTypes()) {
      const spec = getSpec(type)!;
      const valueInputs: Array<{ name: string; check: Check }> = [];
      const statementInputs: string[] = [];
      const choices: Array<{ field: string; options: unknown[] }> = [];
      const slots: Array<{ field: string; sentinel: unknown; slot: FieldSlot }> = [];
      const vars: Array<{ field: string; sentinel: string }> = [];
      let unsupported = spec.next !== spec.previous;
      for (const p of inputParts(spec)) {
        if (p.kind === "value") valueInputs.push({ name: p.name, check: p.check });
        else statementInputs.push(p.name);
      }
      for (const f of fieldSpecs(spec)) {
        if (f.kind === "variable") vars.push({ field: f.name, sentinel: `tdlvar${++stringSentinel}` });
        else if (f.kind === "dropdown") choices.push({ field: f.name, options: f.options.map((o) => o[1]) });
        else if (f.kind === "checkbox") choices.push({ field: f.name, options: ["TRUE", "FALSE"] });
        else if (f.kind === "number") {
          const accepts = (v: unknown) => validateField(f, v) === v;
          const sentinel = NUMBER_SENTINELS.find((n) => accepts(n) && !slots.some((s) => s.sentinel === n));
          if (sentinel == null) unsupported = true;
          else slots.push({ field: f.name, sentinel, slot: { field: f.name, kind: "number", accepts: (v) => typeof v === "number" && accepts(v) } });
        } else if (f.kind === "text" || f.kind === "swatch" || f.kind === "column") {
          const accepts = (v: unknown) => validateField(f, v) === v;
          const n = ++stringSentinel;
          const sentinel = [`#${String(n).padStart(6, "0")}`, `tdl${n}`].find(accepts);
          if (sentinel == null) unsupported = true;
          else slots.push({ field: f.name, sentinel, slot: { field: f.name, kind: "string", accepts: (v) => typeof v === "string" && accepts(v) } });
        }
      }
      const output = spec.output;
      if (unsupported || statementInputs.length > 1) continue;

      let combos: Array<Record<string, unknown>> = [{}];
      for (const c of choices) combos = combos.flatMap((combo) => c.options.map((o) => ({ ...combo, [c.field]: o })));
      if (combos.length > MAX_COMBOS) continue;

      const varSets = statementInputs.length && vars.length <= MAX_VARS ? subsets(vars) : [[]];
      for (const [fields, used] of combos.flatMap((c) => varSets.map((u) => [c, u] as const))) {
        const state: BlockState = { type, fields: { ...fields } };
        for (const s of slots) state.fields![s.field] = s.sentinel;
        for (const v of vars) state.fields![v.field] = v.sentinel;
        state.inputs = {};
        for (const v of valueInputs) state.inputs[v.name] = { block: { type: "code_value", fields: { CODE: inputPlaceholder(v.name) } } };
        const uses = used.map((v): BlockState => ({ type: "variables_set", fields: { VAR: USE_VAR }, inputs: { VALUE: { block: { type: "variables_get", fields: { VAR: v.sentinel } } } } }));
        for (const name of statementInputs) state.inputs[name] = { block: chain([...uses, { type: "code_line", fields: { CODE: `${BODY_PLACEHOLDER};` } }]) };
        let block: Block;
        try {
          block = ws.append(state);
        } catch {
          continue;
        }
        const gen = generateBlock(ws, block, ROWS_PLACEHOLDER, degrees);
        ws.deleteBlock(block);
        if (!gen || gen.definitions || !gen.code.trim()) continue;
        let ast: AnyNode | AnyNode[];
        try {
          ast = gen.value ? (parseExpressionAt(gen.code, 0, { ecmaVersion: "latest" }) as AnyNode) : (withoutUses(parse(gen.code, { ecmaVersion: "latest" }).body) as AnyNode[]);
        } catch {
          continue;
        }
        const text = JSON.stringify(ast, (k, v) => (IGNORED_KEYS.has(k) ? undefined : v));
        if (valueInputs.some((v) => !text.includes(`"${inputPlaceholder(v.name)}"`))) continue;
        const inputs = new Map(valueInputs.map((v) => [inputPlaceholder(v.name), v.name]));
        const checks = Object.fromEntries(valueInputs.map((v) => [v.name, v.check]));
        const fieldSlots = new Map(slots.map((s) => [s.sentinel, s.slot]));
        const varSlots = new Map(vars.map((v) => [v.sentinel, v.field]));
        let body: Template["body"];
        if (statementInputs.length) {
          const list = ast as AnyNode[];
          if (text.split(`"name":"${BODY_PLACEHOLDER}"`).length !== 2) continue;
          body = { input: statementInputs[0], at: list.findIndex(isBodyPlaceholder) };
        }
        out.push({ type, fields, fieldSlots, varSlots, taken: degrees ? [] : ANGLE_FUNCTIONS, inputs, checks, output, value: gen.value, ast, body, grows: !!spec.grows, size: sizeOf(ast) });
      }
    }
  }
  const slotCount = (t: Template) => t.inputs.size + t.fieldSlots.size + t.varSlots.size;
  return out.sort((a, b) => b.size - a.size || slotCount(a) - slotCount(b));
}

function subsets<T>(items: T[]): T[][] {
  return items.reduce<T[][]>((all, item) => [...all, ...all.map((s) => [...s, item])], [[]]);
}

/** The AST without the `__tendril_use = …;` statements that only make a template's body use its variables. */
function withoutUses(n: unknown): unknown {
  if (Array.isArray(n)) return n.filter((x) => !isUse(x as AnyNode)).map(withoutUses);
  if (!n || typeof n !== "object") return n;
  return Object.fromEntries(Object.entries(n).map(([k, v]) => [k, withoutUses(v)]));
}

function isUse(n: AnyNode | null) {
  const e = n?.type === "ExpressionStatement" ? (n.expression as AnyNode) : null;
  return e?.type === "AssignmentExpression" && (e.left as AnyNode).type === "Identifier" && (e.left as AnyNode).name === USE_VAR;
}

function isBodyPlaceholder(n: AnyNode) {
  return n.type === "ExpressionStatement" && (n.expression as AnyNode).type === "Identifier" && (n.expression as AnyNode).name === BODY_PLACEHOLDER;
}

function unify(t: unknown, a: unknown, tpl: Template | null, b: Bindings): boolean {
  if (t === null || typeof t !== "object") return t === a;
  if (Array.isArray(t)) {
    if (!Array.isArray(a)) return false;
    if (tpl?.grows && t.length === 1 && tpl.inputs.has((t[0] as AnyNode).name as string)) {
      if (!a.length || !a.every((x) => x && isExpression(x as AnyNode))) return false;
      b.list = a as AnyNode[];
      return true;
    }
    const k = tpl ? t.findIndex((x) => isBodyPlaceholder(x as AnyNode)) : -1;
    if (k < 0) return t.length === a.length && t.every((x, i) => unify(x, a[i], tpl, b));
    const tail = t.length - k - 1;
    if (a.length < k + tail || b.body) return false;
    if (!t.slice(0, k).every((x, i) => unify(x, a[i], tpl, b))) return false;
    if (!t.slice(k + 1).every((x, i) => unify(x, a[a.length - tail + i], tpl, b))) return false;
    b.body = a.slice(k, a.length - tail);
    return true;
  }
  if (!a || typeof a !== "object" || Array.isArray(a)) return false;
  const tn = t as AnyNode;
  const an = a as AnyNode;
  if (tpl && tn.type === "Identifier" && tpl.inputs.has(tn.name as string)) {
    if (!isExpression(an)) return false;
    const prev = b.inputs.get(tn.name as string);
    if (prev) return unify(prev, an, null, b);
    b.inputs.set(tn.name as string, an);
    return true;
  }
  if (tpl && b.rows && tn.type === "Identifier" && tn.name === ROWS_PLACEHOLDER) return unify(b.rows, an, null, b);
  if (tpl && tn.type === "Identifier" && tpl.varSlots.has(tn.name as string)) {
    const field = tpl.varSlots.get(tn.name as string)!;
    if (an.type !== "Identifier" || tpl.taken.includes(an.name as string) || (b.rows && unify(b.rows, an, null, b))) return false;
    if (field in b.fields) return b.fields[field] === an.name;
    b.fields[field] = an.name;
    return true;
  }
  if (tpl && tn.type === "Literal" && tpl.fieldSlots.has(tn.value)) {
    const slot = tpl.fieldSlots.get(tn.value)!;
    const value = slot.kind === "number" ? literal(an) : an.type === "Literal" ? an.value : undefined;
    if (value === undefined || !slot.accepts(value)) return false;
    if (slot.field in b.fields) return b.fields[slot.field] === value;
    b.fields[slot.field] = value;
    return true;
  }
  if (tn.type !== an.type) {
    if (tn.type === "BlockStatement" && (tn.body as AnyNode[]).length === 1) return unify((tn.body as AnyNode[])[0], an, tpl, b);
    if (an.type === "BlockStatement" && (an.body as AnyNode[]).length === 1) return unify(tn, (an.body as AnyNode[])[0], tpl, b);
    return false;
  }
  for (const [k, v] of Object.entries(tn)) {
    if (IGNORED_KEYS.has(k)) continue;
    if (!unify(v, an[k], tpl, b)) return false;
  }
  if (tn.type === "BlockStatement" && b.body && b.bodyEnd == null) b.bodyEnd = an.end as number;
  return true;
}

function isExpression(n: AnyNode) {
  return !["SpreadElement", "Property", "TemplateElement", "VariableDeclarator", "RestElement"].includes(n.type) && !n.type.endsWith("Statement") && !n.type.endsWith("Declaration");
}

const isPalette = (list: AnyNode[]) => list.length === 5 && list.every((n) => typeof n.value === "string" && /^#[\da-f]{6}$/i.test(n.value));

export function sameAst(a: unknown, b: unknown) {
  return unify(a, b, null, { inputs: new Map(), fields: {} });
}

function compatible(output: Check | undefined, check: Check) {
  if (output == null || check == null) return true;
  return output.some((o) => check.includes(o));
}

// ---------- reading ----------

class Reader {
  private commentCursor = 0;
  /** Names knobs({ … }) declares: only P.<one of these> is a knob. */
  private knobs = new Set<string>();
  private rows: AnyNode;
  private templates: Template[];

  constructor(
    private src: string,
    private comments: Comment[],
    private allowed: (type: string) => boolean,
    private rowsFrom: string,
    private random: RandomReader,
    private rounding: Set<string>,
    private degrees: boolean,
  ) {
    this.templates = templatesFor(degrees);
    this.rows = parseExpressionAt(rowsFrom, 0, { ecmaVersion: "latest" }) as AnyNode;
  }

  text(n: { start: number; end: number }) {
    return this.src.slice(n.start, n.end);
  }

  /** A raw expression for a value input. */
  value(n: AnyNode, check: Check): BlockState {
    const knob = knobRead(n);
    if (knob && this.knobs.has(knob)) return { type: "knob_get", fields: { NAME: knob } };
    for (const t of this.templates) {
      if (!t.value || !this.allowed(t.type) || !compatible(t.output, check)) continue;
      // -5 is a number, not 5 with a minus block around it.
      if (t.type === "math_single" && typeof literal(n) === "number") continue;
      const b: Bindings = { rows: this.rows, inputs: new Map(), fields: {} };
      if (!unify(t.ast, n, t, b)) continue;
      // random(9) is a number, not an item from a palette.
      if (t.type === "color_random_from_palette" && !this.random.isList((n.arguments as AnyNode[])[0])) continue;
      // The palette blocks write a palette's five colors as a list too.
      if (b.list && isPalette(b.list)) continue;
      return this.fromTemplate(t, b, []);
    }
    return { type: "code_value", fields: { CODE: this.oneLine(n) ?? this.text(n) } };
  }

  private fromTemplate(t: Template, b: Bindings, body: AnyNode[]): BlockState {
    const state: BlockState = { type: t.type, fields: { ...t.fields, ...b.fields }, inputs: {} };
    if (b.list) state.inputs = Object.fromEntries(b.list.map((n, i) => [listInput(i), { block: this.value(n, Object.values(t.checks)[0]) }]));
    else for (const [ph, input] of t.inputs) state.inputs![input] = { block: this.value(b.inputs.get(ph)!, t.checks[input]) };
    if (t.body) {
      const nested = t.body.at < 0;
      const stack = nested ? this.statements(b.body ?? [], b.bodyEnd) : this.statements(body);
      if (stack.length) state.inputs![t.body.input] = { block: chain(stack) };
    }
    return state;
  }

  /** Text on one line, or null when joining lines would change what the code means. */
  private oneLine(n: { start: number; end: number }) {
    const t = this.text(n);
    if (!t.includes("\n")) return t;
    if (this.comments.some((c) => c.start >= n.start && c.end <= n.end)) return null;
    if (/`/.test(t)) return null;
    return t.replace(/\s*\n\s*/g, " ");
  }

  private raw(n: AnyNode): BlockState[] {
    const one = this.oneLine(n);
    if (one != null) return [{ type: "code_line", fields: { CODE: one } }];
    const lineStart = this.src.lastIndexOf("\n", n.start - 1) + 1;
    const indent = this.src.slice(lineStart, n.start);
    return this.text(n)
      .split("\n")
      .map((l, i) => ({ type: "code_line", fields: { CODE: i && l.startsWith(indent) ? l.slice(indent.length) : l } }));
  }

  /** Comments that end before `pos` and haven't been used yet. */
  private takeComments(pos: number) {
    const out: string[] = [];
    while (this.commentCursor < this.comments.length && this.comments[this.commentCursor].end <= pos) {
      const c = this.comments[this.commentCursor++];
      if (c.type === "Line") out.push(c.value.replace(/^ /, ""));
      else out.push(...c.value.split("\n").map((l) => l.replace(/^\s*\*? ?/, "").trimEnd()).filter((l, i, all) => l || (i > 0 && i < all.length - 1)));
    }
    return out;
  }

  private skipComments(pos: number) {
    while (this.commentCursor < this.comments.length && this.comments[this.commentCursor].end <= pos) this.commentCursor++;
  }

  statements(nodes: AnyNode[], end?: number): BlockState[] {
    const out: BlockState[] = [];
    let i = 0;
    while (i < nodes.length) {
      const lead = this.takeComments(nodes[i].start);
      const [blocks, used] = this.statementAt(nodes, i);
      if (lead.length && blocks.length) blocks[0] = { ...blocks[0], icons: { comment: { text: lead.join("\n"), pinned: false } } };
      out.push(...blocks);
      i += used;
    }
    if (end != null) for (const c of this.takeComments(end)) out.push({ type: "code_line", fields: { CODE: `// ${c}` } });
    return out;
  }

  private statementAt(nodes: AnyNode[], i: number): [BlockState[], number] {
    const matched = this.matchTemplate(nodes, i);
    if (matched) return matched;
    const n = nodes[i];
    switch (n.type) {
      case "IfStatement":
        return [this.ifChain(n, ""), 1];
      case "ForStatement":
      case "ForInStatement":
      case "ForOfStatement":
      case "WhileStatement":
      case "FunctionDeclaration":
        return [[this.withBody(n, n.body as AnyNode)], 1];
      default:
        return [this.raw(n), 1];
    }
  }

  private withBody(n: AnyNode, body: AnyNode, prefix = ""): BlockState {
    const header = prefix + this.src.slice(n.start, body.start).trim();
    return this.codeBlock(header, body);
  }

  private codeBlock(header: string, body: AnyNode): BlockState {
    const list = body.type === "BlockStatement" ? (body.body as AnyNode[]) : [body];
    const stack = this.statements(list, body.type === "BlockStatement" ? body.end : undefined);
    const state: BlockState = { type: "code_block", fields: { HEADER: header } };
    if (stack.length) state.inputs = { DO: { block: chain(stack) } };
    return state;
  }

  private ifChain(n: AnyNode, prefix: string): BlockState[] {
    const cons = n.consequent as AnyNode;
    const out = [this.withBody(n, cons, prefix)];
    const alt = n.alternate as AnyNode | null;
    if (!alt) return out;
    this.skipComments(alt.start);
    if (alt.type === "IfStatement") return [...out, ...this.ifChain(alt, "else ")];
    return [...out, this.codeBlock("else", alt)];
  }

  private matchTemplate(nodes: AnyNode[], i: number): [BlockState[], number] | null {
    for (const t of this.templates) {
      if (t.value || !this.allowed(t.type)) continue;
      const list = t.ast as AnyNode[];
      const b: Bindings = { rows: this.rows, inputs: new Map(), fields: {} };
      if (!t.body || t.body.at < 0) {
        if (i + list.length > nodes.length || !unify(list, nodes.slice(i, i + list.length), t, b)) continue;
        const saved = this.commentCursor;
        const state = this.fromTemplate(t, b, []);
        if (this.verify([state], nodes.slice(i, i + list.length))) return [[state], list.length];
        this.commentCursor = saved;
        continue;
      }
      const pre = list.slice(0, t.body.at);
      const post = list.slice(t.body.at + 1);
      if (i + pre.length + post.length > nodes.length || !unify(pre, nodes.slice(i, i + pre.length), t, b)) continue;
      for (let j = i + pre.length; j + post.length <= nodes.length; j++) {
        const tail: Bindings = { rows: this.rows, inputs: new Map(b.inputs), fields: { ...b.fields } };
        if (!unify(post, nodes.slice(j, j + post.length), t, tail)) continue;
        const inner = nodes.slice(i + pre.length, j);
        if (!balanced(inner, pre[0], post[0])) continue;
        const saved = this.commentCursor;
        const state = this.fromTemplate(t, tail, inner);
        const used = j + post.length - i;
        if (this.verify([state], nodes.slice(i, i + used))) return [[state], used];
        this.commentCursor = saved;
      }
    }
    return null;
  }

  /** True when the blocks compile to the same statements. */
  private verify(states: BlockState[], nodes: AnyNode[]) {
    const code = compileStates(states, this.rowsFrom, this.degrees);
    if (code == null) return false;
    try {
      const ast = parse(code, { ecmaVersion: "latest" });
      readAsRandom(ast, this.random);
      let body = ast.body as AnyNode[];
      if (body[0] && isKnobsDeclaration(body[0])) body = body.slice(1);
      if (body[0] && isVariableList(body[0]) && body.length === nodes.length + 1) body = body.slice(1);
      if (sameAst(body, nodes)) return true;
      readAsRounding(body, this.rounding);
      return sameAst(body, nodes);
    } catch {
      return false;
    }
  }

  program(ast: Program): BlockState[] {
    for (const n of ast.body as AnyNode[]) {
      if (!isKnobsDeclaration(n)) continue;
      const obj = ((n.declarations as AnyNode[])[0].init as AnyNode).arguments as AnyNode[];
      for (const p of (obj[0] as AnyNode).properties as AnyNode[]) {
        const key = p.key as AnyNode | undefined;
        if (p.type === "Property" && !p.computed && key?.type === "Identifier") this.knobs.add(key.name as string);
      }
    }
    const tops: BlockState[] = [];
    let globals: AnyNode[] = [];
    const flushGlobals = () => {
      if (!globals.length) return;
      tops.push({ type: "code_global", inputs: { DO: { block: chain(this.statements(globals)) } } });
      globals = [];
    };
    for (const raw of ast.body as AnyNode[]) {
      if (raw.type === "FunctionDeclaration" || isKnobsDeclaration(raw)) {
        flushGlobals();
        const lead = this.takeComments(raw.start);
        const hat = raw.type === "FunctionDeclaration" ? this.functionHat(raw) : this.knobsHat(raw);
        if (lead.length) hat.icons = { comment: { text: lead.join("\n"), pinned: false } };
        tops.push(hat);
      } else globals.push(raw);
    }
    flushGlobals();
    const trailing = this.takeComments(ast.end + 1);
    if (trailing.length) tops.push({ type: "code_global", inputs: { DO: { block: chain(trailing.map((c) => ({ type: "code_line", fields: { CODE: `// ${c}` } }))) } } });
    return tops;
  }

  private functionHat(n: AnyNode): BlockState {
    const body = n.body as AnyNode;
    const stack = this.statements(body.body as AnyNode[], body.end);
    const state: BlockState = { type: "code_function", fields: { HEADER: this.src.slice(n.start, body.start).trim() } };
    if (stack.length) state.inputs = { DO: { block: chain(stack) } };
    return state;
  }

  private knobsHat(n: AnyNode): BlockState {
    const obj = ((n.declarations as AnyNode[])[0].init as AnyNode).arguments as AnyNode[];
    const props = (obj[0] as AnyNode).properties as AnyNode[];
    const entries: BlockState[] = [];
    for (const p of props) {
      const lead = this.takeComments(p.start);
      for (const c of lead) entries.push({ type: "code_line", fields: { CODE: `// ${c}` } });
      const knob = knobBlock(p, this.text(p), (n) => this.value(n, ["Number"]), this.rounding, this.degrees);
      if (knob) {
        entries.push(knob);
        continue;
      }
      const one = this.oneLine(p);
      if (one != null) entries.push({ type: "code_line", fields: { CODE: `${one},` } });
      else {
        const lines = this.raw(p);
        const last = lines[lines.length - 1];
        last.fields = { CODE: `${last.fields!.CODE},` };
        entries.push(...lines);
      }
    }
    this.skipComments(n.end);
    const state: BlockState = { type: KNOB_LIST };
    if (entries.length) state.inputs = { DO: { block: chain(entries) } };
    return state;
  }
}

/** The knob name in `P.name`, else null. */
function knobRead(n: AnyNode) {
  if (n.type !== "MemberExpression" || n.computed) return null;
  const obj = n.object as AnyNode;
  const prop = n.property as AnyNode;
  if (obj.type !== "Identifier" || obj.name !== "P" || prop.type !== "Identifier") return null;
  const name = prop.name as string;
  return knobName(name) === name ? name : null;
}

function literal(n: AnyNode | undefined): unknown {
  if (n?.type === "Literal") return n.value;
  if (n?.type === "UnaryExpression" && n.operator === "-" && (n.argument as AnyNode).type === "Literal") return -((n.argument as AnyNode).value as number);
  return undefined;
}

/** The input for a knob's number: the number, or the blocks for what a function like `() => width / 2` gives. */
function knobNumber(n: AnyNode, read: (n: AnyNode) => BlockState): InputState | null {
  const number = literal(n);
  if (typeof number === "number") return num(number);
  if (n.type !== "ArrowFunctionExpression" || n.async || (n.params as AnyNode[]).length || (n.body as AnyNode).type === "BlockStatement") return null;
  const block = read(n.body as AnyNode);
  return fitsInKnob(blockTypesIn(block)) ? { block } : null;
}

const blockTypesIn = (b: BlockState): string[] => [b.type, ...Object.values(b.inputs ?? {}).flatMap((i) => [i.shadow, i.block].flatMap((c) => (c ? blockTypesIn(c) : [])))];

/** A knob block for one `name: …` entry of knobs({ … }) that it writes exactly the same, else null. */
function knobBlock(p: AnyNode, text: string, read: (n: AnyNode) => BlockState, rounding: Set<string>, degrees: boolean): BlockState | null {
  const key = p.key as AnyNode;
  if (p.type !== "Property" || p.computed || p.shorthand || p.kind !== "init" || key.type !== "Identifier") return null;
  const name = key.name as string;
  if (knobName(name) !== name) return null;
  const v = p.value as AnyNode;
  let state: BlockState | null = null;
  if (v.type === "ObjectExpression") {
    const inputs: Record<string, InputState> = {};
    for (const q of v.properties as AnyNode[]) {
      const k = (q.key as AnyNode | undefined)?.name;
      if (k !== "min" && k !== "max" && k !== "value") continue;
      const number = knobNumber(q.value as AnyNode, read);
      if (!number) return null;
      inputs[k.toUpperCase()] = number;
    }
    if (Object.keys(inputs).length === 3) state = { type: "knob_number", fields: { NAME: name }, inputs };
  } else if (typeof literal(v) === "boolean") state = { type: "knob_switch", fields: { NAME: name, ON: literal(v) ? "TRUE" : "FALSE" } };
  else if (typeof literal(v) === "string") state = { type: "knob_color", fields: { NAME: name, COLOR: literal(v) } };
  else if (v.type === "ArrayExpression") {
    const colors = (v.elements as AnyNode[]).map((e) => literal(e));
    if (colors.length === 5 && colors.every((c) => typeof c === "string")) state = { type: "knob_palette", fields: { NAME: name, ...Object.fromEntries(colors.map((c, i) => [`C${i + 1}`, c])) } };
  }
  if (!state) return null;
  try {
    const ws = new Workspace();
    const gen = generateBlock(ws, ws.append(state), undefined, degrees);
    if (!gen || gen.value) return null;
    const entry = (code: string) => {
      const object = parseExpressionAt(`({${code}})`, 0, { ecmaVersion: "latest" }) as AnyNode;
      readAsRounding(object, rounding);
      return object.properties;
    };
    return sameAst(entry(gen.code), entry(text)) ? state : null;
  } catch {
    return null;
  }
}

function isKnobsDeclaration(n: AnyNode) {
  if (n.type !== "VariableDeclaration" || n.kind !== "const") return false;
  const decls = n.declarations as AnyNode[];
  if (decls.length !== 1) return false;
  const d = decls[0];
  const init = d.init as AnyNode | null;
  const args = init?.arguments as AnyNode[] | undefined;
  return (
    (d.id as AnyNode).type === "Identifier" &&
    (d.id as AnyNode).name === "P" &&
    init?.type === "CallExpression" &&
    (init.callee as AnyNode).type === "Identifier" &&
    KNOBS_CALLEES.has((init.callee as AnyNode).name as string) &&
    args?.length === 1 &&
    args[0].type === "ObjectExpression"
  );
}

/** `let a, b;`: the line blocks write to declare their variables. */
function isVariableList(n: AnyNode) {
  return n.type === "VariableDeclaration" && n.kind === "let" && (n.declarations as AnyNode[]).every((d) => d.init == null && (d.id as AnyNode).type === "Identifier");
}

function hasVariableField(type: string) {
  const spec = getSpec(type);
  return !!spec && fieldSpecs(spec).some((f) => f.kind === "variable");
}

/** True when `inner` holds as many statements like `open` as like `close`, so push/pop pairs nest. */
function balanced(inner: AnyNode[], open: AnyNode | undefined, close: AnyNode | undefined) {
  if (!open || !close) return true;
  const count = (t: AnyNode) => inner.filter((n) => sameAst(t, n)).length;
  return count(open) === count(close);
}

function layout(tops: BlockState[]): object {
  return {
    blocks: {
      languageVersion: 0,
      blocks: tops.map((b, i) => ({ ...b, x: 40, y: 40 + i * 400 })),
    },
  };
}

function compileStates(states: BlockState[], rowsFrom: string, degrees: boolean): string | null {
  try {
    return compileWorkspaceJson(layout([{ type: "code_global", inputs: { DO: { block: chain(states) } } }]), rowsFrom, degrees);
  } catch {
    return null;
  }
}

/** The blocks of a stack, top to bottom. */
function unchain(first: BlockState | undefined): BlockState[] {
  const out: BlockState[] = [];
  for (let b = first; b; b = b.next?.block) out.push({ ...b, next: undefined });
  return out;
}

const lineOf = (b: BlockState | undefined) => (b?.type === "code_line" && !b.icons ? String(b.fields?.CODE ?? "") : null);
const functionName = (b: BlockState) => (b.type === "code_function" ? /^(?:async\s+)?function\s+([\w$]+)\s*\(\s*\)$/.exec(String(b.fields?.HEADER ?? "").trim())?.[1] : undefined);

/**
 * The same program as "setup" and "draw" blocks, for code laid out the way those blocks write it:
 * knobs, then `let` for variables, then setup() starting with the data, canvas size and modes, then draw().
 * Null when it isn't. Helpers that blocks add after draw() are left for the blocks to write again.
 */
function asCanvasProgram(tops: BlockState[]): BlockState[] | null {
  let setup: BlockState | undefined;
  let draw: BlockState | undefined;
  const out: BlockState[] = [];
  for (const t of tops) {
    const name = functionName(t);
    if (draw) {
      if (t.icons || (t.type !== "code_function" && t.type !== "code_global")) return null;
    } else if (name === "setup" && !setup) setup = t;
    else if (name === "draw" && !draw) draw = t;
    else if (t.type === KNOB_LIST) out.push(t);
    else if (t.type === "code_global") {
      const body = unchain(t.inputs?.DO?.block);
      if (t.icons || body.length !== 1 || !/^let [\w$]+(, [\w$]+)*;$/.test(lineOf(body[0]) ?? "")) return null;
    } else if (t.type !== "code_function" || t.icons) return null;
  }
  if (!setup) return null;

  let body = unchain(setup.inputs?.DO?.block);
  if (loadedInto(lineOf(body[0]) ?? "")) body = body.slice(1);
  const size = /^createCanvas\(\.\.\.canvasSize\((\d+), (\d+)\)\);$/.exec(lineOf(body[0]) ?? "");
  if (!size || lineOf(body[1]) !== "angleMode(DEGREES);" || lineOf(body[2]) !== "rectMode(CENTER);") return null;
  let rest = body.slice(3);
  const still = lineOf(rest[0]) === "noLoop();";
  if (still) rest = rest.slice(1);
  else if (lineOf(rest[0]) === "loopLength(6);") rest = rest.slice(1);
  const hat = (type: string, from: BlockState | undefined, stack: BlockState[], fields?: Record<string, unknown>): BlockState => ({
    type,
    fields,
    ...(from?.icons ? { icons: from.icons } : {}),
    ...(stack.length ? { inputs: { DO: { block: chain(stack) } } } : {}),
  });
  out.push(hat("canvas_setup", setup, rest, { W: Number(size[1]), H: Number(size[2]), MODE: still ? "still" : "animated" }));

  let drawBody = unchain(draw?.inputs?.DO?.block);
  if (!still && lineOf(drawBody[0]) === "randomSeed(seed());") drawBody = drawBody.slice(1);
  if (drawBody[0]?.type === "color_blend" && !drawBody[0].icons && drawBody[0].fields?.MODE === "BLEND") drawBody = drawBody.slice(1);
  out.push(hat("canvas_draw", draw, drawBody));
  return out;
}

/** Every line of the file in one "top of the sketch" block. Used when blocks can't say what the code does. */
function verbatim(code: string): object {
  const lines = code.replace(/\n$/, "").split("\n");
  return layout([{ type: "code_global", inputs: { DO: { block: chain(lines.map((l) => ({ type: "code_line", fields: { CODE: l } }))) } } }]);
}

/** A syntax error in sketch.js. `line` and `column` are 1-based; `from` and `to` are offsets into the code. */
export interface CodeError {
  line: number;
  column: number;
  from: number;
  to: number;
  message: string;
}

/** The first syntax error in the code, or null when it parses. */
export function codeError(code: string): CodeError | null {
  try {
    parse(code, { ecmaVersion: "latest", sourceType: "script" });
    return null;
  } catch (e) {
    const err = e as SyntaxError & { pos?: number; raisedAt?: number; loc?: { line: number; column: number } };
    const from = Math.min(err.pos ?? 0, code.length);
    const to = Math.min(Math.max(err.raisedAt ?? from, from + 1), code.length);
    const line = err.loc?.line ?? 1;
    return { line, column: (err.loc?.column ?? 0) + 1, from, to: Math.max(to, from), message: err.message.replace(/\s*\(\d+:\d+\)$/, "") };
  }
}

/** The variable the sketch's setup() loads data.json into. */
function loadedRows(ast: Program, code: string) {
  const text = (n: AnyNode) => code.slice(n.start, n.end);
  const setup = (ast.body as AnyNode[]).find((n) => n.type === "FunctionDeclaration" && isAsyncSetup(text(n)));
  for (const n of setup ? ((setup.body as AnyNode).body as AnyNode[]) : []) {
    const name = loadedInto(text(n));
    if (name) return name;
  }
  return null;
}

/** Reads older names in a sketch's syntax tree as today's, and gives a check for whether other code runs the same. */
function sketchReader(ast: Program) {
  const random = randomReader(ast);
  readAsRandom(ast, random);
  const rounding = roundingNames(ast);
  readSketchAsRounding(ast, rounding);
  const knobsNamed = structuredClone(ast);
  for (const n of knobsNamed.body as AnyNode[]) if (isKnobsDeclaration(n)) (((n.declarations as AnyNode[])[0].init as AnyNode).callee as AnyNode).name = "knobs";
  const runsTheSame = (code: string) => {
    const compiled = parse(code, { ecmaVersion: "latest" });
    readAsRandom(compiled, random);
    readSketchAsRounding(compiled, rounding);
    return sameAst(compiled.body, knobsNamed.body);
  };
  return { random, rounding, runsTheSame };
}

/**
 * True for blocks saved when angle blocks wrote plain degrees into a sketch that works in radians.
 * They say 45 degrees where the code turns by 45 radians. Also true for blocks with a variable named like
 * one of ANGLE_FUNCTIONS, which would get a new name where the code has the old one.
 */
export function mistakesRadians(json: object, code: string) {
  if (setsDegrees(code)) return false;
  try {
    const compiled = compileWorkspaceJson(json);
    return compiled !== compileWorkspaceJson(json, undefined, true) && !sketchReader(parse(code, { ecmaVersion: "latest", sourceType: "script" })).runsTheSame(compiled);
  } catch {
    return false;
  }
}

/**
 * Workspace JSON (what blocks.json holds) for a sketch.js. Compiling it gives back code that runs the same.
 * Throws when the code doesn't parse: check `codeError` first.
 */
export function decompile(code: string): object {
  ensureBlocks();
  const comments: Comment[] = [];
  const ast = parse(code, { ecmaVersion: "latest", sourceType: "script", onComment: comments });
  const { random, rounding, runsTheSame } = sketchReader(ast);
  const degrees = setsDegrees(code);
  const centered = /rectMode\(\s*CENTER\s*\)/.test(code);
  const allowed = (type: string) => centered || !CENTER_TYPES.has(type);
  const loaded = loadedRows(ast, code);
  for (const blocks of [allowed, (type: string) => allowed(type) && !VARIABLE_TYPES.has(type) && !hasVariableField(type)]) {
    try {
      const read = (types: typeof blocks) => new Reader(code, comments, types, loaded ?? DATA_CALL, random, rounding, degrees).program(ast);
      const tops = read(blocks);
      // Blend blocks make draw() start with a reset. Code that doesn't keeps its blend modes as text.
      for (const way of /\bblendMode\b/.test(code) ? [tops, read((type) => blocks(type) && type !== "color_blend")] : [tops]) {
        const canvas = asCanvasProgram(way);
        // Older block sketches read data() where the blocks now load it. The next block edit updates them.
        if (canvas && runsTheSame(compileWorkspaceJson(layout(canvas), loaded ? undefined : DATA_CALL))) return layout(canvas);
      }
      if (runsTheSame(compileWorkspaceJson(layout(tops)))) return layout(tops);
    } catch (e) {
      console.error(e);
    }
  }
  return verbatim(code);
}
