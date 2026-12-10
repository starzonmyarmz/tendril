import { describe, expect, test } from "vitest";
import { Workspace, type WorkspaceState } from "./engine/model";
import { ensureBlocks } from "./registry";
import { keepPositions } from "./positions";

ensureBlocks();

const at = (blocks: WorkspaceState["blocks"]) => ({ blocks: { languageVersion: 0, ...blocks } }) as WorkspaceState;
const fn = (header: string, x: number, y: number) => ({ type: "code_function", fields: { HEADER: header }, x, y });

function workspace(state: WorkspaceState) {
  const ws = new Workspace();
  ws.load(state);
  return ws;
}

describe("keepPositions", () => {
  const ws = workspace(at({ blocks: [{ type: "canvas_setup", x: 10, y: 20 }, fn("function petal(r)", 300, 40), { type: "code_global", x: 5, y: 500 }] }));

  test("puts each function back where it was, whichever block now shows it", () => {
    const read = at({ blocks: [{ type: "code_global" }, fn("function petal(r, n)", 0, 0), fn("function setup()", 0, 400)] });
    const { state, unplaced } = keepPositions(read, ws);
    expect(state.blocks!.blocks!.map((b) => [b.x, b.y])).toEqual([
      [5, 500],
      [300, 40],
      [10, 20],
    ]);
    expect(unplaced).toEqual([]);
  });

  test("lists stacks that are new", () => {
    const read = at({ blocks: [fn("function setup()", 0, 0), fn("function grow()", 0, 400), { type: "code_global" }, { type: "code_global" }] });
    expect(keepPositions(read, ws).unplaced).toEqual([1, 3]);
  });
});
