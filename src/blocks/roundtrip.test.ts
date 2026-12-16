// @vitest-environment happy-dom
import { describe, expect, test } from "vitest";
import { TUTORIALS } from "../tutorials/tutorials";
import { decompile } from "./decompile";
import { EXAMPLE_PROGRAMS } from "./programs";
import { compileWorkspaceJson, ensureBlocks } from "./registry";
import { Workspace, type Block, type WorkspaceState } from "./engine/model";

ensureBlocks();

/** The blocks of a workspace as text, as the editor loads them, without ids or positions: what a learner would see. */
function shape(json: object): string[] {
  const ws = new Workspace();
  ws.load(json as WorkspaceState);
  const out: string[] = [];
  const walk = (b: Block | null, depth: number) => {
    for (; b; b = b.getNextBlock()) {
      const fields = Object.entries(b.fields)
        .map(([k, v]) => `${k}=${String(v)}`)
        .sort();
      out.push(`${"  ".repeat(depth)}${b.type} ${fields.join(" ")}`.trimEnd());
      for (const [name, slot] of b.slots) {
        out.push(`${"  ".repeat(depth + 1)}${name}:`);
        walk(slot.block ?? slot.shadow, depth + 2);
      }
    }
  };
  for (const top of ws.getTopBlocks()) walk(top, 0);
  return out;
}

const programs: Array<[string, () => object]> = [
  ...Object.entries(EXAMPLE_PROGRAMS),
  ...TUTORIALS.flatMap((t): Array<[string, () => object]> => [
    [`${t.id} lesson start`, t.start],
    [`${t.id} lesson end`, t.finished],
  ]),
];

/** Programs whose code doesn't come back exactly yet: blocks that add helper functions, like mirror, aren't read from code. */
const DIFFERENT_CODE = new Set(["mirror-shape lesson end"]);
/** Without the sketch's data, `row.high` can't be told from other code, so it comes back as a code block. */
const DIFFERENT_BLOCKS = new Set([...DIFFERENT_CODE, "your-data lesson end"]);

describe.each(programs)("%s", (name, build) => {
  const code = compileWorkspaceJson(build());
  const read = decompile(code);

  (DIFFERENT_CODE.has(name) ? test.fails : test)("reads its code back into blocks that write the same code", () => {
    expect(compileWorkspaceJson(read)).toBe(code);
  });

  (DIFFERENT_BLOCKS.has(name) ? test.fails : test)("reads its code back into the same blocks", () => {
    expect(shape(read)).toEqual(shape(build()));
  });
});
