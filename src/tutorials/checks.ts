import type { Block, Workspace } from "../blocks/engine/model";

/** Enabled blocks of a type (blocks left loose on the workspace are disabled, so they don't count). */
export function blocksOf(ws: Workspace | null, type: string) {
  if (!ws) return [];
  return ws.getAllBlocks(false).filter((b) => b.type === type && b.isEnabled());
}

export function hasBlock(ws: Workspace | null, type: string) {
  return blocksOf(ws, type).length > 0;
}

/** True when `b` sits somewhere inside a block of `parentType`, either in its statements or its inputs. */
export function within(b: Block, parentType: string) {
  let p = b.getSurroundParent();
  while (p) {
    if (p.type === parentType) return true;
    p = p.getSurroundParent();
  }
  return false;
}

export function isInside(ws: Workspace | null, childType: string, parentType: string) {
  return blocksOf(ws, childType).some((b) => within(b, parentType));
}

/** The number in an input when it holds a plain number or a knob that starts at one, else null. */
export function numberIn(b: Block, input: string): number | null {
  const target = b.getInputTargetBlock(input);
  if (!target) return null;
  if (target.type === "math_number") return Number(target.getFieldValue("NUM"));
  if (target.type !== "knob_get") return null;
  const name = target.getFieldValue("NAME");
  const knob = blocksOf(target.workspace, "knob_number").find((k) => k.getFieldValue("NAME") === name);
  return knob ? numberIn(knob, "VALUE") : null;
}

/** True when some block inside input `input` of `b` (or the input's block itself) is of `type`. */
export function inputContains(b: Block, input: string, type: string) {
  const target = b.getInputTargetBlock(input);
  if (!target) return false;
  return target.getDescendants(false).some((d) => d.type === type);
}
