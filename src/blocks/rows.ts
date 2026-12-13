import { parse, type Node } from "acorn";

type AnyNode = Node & Record<string, unknown>;

/** The variable blocks load data.json into. */
export const ROWS = "rows";

/** How code that doesn't load data.json itself reads the data: from the runtime. */
export const DATA_CALL = "data()";

/** The line that loads the data into `name`, first in an async setup(). */
export const loadLine = (name: string) => `${name} = await loadJSON("data.json");`;

/** The variable a line of code loads data.json into, if that's what it does. */
export function loadedInto(line: string) {
  return /^([A-Za-z_$][\w$]*)\s*=\s*await\s+loadJSON\(\s*(["'])(?:\.\/)?data\.json\2\s*\);?$/.exec(line.trim())?.[1] ?? null;
}

export const isAsyncSetup = (header: string) => /^async\s+function\s+setup\s*\(/.test(header.trim());

/** The names a declaration or parameter makes, leaving out its default values. */
function boundNames(n: unknown): string[] {
  if (Array.isArray(n)) return n.flatMap(boundNames);
  const node = n as AnyNode | null;
  switch (node?.type) {
    case "Identifier":
      return [node.name as string];
    case "AssignmentPattern":
      return boundNames(node.left);
    case "RestElement":
      return boundNames(node.argument);
    case "ArrayPattern":
      return boundNames(node.elements);
    case "ObjectPattern":
      return boundNames(node.properties);
    case "Property":
      return boundNames(node.value);
    default:
      return [];
  }
}

/** True when the code uses a variable called `name` without making one anywhere. */
export function usesUndeclared(code: string, name: string) {
  if (!code.includes(name)) return false;
  let used = false;
  let declared = false;
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== "object") return;
    const node = n as AnyNode;
    if (node.type === "Identifier" && node.name === name) used = true;
    if (node.type === "VariableDeclarator" && boundNames(node.id).includes(name)) declared = true;
    if (/Function/.test(node.type ?? "") && boundNames([node.id, node.params]).includes(name)) declared = true;
    for (const [key, value] of Object.entries(node)) {
      const isName = (node.type === "MemberExpression" && key === "property") || (node.type === "Property" && key === "key");
      if (!isName || node.computed) walk(value);
    }
  };
  try {
    walk(parse(code, { ecmaVersion: "latest", allowAwaitOutsideFunction: true }).body);
  } catch {
    return false;
  }
  return used && !declared;
}
