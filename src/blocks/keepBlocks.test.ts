import { beforeAll, describe, expect, test } from "vitest";
import { decompile } from "./decompile";
import { Workspace, type WorkspaceState } from "./engine/model";
import { keepBlocks } from "./keepBlocks";
import { compileWorkspaceJson, ensureBlocks } from "./registry";

beforeAll(() => ensureBlocks());

const sketch = (...lines: string[]) => `function draw() {\n${lines.map((l) => `  ${l}\n`).join("")}}\n`;

/** The workspace for `before`, and what reading `after` over it keeps. */
function edit(before: string, after: string) {
  const ws = new Workspace();
  ws.load(decompile(before) as WorkspaceState);
  const old = new Map(ws.getAllBlocks().map((b) => [b.id, b]));
  const state = keepBlocks(decompile(after) as WorkspaceState, ws);
  ws.load(state);
  const all = ws.getAllBlocks();
  return { ws, state, old, all, added: all.filter((b) => !old.has(b.id)).map((b) => b.type) };
}

const ids = (ws: Workspace) => ws.getAllBlocks().map((b) => b.id);

describe("keepBlocks", () => {
  test("the same code keeps every block", () => {
    const code = sketch("noStroke();", "circle(10, 20, 30);");
    const { old, ws } = edit(code, code);
    expect(ids(ws)).toEqual([...old.keys()]);
  });

  test("an edited value keeps its block and its neighbors", () => {
    const { added, all } = edit(sketch("noStroke();", "circle(10, 20, 30);", "noFill();"), sketch("noStroke();", "circle(10, 20, 99);", "noFill();"));
    expect(added).toEqual([]);
    expect(all.some((b) => b.getFieldValue("NUM") === 99)).toBe(true);
  });

  test("an added line is the only new block, even between lines that match", () => {
    const { added } = edit(sketch("noStroke();", "noStroke();"), sketch("noStroke();", "noFill();", "noStroke();"));
    expect(added).toEqual(["color_no_fill"]);
  });

  test("a removed line leaves the blocks after it alone", () => {
    const { added, old, all } = edit(sketch("circle(1, 1, 1);", "circle(2, 2, 2);", "noFill();"), sketch("circle(2, 2, 2);", "noFill();"));
    expect(added).toEqual([]);
    const second = [...old.values()].filter((b) => b.type === "shape_circle")[1];
    expect(all.find((b) => b.type === "shape_circle")).toBe(second);
  });

  test("a function keeps its blocks when another is added above it", () => {
    const petal = "\nfunction petal() {\n  noFill();\n}\n";
    const { added } = edit(sketch("noStroke();"), `${petal}\n${sketch("noStroke();")}`);
    expect(added.sort()).toEqual(["code_function", "color_no_fill"]);
  });

  test("a block whose type changes doesn't keep the id", () => {
    const { ws, old } = edit(sketch("noStroke();"), sketch("noFill();"));
    const noFill = ws.getAllBlocks().find((b) => b.type === "color_no_fill")!;
    expect(old.has(noFill.id)).toBe(false);
  });

  test("variables keep their ids", () => {
    const code = `let n = 1;\n\n${sketch("n = 2;")}`;
    const ws = new Workspace();
    ws.load(decompile(code) as WorkspaceState);
    const before = ws.save().variables;
    ws.load(keepBlocks(decompile(code.replace("n = 2", "n = 3")) as WorkspaceState, ws));
    expect(ws.save().variables).toEqual(before);
  });

  test("the code still says the same thing", () => {
    const after = sketch("for (let i = 0; i < 4; i++) {", "  circle(i, 2, 3);", "}", "wobble();");
    const { state } = edit(sketch("circle(1, 2, 3);", "noFill();"), after);
    expect(compileWorkspaceJson(state)).toBe(compileWorkspaceJson(decompile(after)));
  });
});
