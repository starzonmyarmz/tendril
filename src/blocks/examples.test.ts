import { parse } from "acorn";
import { describe, expect, test } from "vitest";
import examples from "../../examples/index.json";
import { decompile, sameAst } from "./decompile";
import { EXAMPLE_PROGRAMS } from "./programs";
import { compileWorkspaceJson } from "./registry";

const files = import.meta.glob<string>("../../examples/*/{sketch.js,blocks.json}", { query: "?raw", import: "default", eager: true });
const exampleFile = (name: string, file: string) => files[`../../examples/${name}/${file}`];

function blockTypes(node: unknown, out = new Set<string>()) {
  if (Array.isArray(node)) node.forEach((n) => blockTypes(n, out));
  else if (node && typeof node === "object") {
    const { type } = node as { type?: unknown };
    if (typeof type === "string") out.add(type);
    Object.values(node).forEach((v) => blockTypes(v, out));
  }
  return out;
}

describe.each(Object.entries(EXAMPLE_PROGRAMS))("block example %s", (name, build) => {
  test("its program compiles to the shipped sketch.js", () => {
    expect(compileWorkspaceJson(build())).toBe(exampleFile(name, "sketch.js"));
  });

  test("its blocks.json compiles to the shipped sketch.js", () => {
    expect(compileWorkspaceJson(exampleFile(name, "blocks.json"))).toBe(exampleFile(name, "sketch.js"));
  });
});

describe.each(examples)("example %s", (name) => {
  const code = exampleFile(name, "sketch.js");
  const workspace = decompile(code);

  test("decompiles to blocks that compile back to the same program", () => {
    const back = compileWorkspaceJson(workspace);
    expect(sameAst(parse(back, { ecmaVersion: "latest" }).body, parse(code, { ecmaVersion: "latest" }).body)).toBe(true);
  });

  test("decompiles to more than lines of code", () => {
    expect([...blockTypes(workspace)].filter((t) => t !== "code_global" && t !== "code_line")).not.toEqual([]);
  });
});
