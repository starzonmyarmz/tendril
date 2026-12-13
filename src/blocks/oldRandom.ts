import { parse, type Node } from "acorn";
import { calleeOf, isLabel, isNode, nameOf, walk, type AnyNode } from "./ast";

/** Runtime functions that p5's random() replaces. Older sketches still call them. */
const OLD_NAMES = ["rand", "randInt", "pick"];
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

export interface RandomReader {
  /** True for a value that's sure to be a list, so random() takes an item from it. */
  isList: (n: unknown) => boolean;
  /** True for a call to an older function that random() is sure to match, number for number. */
  isOld: (n: AnyNode) => boolean;
}

/** What a sketch's code says about the names it uses with random numbers. */
export function randomReader(ast: Node): RandomReader {
  /** Names used as anything but a function to call, so the sketch may have its own. */
  const own = new Set<string>();
  /** Everything each variable is set to. Null for a value that can't be read from the code. */
  const values = new Map<string, Array<AnyNode | null>>();
  const palettes = new Set<string>();
  const add = (name: string, value: AnyNode | null) => values.set(name, [...(values.get(name) ?? []), value]);
  const addUnknown = (pattern: AnyNode) =>
    walk(pattern, (n) => {
      const name = nameOf(n);
      if (name) add(name, null);
    });

  walk(ast as AnyNode, (n, parent) => {
    const name = nameOf(n);
    if (name && !isLabel(n, parent) && !(parent?.type === "CallExpression" && parent.callee === n)) own.add(name);
    if (n.type === "VariableDeclarator") {
      const variable = nameOf(n.id);
      if (!variable) addUnknown(n.id as AnyNode);
      else if (n.init) add(variable, n.init as AnyNode);
      if (variable === "P") for (const knob of paletteKnobs(n.init)) palettes.add(knob);
    } else if (n.type === "AssignmentExpression") {
      const variable = nameOf(n.left);
      if (variable) add(variable, n.operator === "=" ? (n.right as AnyNode) : null);
      else if (/Pattern$/.test((n.left as AnyNode).type)) addUnknown(n.left as AnyNode);
    } else if (n.type === "ForOfStatement" || n.type === "ForInStatement") addUnknown(n.left as AnyNode);
    else if (n.type === "CatchClause" && n.param) addUnknown(n.param as AnyNode);
    else if (Array.isArray(n.params)) (n.params as AnyNode[]).forEach(addUnknown);
  });

  function isList(n: unknown, seen: string[] = []): boolean {
    if (!isNode(n)) return false;
    if (n.type === "ArrayExpression") return true;
    if (n.type === "MemberExpression") return !n.computed && nameOf(n.object) === "P" && palettes.has(nameOf(n.property) ?? "");
    const name = nameOf(n);
    const all = name && !seen.includes(name) ? values.get(name) : undefined;
    return !!all && all.every((v) => isList(v, [...seen, name!]));
  }

  const usable = ["random", "floor"].some((name) => own.has(name)) ? [] : OLD_NAMES.filter((name) => !own.has(name));
  return {
    isList: (n) => isList(n),
    isOld(n) {
      const name = calleeOf(n);
      if (!name || !usable.includes(name)) return false;
      const args = n.arguments as AnyNode[];
      if (name === "randInt") return args[0]?.type !== "SpreadElement";
      return name !== "pick" || (args.length === 1 && isList(args[0]));
    },
  };
}

/** The names of the knobs in `knobs({ … })` that hold a list of colors. */
function paletteKnobs(call: unknown): string[] {
  if (!["knobs", "params"].includes(calleeOf(call) ?? "")) return [];
  const [schema] = (call as AnyNode).arguments as AnyNode[];
  if (schema?.type !== "ObjectExpression") return [];
  return (schema.properties as AnyNode[]).flatMap((p) => {
    const name = nameOf(p.key);
    return name && isPalette(p.value as AnyNode) ? [name] : [];
  });
}

function isPalette(spec: AnyNode) {
  if (spec.type === "ArrayExpression") {
    const colors = spec.elements as Array<AnyNode | null>;
    return colors.length > 0 && colors.every((c) => typeof c?.value === "string" && HEX.test(c.value));
  }
  if (spec.type !== "ObjectExpression") return false;
  return (spec.properties as AnyNode[]).some((p) => nameOf(p.key) === "type" && (p.value as AnyNode).value === "palette");
}

/** True for randInt(n) unless n is a plain number. p5 gives random(-3) and random(0, -3) different numbers, and randInt() used the second. */
function needsZero(call: AnyNode) {
  const args = call.arguments as AnyNode[];
  return calleeOf(call) === "randInt" && args.length === 1 && args[0].type !== "Literal";
}

const identifier = (name: string, { start, end }: AnyNode): AnyNode => ({ type: "Identifier", start, end, name });

/** Changes calls to the older functions in a syntax tree into the same calls to random(). */
export function readAsRandom(ast: Node, reader: RandomReader) {
  walk(ast as AnyNode, (n) => {
    if (!reader.isOld(n)) return;
    const callee = n.callee as AnyNode;
    if (nameOf(callee) === "randInt") {
      const args = n.arguments as AnyNode[];
      const zero = { type: "Literal", start: callee.start, end: callee.end, value: 0 };
      n.arguments = [{ ...n, callee: identifier("random", callee), arguments: needsZero(n) ? [zero, ...args] : args }];
      n.callee = identifier("floor", callee);
    } else n.callee = identifier("random", callee);
  });
}

/** Code that calls random() in place of one older function, or of all of them, wherever that's sure to draw the same. */
export function writeAsRandom(code: string, only?: string) {
  const ast = parse(code, { ecmaVersion: "latest", sourceType: "script" }) as Node;
  const reader = randomReader(ast);
  const edits: Array<{ from: number; to: number; text: string }> = [];
  walk(ast as AnyNode, (n) => {
    const name = calleeOf(n);
    if (!reader.isOld(n) || (only && name !== only)) return;
    const { start, end } = n.callee as AnyNode;
    const open = code.indexOf("(", end) + 1;
    const floored = needsZero(n) ? "floor(random(0, " : "floor(random(";
    edits.push({ from: start, to: open, text: name === "randInt" ? floored : "random(" });
    if (name === "randInt") edits.push({ from: n.end, to: n.end, text: ")" });
  });
  return edits.sort((a, b) => b.from - a.from).reduce((text, e) => text.slice(0, e.from) + e.text + text.slice(e.to), code);
}
