import { describe, expect, test } from "vitest";
import { decompile } from "./decompile";
import { starterWorkspace } from "./programs";
import { compileWorkspaceJson } from "./registry";
import { blocksFile, codeHash, workspaceFor } from "./sync";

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
    expect(workspaceFor(files, meta).source).toBe("blocks");
  });

  test("uses unfingerprinted blocks whose code still says params()", () => {
    expect(code).toContain("const P = knobs(");
    const files = { "sketch.js": code.replace("const P = knobs(", "const P = params("), "blocks.json": JSON.stringify(state) };
    expect(workspaceFor(files, meta)).toEqual({ state, source: "blocks" });
  });

  test("uses unfingerprinted blocks from sketches saved as block sketches", () => {
    const files = { "sketch.js": "// edited by hand\n", "blocks.json": JSON.stringify(state) };
    expect(workspaceFor(files, { ...meta, kind: "blocks" }).source).toBe("blocks");
  });

  test("reads blocks from the code when blocks.json is unreadable", () => {
    const files = { "sketch.js": code, "blocks.json": "{" };
    expect(workspaceFor(files, meta).source).toBe("code");
  });
});

describe("decompile", () => {
  test("keeps code it can't parse line for line", () => {
    const broken = "function draw() {\n  circle(1, 2,\n";
    expect(compileWorkspaceJson(decompile(broken))).toContain("circle(1, 2,");
  });
});

describe("codeHash", () => {
  test("is stable and tells different code apart", () => {
    expect(codeHash(code)).toBe(codeHash(code));
    expect(codeHash(code)).not.toBe(codeHash(code + " "));
  });
});
