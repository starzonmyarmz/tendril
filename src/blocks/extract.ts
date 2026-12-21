import type { Block, Workspace } from "./engine/model";

/** The statement a value block sits in, or null when it isn't in one that a "set" block can go before. */
function statementOf(b: Block): Block | null {
  if (!b.outputConnection || b.shadow || !b.parent || b.parentInput === null) return null;
  let inside: Block = b;
  let s: Block | null = b.parent;
  while (s?.outputConnection) [inside, s] = [s, s.parent];
  if (!s?.spec.previous || s.type.startsWith("knob_")) return null;
  // Only the first condition of an if is always worked out.
  if (s.type === "controls_if" && inside.parentInput !== "IF0") return null;
  // A tree works out its inputs inside each branch, where they can read the branch's own variables.
  const own = s.fieldSpecs().flatMap((f) => (f.kind === "variable" ? [String(s.getFieldValue(f.name))] : []));
  return own.some((name) => reads(b, name)) ? null : s;
}

function reads(b: Block, name: string) {
  const word = new RegExp(`(?<![\\w$])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w$])`);
  return b.getDescendants().some((d) => (d.type === "variables_get" && d.getFieldValue("VAR") === name) || (d.type === "code_value" && word.test(String(d.getFieldValue("CODE")))));
}

/** True when a block uses `name` as a variable, so setting it would change what that block reads. */
export const nameInUse = (ws: Workspace, name: string) => ws.usedVariables().includes(name);

/** True when `b` is a value that can be moved into a variable set just before its statement. */
export const canExtract = (b: Block) => statementOf(b) !== null;

/**
 * Moves value block `b` into `set <name> to …`, just before the statement it's in, and leaves the variable in
 * its place, as one undo step.
 */
export function extractToVariable(ws: Workspace, b: Block, name: string) {
  const statement = statementOf(b);
  if (!statement) return;
  const parent = b.parent!;
  const input = b.parentInput!;
  ws.transact(() => {
    ws.ensureVariable(name);
    const get = ws.append({ type: "variables_get", fields: { VAR: name } });
    ws.attachInput(parent, input, get);
    const set = ws.append({ type: "variables_set", fields: { VAR: name } });
    ws.attachInput(set, "VALUE", b);
    const before = statement.parent;
    if (!before) {
      set.x = statement.x;
      set.y = statement.y;
      ws.attachNext(set, statement);
    } else if (statement.parentInput === null) ws.attachNext(before, set);
    else ws.attachInput(before, statement.parentInput, set);
  });
}
