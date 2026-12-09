import type * as Blockly from "blockly/core";

/** Enabled blocks of a type (blocks left loose on the workspace are disabled, so they don't count). */
export function blocksOf(ws: Blockly.Workspace | null, type: string) {
  if (!ws) return [];
  return ws.getAllBlocks(false).filter((b) => b.type === type && b.isEnabled());
}

export function hasBlock(ws: Blockly.Workspace | null, type: string) {
  return blocksOf(ws, type).length > 0;
}

/** True when `b` sits somewhere inside a block of `parentType`, either in its statements or its inputs. */
export function within(b: Blockly.Block, parentType: string) {
  let p = b.getSurroundParent();
  while (p) {
    if (p.type === parentType) return true;
    p = p.getSurroundParent();
  }
  return false;
}

export function isInside(ws: Blockly.Workspace | null, childType: string, parentType: string) {
  return blocksOf(ws, childType).some((b) => within(b, parentType));
}

/** The number in an input when it holds a plain number or a knob, else null. */
export function numberIn(b: Blockly.Block, input: string): number | null {
  const target = b.getInputTargetBlock(input);
  if (!target) return null;
  if (target.type === "math_number") return Number(target.getFieldValue("NUM"));
  if (target.type === "knob_number") return Number(target.getFieldValue("VALUE"));
  return null;
}

/** True when some block inside input `input` of `b` (or the input's block itself) is of `type`. */
export function inputContains(b: Blockly.Block, input: string, type: string) {
  const target = b.getInputTargetBlock(input);
  if (!target) return false;
  return target.getDescendants(false).some((d) => d.type === type);
}
