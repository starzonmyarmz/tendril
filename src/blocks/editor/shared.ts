import { KNOB_LIST } from "../defs/knobs";
import type { Block } from "../engine/model";

/** Blocks a sketch can only have one of. */
export const SINGLETONS = new Set(["canvas_setup", "canvas_draw", KNOB_LIST]);

export function lastInStack(b: Block) {
  let last = b;
  while (last.next) last = last.next;
  return last;
}

/** Names an input in a `data-value` or `data-stmt` attribute. */
export function inputKey(block: Block, name: string) {
  return `${block.id}:${name}`;
}

/** Splits an `inputKey`. Block ids can contain `:`, input names can't. */
export function splitInputKey(key: string): [id: string, name: string] {
  const i = key.lastIndexOf(":");
  return [key.slice(0, i), key.slice(i + 1)];
}
