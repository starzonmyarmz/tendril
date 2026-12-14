import type { Node } from "acorn";
import { calleeOf, isLabel, isNode, nameOf, walk, type AnyNode } from "./ast";

/** Math functions that p5 has under the same name. */
const NAMES = ["round", "ceil", "floor"];

const isFunction = (n: AnyNode) => n.type === "FunctionDeclaration";

/** The rounding functions a sketch can call the p5 way wherever it calls Math's. */
export function roundingNames(ast: Node): Set<string> {
  const body = (ast as AnyNode).body as AnyNode[];
  const functions = new Set(body.filter(isFunction).map((n) => nameOf(n.id)));
  const own = new Set<string>();
  walk(ast as AnyNode, (n, parent) => {
    const name = nameOf(n);
    const isCalled = (parent?.type === "CallExpression" && parent.callee === n) || (name === "Math" && parent?.type === "MemberExpression");
    if (name && !isCalled && !isLabel(n, parent)) own.add(name);
  });
  // p5's functions don't exist until the sketch has loaded, so a function that runs before then needs Math.
  let runsEarly = false;
  for (const statement of body.filter((n) => !isFunction(n)))
    walk(statement, (n, parent) => {
      const name = nameOf(n);
      if (name && functions.has(name) && !isLabel(n, parent)) runsEarly = true;
    });
  return new Set(runsEarly || own.has("Math") ? [] : NAMES.filter((name) => !own.has(name)));
}

/** Changes Math.floor(x) and the like in a syntax tree into p5's floor(x). */
export function readAsRounding(ast: AnyNode | AnyNode[], names: Set<string>) {
  for (const root of [ast].flat())
    walk(root, (n) => {
      if (n.type !== "CallExpression" || !isNode(n.callee) || n.callee.type !== "MemberExpression" || n.callee.computed) return;
      const { object, property, start, end } = n.callee;
      const name = nameOf(property);
      const args = n.arguments as AnyNode[];
      // p5 reads a second argument to round() as decimal places, and Math ignores it.
      if (nameOf(object) !== "Math" || !name || !names.has(name) || args.length !== 1 || args[0].type === "SpreadElement") return;
      n.callee = { type: "Identifier", start, end, name } as AnyNode;
    });
}

/** The same for a whole sketch, leaving alone the code that runs before p5 has loaded. */
export function readSketchAsRounding(ast: Node, names: Set<string>) {
  for (const n of (ast as AnyNode).body as AnyNode[]) {
    if (isFunction(n)) readAsRounding(n, names);
    else if (n.type === "VariableDeclaration") for (const d of n.declarations as AnyNode[]) readAsRounding(knobFunctions(d.init), names);
  }
}

/** The functions in `knobs({ … })`, which run once there's a canvas. */
function knobFunctions(call: unknown) {
  const out: AnyNode[] = [];
  if (["knobs", "params"].includes(calleeOf(call) ?? "")) walk(call as AnyNode, (n) => n.type === "ArrowFunctionExpression" && out.push(n));
  return out;
}
