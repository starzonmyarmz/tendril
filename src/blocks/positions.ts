import type { BlockState } from "./defs/shared";
import { KNOB_LIST } from "./defs/knobs";
import type { Workspace, WorkspaceState } from "./engine/model";

/** A name for a top-level stack that stays the same when the code is read into blocks again. */
export function stackKey(type: string, fields: Record<string, unknown> | undefined) {
  if (type === "canvas_setup") return "function setup";
  if (type === "canvas_draw") return "function draw";
  if (type === "code_function") {
    const name = /^\s*(?:async\s+)?function\s*\*?\s*([\w$]+)/.exec(String(fields?.HEADER ?? ""))?.[1];
    return name ? `function ${name}` : type;
  }
  if (type === KNOB_LIST) return "knobs";
  return type;
}

/**
 * Gives the stacks of freshly read blocks the positions their counterparts have in `ws`: the same
 * function, the knobs, or the nth top-of-sketch block. Returns the new state and the indexes of the
 * stacks that had no counterpart, to be placed once their size is known.
 */
export function keepPositions(state: WorkspaceState, ws: Workspace): { state: WorkspaceState; unplaced: number[] } {
  const spots = new Map<string, Array<{ x: number; y: number }>>();
  for (const b of ws.getTopBlocks(true)) {
    const key = stackKey(b.type, b.fields);
    spots.set(key, [...(spots.get(key) ?? []), { x: b.x, y: b.y }]);
  }
  const unplaced: number[] = [];
  const blocks = (state.blocks?.blocks ?? []).map((b: BlockState, i) => {
    const spot = spots.get(stackKey(b.type, b.fields))?.shift();
    if (spot) return { ...b, ...spot };
    unplaced.push(i);
    return b;
  });
  return { state: { ...state, blocks: { languageVersion: 0, ...state.blocks, blocks } }, unplaced };
}
