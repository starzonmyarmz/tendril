import { syntaxTree } from "@codemirror/language";
import type { EditorState } from "@codemirror/state";
import { hoverTooltip } from "@codemirror/view";
import { runtimeEntry } from "../reference/runtime";
import { P5_CONSTANTS, P5_FUNCTIONS, P5_VARIABLES } from "./completions";
import { helpCard, type CodeHelp } from "./helpCard";

/** What a name in a sketch is, if Tendril or p5.js adds it. */
export function helpFor(name: string): CodeHelp | null {
  const entry = runtimeEntry(name);
  if (entry) return { from: "Tendril", entry };
  const url = `https://p5js.org/reference/p5/${name}/`;
  if (P5_FUNCTIONS.includes(name)) return { from: "p5.js", label: `${name}()`, url };
  if (P5_VARIABLES.includes(name)) return { from: "p5.js", label: name, url };
  if (P5_CONSTANTS.includes(name)) return { from: "p5.js", label: name };
  return null;
}

type SyntaxNode = ReturnType<typeof syntaxTree>["topNode"];

const SCOPES = new Set(["Script", "Block", "ForStatement", "CatchClause", "FunctionDeclaration", "FunctionExpression", "ArrowFunction", "MethodDeclaration"]);

/** The part of the code where a name defined at `definition` can be used. */
function scopeOf(definition: SyntaxNode) {
  let scope = definition.parent;
  // A function's own name belongs to the code around it.
  if (scope?.name === "FunctionDeclaration") scope = scope.parent;
  while (scope && !SCOPES.has(scope.name)) scope = scope.parent;
  return scope;
}

/** The name at `pos`, unless it's a property or something the sketch names itself. */
export function globalAt(state: EditorState, pos: number, side: -1 | 1) {
  const tree = syntaxTree(state);
  const { name: kind, from, to } = tree.resolveInner(pos, side);
  if (kind !== "VariableName") return null;
  const name = state.sliceDoc(from, to);
  let own = false;
  tree.iterate({
    enter({ node }) {
      if (node.name !== "VariableDefinition" || state.sliceDoc(node.from, node.to) !== name) return;
      const scope = scopeOf(node);
      if (!scope || (scope.from <= from && to <= scope.to)) own = true;
    },
  });
  return own ? null : { name, from, to };
}

export const codeHelp = hoverTooltip(
  (view, pos, side) => {
    const at = globalAt(view.state, pos, side);
    const help = at && helpFor(at.name);
    if (!help) return null;
    return { pos: at.from, end: at.to, above: true, create: () => ({ dom: helpCard(help, { link: true }) }) };
  },
  { hideOnChange: true },
);
