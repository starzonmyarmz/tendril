import type { Node } from "acorn";

export type AnyNode = Node & Record<string, unknown>;

export const isNode = (v: unknown): v is AnyNode => !!v && typeof v === "object" && typeof (v as AnyNode).type === "string";
export const children = (n: AnyNode): AnyNode[] => Object.values(n).flatMap((v) => (Array.isArray(v) ? v.filter(isNode) : isNode(v) ? [v] : []));

export function walk(n: AnyNode, visit: (n: AnyNode, parent: AnyNode | null) => void, parent: AnyNode | null = null) {
  visit(n, parent);
  for (const c of children(n)) walk(c, visit, n);
}

export const nameOf = (n: unknown) => (isNode(n) && n.type === "Identifier" ? (n.name as string) : null);
export const calleeOf = (n: unknown) => (isNode(n) && n.type === "CallExpression" ? nameOf(n.callee) : null);

/** True for a name that only labels a property, such as size in P.size or { size: 1 }. */
export function isLabel(n: AnyNode, parent: AnyNode | null) {
  if (!parent || parent.computed) return false;
  if (parent.type === "MemberExpression") return parent.property === n;
  return (parent.type === "Property" || parent.type === "MethodDefinition") && parent.key === n && parent.value !== n;
}
