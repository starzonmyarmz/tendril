import { describe, expect, test } from "vitest";
import { decompile } from "./decompile";
import { starterWorkspace } from "./programs";
import { compileWorkspaceJson } from "./registry";
import { blocksFile, workspaceFor } from "./sync";

const meta = { title: "Test", seed: 1 };
const state = starterWorkspace();
const code = compileWorkspaceJson(state);

describe("workspaceFor", () => {
  test("uses saved blocks while sketch.js matches their fingerprint", () => {
    const files = { "sketch.js": code, "blocks.json": blocksFile(state, code) };
    expect(workspaceFor(files, meta)).toEqual({ state, source: "blocks" });
  });

  test("reads blocks from the code once sketch.js changes", () => {
    const edited = code.replace("noStroke();", "noStroke();\n  strokeWeight(2);");
    const files = { "sketch.js": edited, "blocks.json": blocksFile(state, code) };
    expect(workspaceFor(files, meta)).toEqual({ state: decompile(edited), source: "code" });
  });

  test("uses unfingerprinted blocks that still compile to sketch.js", () => {
    const files = { "sketch.js": code, "blocks.json": JSON.stringify(state) };
    expect(workspaceFor(files, meta).source).toBe("legacy");
  });

  test("uses unfingerprinted blocks whose code still says params()", () => {
    expect(code).toContain("const P = knobs(");
    const files = { "sketch.js": code.replace("const P = knobs(", "const P = params("), "blocks.json": JSON.stringify(state) };
    expect(workspaceFor(files, meta)).toEqual({ state, source: "legacy" });
  });

  test("uses unfingerprinted blocks whose code still calls data()", () => {
    const count = { blocks: { blocks: [{ type: "canvas_draw", inputs: { DO: { block: { type: "shape_circle", inputs: { X: { block: { type: "data_count" } } } } } } }] } };
    const files = { "sketch.js": compileWorkspaceJson(count, "data()"), "blocks.json": JSON.stringify(count) };
    expect(files["sketch.js"]).toContain("circle(data().length,");
    expect(workspaceFor(files, meta)).toEqual({ state: count, source: "legacy" });
  });

  test("uses unfingerprinted blocks whose code still says rand()", () => {
    const random = { blocks: { blocks: [{ type: "canvas_draw", inputs: { DO: { block: { type: "shape_point", inputs: { X: { block: { type: "random_between" } } } } } } }] } };
    const now = compileWorkspaceJson(random);
    expect(now).toContain("point(random(");
    const files = { "sketch.js": now.replace("random(", "rand("), "blocks.json": JSON.stringify(random) };
    expect(workspaceFor(files, meta)).toEqual({ state: random, source: "legacy" });
  });

  test("uses unfingerprinted blocks from sketches saved as block sketches", () => {
    const files = { "sketch.js": "// edited by hand\n", "blocks.json": JSON.stringify(state) };
    expect(workspaceFor(files, { ...meta, kind: "blocks" }).source).toBe("legacy");
  });

  test("reads blocks from the code when blocks.json is unreadable", () => {
    const files = { "sketch.js": code, "blocks.json": "{" };
    expect(workspaceFor(files, meta).source).toBe("code");
  });
});

describe("workspaceFor code that doesn't parse", () => {
  const broken = code.replace("noStroke();", "noStroke(;");

  test("pauses on the last good blocks and says where the error is", () => {
    const files = { "sketch.js": broken, "blocks.json": blocksFile(state, code) };
    const read = workspaceFor(files, meta);
    expect(read.state).toEqual(state);
    expect(read.source).toBe("paused");
    expect(read.error?.line).toBe(broken.split("\n").findIndex((l) => l.includes("noStroke(;")) + 1);
  });

  test("pauses with no blocks when there are no good ones", () => {
    const read = workspaceFor({ "sketch.js": broken }, meta);
    expect(read).toMatchObject({ source: "paused", state: { blocks: { blocks: [] } } });
  });

  test("pauses even for sketches saved as block sketches", () => {
    const files = { "sketch.js": broken, "blocks.json": JSON.stringify(state) };
    expect(workspaceFor(files, { ...meta, kind: "blocks" }).source).toBe("paused");
  });
});
