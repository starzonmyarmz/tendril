import { parse, type Node, type Program } from "acorn";
import { withoutBackticks } from "../ui/CodeText";
import { P5_CONSTANTS, P5_FUNCTIONS, P5_VARIABLES, TENDRIL_FUNCTIONS } from "./completions";
import { codeError, decompile } from "./decompile";

type AnyNode = Node & Record<string, unknown>;

export interface Suggestion {
  /** 1-based line the suggestion is about. */
  line: number;
  from: number;
  to: number;
  /** Code goes between backticks, here and in the fix's label. */
  message: string;
  /** The code that ends the message. Kept apart because it can have backticks of its own. */
  short?: string;
  /** A rewrite that draws the same picture. Missing when the change needs the person’s judgment. */
  fix?: { label: string; code: string };
}

interface Draft {
  node: AnyNode;
  message: string;
  short?: string;
  fix?: { label: string; code: string };
}

interface Sketch {
  code: string;
  ast: AnyNode;
  /** Top-level functions by name. */
  functions: Map<string, AnyNode>;
  /** How many times each name is used, not counting property names. */
  uses: Map<string, number>;
  still: boolean;
}

const set = (text: string) => new Set(text.trim().split(/\s+/));

const RANDOM = set("random randomGaussian shuffle rand randInt pick chance");
/** Anything that can differ between two frames, or that has an effect beyond the canvas. */
const CHANGES = set(`
  time phase loopNoise osc frameCount deltaTime millis second minute hour day month year
  mouseX mouseY pmouseX pmouseY mouseIsPressed mouseButton key keyCode keyIsPressed keyIsDown windowWidth windowHeight
  loop noLoop redraw isLooping frameRate print createCanvas resizeCanvas createGraphics createImage loadImage orbitControl
  randomSeed noiseSeed pixels erase noErase beginClip endClip clip
`);
const KNOWN = new Set([...TENDRIL_FUNCTIONS, ...P5_FUNCTIONS, ...P5_VARIABLES, ...P5_CONSTANTS, "Math", "undefined", "Infinity", "NaN", "Array", "Number", "String"]);
const SHAPES = set(`
  circle ellipse rect square line point triangle quad arc bezier spline beginShape vertex text image
  box sphere plane cone cylinder ellipsoid torus
`);
const STYLES: Record<string, string> = {
  fill: "fill",
  noFill: "fill",
  stroke: "stroke",
  noStroke: "stroke",
  tint: "tint",
  noTint: "tint",
  ...Object.fromEntries(
    [...set("strokeWeight strokeCap strokeJoin blendMode colorMode rectMode ellipseMode imageMode angleMode textAlign textFont textLeading textSize textStyle textWrap")].map((n) => [n, n]),
  ),
};
/** Calls that leave the canvas alone, so pixels can be loaded before a loop of them and updated after it. */
const PIXEL_SAFE = set(`
  loadPixels updatePixels abs ceil floor round sqrt sq pow exp log min max mag dist norm map constrain lerp fract
  sin cos tan asin acos atan atan2 degrees radians random randomGaussian noise rand randInt pick chance time phase loopNoise osc ease
  color red green blue alpha hue saturation brightness lightness lerpColor
`);
const LOOPS = set("ForStatement ForOfStatement ForInStatement WhileStatement DoWhileStatement");
const BRANCHES = set("IfStatement ConditionalExpression LogicalExpression SwitchStatement");
const FUNCTIONS = set("FunctionDeclaration FunctionExpression ArrowFunctionExpression");
const PURE = set("Literal Identifier TemplateLiteral TemplateElement BinaryExpression UnaryExpression LogicalExpression ConditionalExpression MemberExpression ArrayExpression ObjectExpression Property");
const PRIMITIVE = set("Literal BinaryExpression UnaryExpression");
const INDEX_NAMES = ["i", "j", "k", "n", "m"];
const MAX_GROUP = 8;
const MAX_SUGGESTIONS = 10;

const isNode = (v: unknown): v is AnyNode => !!v && typeof v === "object" && typeof (v as AnyNode).type === "string";
const children = (n: AnyNode): AnyNode[] => Object.values(n).flatMap((v) => (Array.isArray(v) ? v.filter(isNode) : isNode(v) ? [v] : []));

function walk(n: AnyNode, visit: (n: AnyNode, parent: AnyNode | null) => void, parent: AnyNode | null = null) {
  visit(n, parent);
  for (const c of children(n)) walk(c, visit, n);
}

const nameOf = (n: unknown) => (isNode(n) && n.type === "Identifier" ? (n.name as string) : null);
const calleeOf = (n: unknown) => (isNode(n) && n.type === "CallExpression" ? nameOf(n.callee) : null);
const callIn = (statement: AnyNode) => (statement.type === "ExpressionStatement" ? calleeOf(statement.expression) : null);
const statementsOf = (fn: AnyNode) => (fn.body as AnyNode).body as AnyNode[];

/** True for a name that only labels a property, such as size in P.size or { size: 1 }. */
function isLabel(n: AnyNode, parent: AnyNode | null) {
  if (!parent || parent.computed) return false;
  if (parent.type === "MemberExpression") return parent.property === n;
  return (parent.type === "Property" || parent.type === "MethodDefinition") && parent.key === n && parent.value !== n;
}

function only(n: AnyNode, types: Set<string>): boolean {
  let ok = true;
  walk(n, (x) => {
    if (!types.has(x.type) || x.operator === "delete") ok = false;
  });
  return ok;
}

function replace(code: string, from: number, to: number, text: string) {
  return code.slice(0, from) + text + code.slice(to);
}

/** Takes out `n`, along with its lines when nothing else is on them. */
function without(code: string, n: AnyNode) {
  const start = code.lastIndexOf("\n", n.start - 1) + 1;
  const after = /^[ \t]*,?[ \t]*(\/\/[^\n]*)?(\n|$)/.exec(code.slice(n.end));
  if (after && !code.slice(start, n.start).trim()) return replace(code, start, n.end + after[0].length, "");
  return null;
}

const indentAt = (code: string, at: number) => /^[ \t]*/.exec(code.slice(code.lastIndexOf("\n", at - 1) + 1))![0];

interface Call {
  node: AnyNode;
  name: string;
  /** The outermost loop around the call in its own function, if any. */
  loop: AnyNode | null;
  conditional: boolean;
}

/** Every call by name that running `fn` can make, in the order they're written, following the sketch's own functions. */
function callsFrom(fn: AnyNode, sketch: Sketch): Call[] {
  const out: Call[] = [];
  const entered = new Set<AnyNode>([fn]);
  /** `run` is one run of a function: anything after a return in it might not happen. */
  function go(n: AnyNode, loop: AnyNode | null, conditional: boolean, local: Map<string, AnyNode>, run: { returns: boolean }) {
    if (n.type === "FunctionDeclaration") return;
    const inLoop = loop ?? (LOOPS.has(n.type) ? n : null);
    const inBranch = conditional || BRANCHES.has(n.type);
    const scope = n.type === "BlockStatement" ? withFunctions(n.body as AnyNode[], local) : local;
    for (const c of children(n)) go(c, inLoop, inBranch, scope, run);
    if (n.type === "ReturnStatement") run.returns = true;
    const name = calleeOf(n);
    if (!name) return;
    const maybe = conditional || run.returns;
    out.push({ node: n, name, loop, conditional: maybe });
    const own = scope.get(name);
    if (!own || entered.has(own)) return;
    entered.add(own);
    go(own.body as AnyNode, null, maybe, scope, { returns: false });
  }
  go(fn.body as AnyNode, null, false, sketch.functions, { returns: false });
  return out;
}

function withFunctions(body: AnyNode[], outer: Map<string, AnyNode>) {
  const declared = body.filter((s) => s.type === "FunctionDeclaration");
  return declared.length ? new Map([...outer, ...declared.map((f) => [nameOf(f.id)!, f] as const)]) : outer;
}

// ---------- faster ----------

const isOpaque = (n: AnyNode | undefined) =>
  n?.type === "Literal" && (typeof n.value === "number" || /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(n.value)));

const propertyOf = (object: AnyNode | undefined, name: string) =>
  object?.type === "ObjectExpression" ? ((object.properties as AnyNode[]).find((p) => nameOf(p.key) === name)?.value as AnyNode | undefined) : undefined;

/** The `{ … }` a knobs() call is given, by the name of the variable that holds the knobs. */
function knobSchemas(ast: AnyNode) {
  const out = new Map<string, { holder: AnyNode; schema: AnyNode }>();
  for (const s of ast.body as AnyNode[]) {
    if (s.type !== "VariableDeclaration") continue;
    for (const d of s.declarations as AnyNode[]) {
      const name = nameOf(d.id);
      if (!name || !["knobs", "params"].includes(calleeOf(d.init) ?? "")) continue;
      const schema = ((d.init as AnyNode).arguments as AnyNode[])[0];
      if (schema?.type === "ObjectExpression") out.set(name, { holder: d.id as AnyNode, schema });
    }
  }
  return out;
}

function isOpaqueBackground(statement: AnyNode, sketch: Sketch) {
  if (callIn(statement) !== "background") return false;
  const args = (statement.expression as AnyNode).arguments as AnyNode[];
  if (args.length === 3) return true;
  if (args.length !== 1) return false;
  const [arg] = args;
  if (arg.type !== "MemberExpression" || arg.computed) return isOpaque(arg);
  const knob = propertyOf(knobSchemas(sketch.ast).get(nameOf(arg.object) ?? "")?.schema, nameOf(arg.property) ?? "");
  return isOpaque(knob) || isOpaque(propertyOf(knob, "value"));
}

/** A style set after something is drawn carries over to the next frame, so the first frame looks different. */
function stylesCarryOver(calls: Call[]) {
  const ready = new Set<string>();
  const missed = new Set<string>();
  for (const { name } of calls) {
    const style = STYLES[name];
    if (style && missed.has(style)) return true;
    if (style) ready.add(style);
    if (SHAPES.has(name)) for (const s of Object.values(STYLES)) if (!ready.has(s)) missed.add(s);
  }
  return false;
}

/** Whether every frame is sure to look the same. Anything it can't follow counts as a change. */
function drawsTheSame(sketch: Sketch, setup: AnyNode, draw: AnyNode) {
  const constants = new Set<string>();
  const changing = new Set<string>();
  for (const s of sketch.ast.body as AnyNode[]) {
    if (s.type === "FunctionDeclaration") {
      if (s.async || s.generator) return false;
      if (/^(mouse|key|touch|window|device|double)[A-Z]/.test(nameOf(s.id)!)) return false;
      continue;
    }
    if (s.type !== "VariableDeclaration") return false;
    for (const d of s.declarations as AnyNode[]) {
      const name = nameOf(d.id);
      if (!name) return false;
      const init = d.init as AnyNode | null;
      const holds = s.kind === "const" && init && (["knobs", "params"].includes(calleeOf(init) ?? "") || only(init, PRIMITIVE));
      (holds ? constants : changing).add(name);
    }
  }

  const body = statementsOf(draw).filter((s) => s.type !== "VariableDeclaration" && s.type !== "FunctionDeclaration");
  const reseeds = callIn(statementsOf(draw)[0]) === "randomSeed" && calleeOf(((statementsOf(draw)[0].expression as AnyNode).arguments as AnyNode[])[0]) === "seed";
  const drawing = reseeds ? body.slice(1) : body;
  if (drawing.length < 2 || !isOpaqueBackground(drawing[0], sketch)) return false;

  const locals = new Set<string>();
  walk(sketch.ast, (n, parent) => {
    const declares = parent && ((parent.type === "VariableDeclarator" && parent.id === n) || (FUNCTIONS.has(parent.type) && (parent.params as AnyNode[]).includes(n)) || (parent.type === "FunctionDeclaration" && parent.id === n));
    if (declares) walk(n, (x) => nameOf(x) && locals.add(nameOf(x)!));
  });

  let same = true;
  for (const s of sketch.ast.body as AnyNode[]) {
    if (s.type !== "FunctionDeclaration") continue;
    const inSetup = s === setup;
    walk(s, (n, parent) => {
      if (/^(ThisExpression|NewExpression|Class|Await|Yield|Import|Tagged)/.test(n.type)) same = false;
      if (n.type === "AssignmentExpression" || n.type === "UpdateExpression") {
        let root = (n.left ?? n.argument) as AnyNode;
        const member = root.type === "MemberExpression";
        while (root.type === "MemberExpression") root = root.object as AnyNode;
        const name = nameOf(root);
        if (name && (constants.has(name) || (member && sketch.functions.has(name)))) same = false;
      }
      if (n.type === "MemberExpression" && nameOf(n.object) === "Math" && (n.computed || nameOf(n.property) === "random")) same = false;
      const name = nameOf(n);
      if (!name || isLabel(n, parent)) return;
      if (!locals.has(name) && !KNOWN.has(name)) same = false;
      if (inSetup) {
        if (["loop", "noLoop", "redraw"].includes(name)) same = false;
        return;
      }
      if (changing.has(name)) same = false;
      const firstReseed = reseeds && name === "randomSeed" && n === ((statementsOf(draw)[0].expression as AnyNode).callee as AnyNode);
      if (!firstReseed && (CHANGES.has(name) || (RANDOM.has(name) && !reseeds))) same = false;
    });
  }
  return same && !stylesCarryOver(callsFrom(draw, sketch));
}

function redrawsTheSame(sketch: Sketch): Draft[] {
  const setup = sketch.functions.get("setup");
  const draw = sketch.functions.get("draw");
  if (!setup || !draw || sketch.still || !statementsOf(draw).length || !drawsTheSame(sketch, setup, draw)) return [];
  const after = statementsOf(setup).filter((s) => ["createCanvas", "angleMode", "rectMode"].includes(callIn(s) ?? "")).pop();
  if (!after) return [];
  const lineEnd = sketch.code.indexOf("\n", after.end);
  if (lineEnd < 0 || !/^[ \t]*(\/\/.*)?$/.test(sketch.code.slice(after.end, lineEnd))) return [];
  const code = replace(sketch.code, lineEnd, lineEnd, `\n${indentAt(sketch.code, after.start)}noLoop();`);
  return [
    {
      node: draw,
      message: "`draw()` makes the same picture every frame. With `noLoop()` in `setup()`, it only runs when something changes.",
      fix: { label: "Add `noLoop()`", code },
    },
  ];
}

function newCanvasEachFrame(sketch: Sketch): Draft[] {
  const draw = sketch.functions.get("draw");
  if (!draw || sketch.still) return [];
  return callsFrom(draw, sketch)
    .filter((c) => !c.conditional && (c.name === "createGraphics" || c.name === "createCanvas"))
    .map(({ node, name }) => ({ node, message: `\`${name}()\` makes a new canvas every frame. Call it once, in \`setup()\`.` }));
}

function pixelsInLoop(sketch: Sketch): Draft[] {
  const out = new Map<AnyNode, Draft>();
  for (const fn of sketch.functions.values()) {
    for (const { node, name, loop } of callsFrom(fn, sketch)) {
      if (!loop || (name !== "loadPixels" && name !== "updatePixels")) continue;
      let safe = true;
      walk(loop, (n) => {
        if (n.type !== "CallExpression") return;
        const callee = n.callee as AnyNode;
        const onMath = callee.type === "MemberExpression" && nameOf(callee.object) === "Math";
        if (!onMath && !PIXEL_SAFE.has(nameOf(callee) ?? "")) safe = false;
      });
      if (!safe) continue;
      const message =
        name === "loadPixels"
          ? "`loadPixels()` copies the whole canvas each time the loop runs. Call it once, before the loop."
          : "`updatePixels()` redraws the whole canvas each time the loop runs. Call it once, after the loop.";
      out.set(node, { node, message });
    }
  }
  return [...out.values()];
}

// ---------- simpler ----------

function unusedKnobs(sketch: Sketch): Draft[] {
  const { code, ast } = sketch;
  const out: Draft[] = [];
  for (const [variable, { holder, schema }] of knobSchemas(ast)) {
    const read = new Set<string>();
    let traceable = true;
    walk(ast, (n, parent) => {
      if (nameOf(n) !== variable || n === holder || isLabel(n, parent)) return;
      const key = parent?.type === "MemberExpression" && parent.object === n ? (parent.property as AnyNode) : null;
      if (key && !parent!.computed) read.add(nameOf(key)!);
      else if (key?.type === "Literal") read.add(String(key.value));
      else traceable = false;
    });
    if (!traceable) continue;
    for (const p of schema.properties as AnyNode[]) {
      if (p.type !== "Property" || p.computed) continue;
      const name = nameOf(p.key) ?? String((p.key as AnyNode).value);
      if (read.has(name)) continue;
      const fixed = without(code, p);
      out.push({ node: p, message: `Nothing uses the knob \`${withoutBackticks(name)}\`, so changing it does nothing.`, fix: fixed === null ? undefined : { label: "Remove knob", code: fixed } });
    }
  }
  return out;
}

function statementLists(ast: AnyNode) {
  const out: AnyNode[][] = [];
  walk(ast, (n) => {
    if (n.type === "Program" || n.type === "BlockStatement") out.push(n.body as AnyNode[]);
  });
  return out;
}

function unusedVariables(sketch: Sketch): Draft[] {
  const out: Draft[] = [];
  for (const s of statementLists(sketch.ast).flat()) {
    if (s.type !== "VariableDeclaration" || (s.declarations as AnyNode[]).length !== 1) continue;
    const [d] = s.declarations as AnyNode[];
    const name = nameOf(d.id);
    // A call might use up a random number, so taking it out could change the picture.
    if (!name || sketch.uses.get(name) !== 1 || (d.init && !only(d.init as AnyNode, PURE))) continue;
    const code = without(sketch.code, s);
    if (code !== null) out.push({ node: s, message: `Nothing uses the variable \`${name}\`.`, fix: { label: "Remove variable", code } });
  }
  return out;
}

function longAssignments(sketch: Sketch): Draft[] {
  const out: Draft[] = [];
  walk(sketch.ast, (n) => {
    if (n.type !== "AssignmentExpression" || n.operator !== "=") return;
    const name = nameOf(n.left);
    const value = n.right as AnyNode;
    if (!name || value.type !== "BinaryExpression" || nameOf(value.left) !== name || !["+", "-", "*", "/"].includes(value.operator as string)) return;
    const amount = value.right as AnyNode;
    const short = `${name} ${value.operator}= ${sketch.code.slice(amount.start, amount.end)}`;
    if (/\/\/|\/\*/.test(sketch.code.slice(n.start, n.end))) return;
    out.push({ node: n, message: "This can be shorter:", short, fix: { label: "Shorten", code: replace(sketch.code, n.start, n.end, short) } });
  });
  return out;
}

interface Varying {
  node: AnyNode;
  parent: AnyNode;
  from: number;
  step: number;
}

function numberIn(n: unknown): number | null {
  if (!isNode(n)) return null;
  if (n.type === "Literal" && typeof n.value === "number") return n.value;
  if (n.type !== "UnaryExpression" || n.operator !== "-") return null;
  const v = numberIn(n.argument);
  return v === null ? null : -v;
}

/**
 * The whole numbers that go up or down evenly across copies of the same code, or null when anything else differs.
 * `at` says which copy each one is, starting with 0 and 1.
 */
function varying(copies: unknown[], at: number[], parent: AnyNode | null = null): Varying[] | null {
  const [first] = copies;
  const numbers = copies.map(numberIn);
  if (parent && numbers.every((v) => v !== null)) {
    const [from, next] = numbers as number[];
    const step = next - from;
    if ((numbers as number[]).every((v) => v === from)) return [];
    if (!numbers.every((v, k) => Number.isSafeInteger(v) && v === from + step * at[k])) return null;
    return [{ node: first as AnyNode, parent, from, step }];
  }
  if (Array.isArray(first)) {
    if (!copies.every((c) => Array.isArray(c) && c.length === first.length)) return null;
    return collect(first.map((_, k) => varying(copies.map((c) => (c as unknown[])[k]), at, parent)));
  }
  if (!isNode(first)) return copies.every((c) => c === first || (typeof first === "object" && JSON.stringify(c) === JSON.stringify(first))) ? [] : null;
  if (!copies.every((c) => isNode(c) && c.type === first.type)) return null;
  const keys = Object.keys(first).filter((k) => !["start", "end", "raw"].includes(k));
  return collect(keys.map((k) => varying(copies.map((c) => (c as AnyNode)[k]), at, first)));
}

function collect(parts: Array<Varying[] | null>) {
  return parts.every((p) => p !== null) ? parts.flat() : null;
}

function countedFrom({ from, step, parent }: Varying, index: string) {
  const size = Math.abs(step);
  const part = size === 1 ? index : `${index} * ${size}`;
  if (from === 0 && step === 1) return index;
  const sum = from === 0 && step > 0 ? part : `${from} ${step < 0 ? "-" : "+"} ${part}`;
  return /^(BinaryExpression|UnaryExpression)$/.test(parent.type) ? `(${sum})` : sum;
}

function repeatedLines(sketch: Sketch): Draft[] {
  const { code } = sketch;
  const index = INDEX_NAMES.find((n) => !sketch.uses.has(n));
  if (!index) return [];
  const textOf = (n: AnyNode) => code.slice(n.start, n.end);
  const isCall = (s: AnyNode | undefined) => !!s && s.type === "ExpressionStatement" && (s.expression as AnyNode).type === "CallExpression" && !textOf(s).includes("\n");
  const adjacent = (a: AnyNode, b: AnyNode) => /^[ \t]*\n\s*$/.test(code.slice(a.end, b.start));
  const out: Draft[] = [];

  for (const list of statementLists(sketch.ast)) {
    let at = 0;
    /** Where the calls on neighboring lines that `at` is in stop. */
    let runEnd = 0;
    while (at < list.length) {
      const found = repeatAt(at);
      if (found) out.push(found.draft);
      at += found?.length ?? 1;
    }

    function repeatAt(start: number) {
      if (runEnd <= start) {
        runEnd = start;
        while (isCall(list[runEnd]) && (runEnd === start || adjacent(list[runEnd - 1], list[runEnd]))) runEnd++;
      }
      const run = runEnd - start;
      for (let size = 1; size <= Math.min(MAX_GROUP, run / 3); size++) {
        const group = (k: number) => list.slice(start + k * size, start + (k + 1) * size);
        let times = 1;
        let numbers: Varying[] = [];
        while ((times + 1) * size <= run) {
          const more = varying(times === 1 ? [group(0), group(1)] : [group(0), group(1), group(times)], [0, 1, times]);
          if (!more) break;
          numbers = more;
          times++;
        }
        if (times < (size === 1 ? 4 : 3)) continue;
        const length = times * size;
        const indent = indentAt(code, list[start].start);
        const lines = group(0).map((s) => {
          const inside = numbers.filter((v) => v.node.start >= s.start && v.node.end <= s.end).sort((a, b) => b.node.start - a.node.start);
          return inside.reduce((text, v) => replace(text, v.node.start - s.start, v.node.end - s.start, countedFrom(v, index!)), textOf(s));
        });
        const loop = [`for (let ${index} = 0; ${index} < ${times}; ${index}++) {`, ...lines.map((l) => `${indent}  ${l}`), `${indent}}`].join("\n");
        const draft: Draft = {
          node: list[start],
          message: `These ${length} lines follow a pattern, so a loop can do the same in ${size + 2}.`,
          fix: { label: "Use a loop", code: replace(code, list[start].start, list[start + length - 1].end, loop) },
        };
        return { draft, length };
      }
      return null;
    }
  }
  return out;
}

// ---------- checking ----------

/** How many blocks hold code as text, or null when the sketch doesn't read as setup and draw blocks. */
function textBlocks(code: string) {
  const json = JSON.stringify(decompile(code));
  return json.includes('"type":"canvas_setup"') ? (json.match(/"type":"code_/g)?.length ?? 0) : null;
}

function readSketch(code: string): Sketch | null {
  let ast: Program;
  try {
    ast = parse(code, { ecmaVersion: "latest", sourceType: "script" });
  } catch {
    return null;
  }
  const root = ast as unknown as AnyNode;
  const functions = withFunctions(root.body as AnyNode[], new Map());
  const uses = new Map<string, number>();
  walk(root, (n, parent) => {
    const name = nameOf(n);
    if (name && !isLabel(n, parent)) uses.set(name, (uses.get(name) ?? 0) + 1);
  });
  const setup = functions.get("setup");
  const still = !!setup && callsFrom(setup, { code, ast: root, functions, uses, still: false }).some((c) => c.name === "noLoop");
  return { code, ast: root, functions, uses, still };
}

const RULES = [redrawsTheSame, newCanvasEachFrame, pixelsInLoop, unusedKnobs, unusedVariables, longAssignments, repeatedLines];

/**
 * Ways to make a sketch's code shorter or faster, in the order they come up in it, up to MAX_SUGGESTIONS. The rules are fixed and run
 * on the syntax tree. In a sketch made of blocks, a fix that would turn one into text is left out, along with its
 * suggestion.
 */
export function suggest(code: string): Suggestion[] {
  const sketch = readSketch(code);
  if (!sketch) return [];
  const drafts = RULES.flatMap((rule) => rule(sketch));
  if (!drafts.length) return [];
  const before = drafts.some((d) => d.fix) ? textBlocks(code) : null;
  const keepsBlocks = ({ fix }: Draft) => {
    if (!fix) return true;
    if (codeError(fix.code)) return false;
    if (before === null) return true;
    const after = textBlocks(fix.code);
    return after !== null && after <= before;
  };
  const kept: Draft[] = [];
  for (const draft of drafts.sort((a, b) => a.node.start - b.node.start)) {
    if (kept.length === MAX_SUGGESTIONS) break;
    if (keepsBlocks(draft)) kept.push(draft);
  }
  return kept.map(({ node, message, short, fix }) => ({ line: code.slice(0, node.start).split("\n").length, from: node.start, to: node.end, message, ...(short ? { short } : {}), ...(fix ? { fix } : {}) }));
}
