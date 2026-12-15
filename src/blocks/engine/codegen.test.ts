import { describe, expect, test } from "vitest";
import type { BlockState } from "../defs/shared";
import { block, buildWorkspaceJson, math, v, type InputValue } from "../programs";
import { compileWorkspaceJson } from "../registry";
import { Names, wrap } from "./codegen";

describe("Names", () => {
  const names = (reserved = "") => new Names(reserved);

  test("gives the same name back for the same variable, ignoring case", () => {
    const n = names();
    expect(n.getName("Count", "VARIABLE")).toBe("Count");
    expect(n.getName("count", "VARIABLE")).toBe("Count");
    expect(n.getName("COUNT", "VARIABLE")).toBe("Count");
  });

  test("keeps names that only match after sanitizing apart", () => {
    const n = names();
    expect(n.getName("a b", "VARIABLE")).toBe("a_b");
    expect(n.getName("a_b", "VARIABLE")).toBe("a_b2");
    expect(n.getName("a-b", "VARIABLE")).toBe("a_b3");
  });

  test("steps past reserved words", () => {
    const n = names("class,class2,delete");
    expect(n.getName("class", "VARIABLE")).toBe("class3");
    expect(n.getName("delete", "VARIABLE")).toBe("delete2");
  });

  test("spaces become underscores and other characters are encoded to word characters", () => {
    const n = names();
    expect(n.safeName("my var")).toBe("my_var");
    expect(n.safeName("price$")).toBe("price_");
    expect(n.safeName("é")).toMatch(/^\w+$/);
  });

  test("prefixes names that start with a digit and names empty ones", () => {
    const n = names();
    expect(n.safeName("9lives")).toBe("my_9lives");
    expect(n.safeName("")).toBe("unnamed");
  });

  test("reset forgets handed-out names", () => {
    const n = names();
    n.getName("x", "VARIABLE");
    n.reset();
    expect(n.getName("y_", "VARIABLE")).toBe("y_");
    expect(n.getDistinctName("x")).toBe("x");
  });

  test("distinct names never repeat, even for the same input", () => {
    const n = names();
    expect([n.getDistinctName("f"), n.getDistinctName("f"), n.getDistinctName("f")]).toEqual(["f", "f2", "f3"]);
  });

  test("variable and function names share one namespace", () => {
    const n = names();
    expect(n.getName("go", "VARIABLE")).toBe("go");
    expect(n.getName("go", "PROCEDURE")).toBe("go2");
  });
});

describe("wrap", () => {
  const lines = (s: string) => s.split("\n");

  test("leaves text within the limit untouched", () => {
    expect(wrap("short comment", 57)).toBe("short comment");
  });

  test("breaks long text at word boundaries within the limit", () => {
    const text = "this comment is long enough that it has to be split across several lines of code";
    const out = wrap(text, 30);
    expect(lines(out).length).toBeGreaterThan(1);
    for (const l of lines(out)) expect(l.length).toBeLessThanOrEqual(30);
    expect(out.replace(/\n/g, " ")).toBe(text);
  });

  test("never splits a word that is longer than the limit", () => {
    const long = "x".repeat(40);
    const out = wrap(`before ${long} after`, 20);
    expect(out).toContain(long);
  });

  test("wraps each existing line on its own", () => {
    expect(wrap("one\ntwo", 57)).toBe("one\ntwo");
    const out = wrap("a few words here\nand a few more words over there", 12);
    expect(lines(out).length).toBeGreaterThan(2);
    expect(out.split("\n")[0]).toMatch(/^a few/);
  });

  test("does not lose or reorder words", () => {
    const text = "the quick brown fox jumps over the lazy dog. then it runs away, quickly!";
    expect(wrap(text, 25).split(/\s+/)).toEqual(text.split(/\s+/));
  });
});

function sizeExpr(size: InputValue) {
  const code = compileWorkspaceJson(buildWorkspaceJson({ draw: [block("shape_circle", {}, { X: 0, Y: 0, SIZE: size })] }));
  return /circle\(0, 0, (.*)\);/.exec(code)![1];
}

describe("operator precedence in compiled code", () => {
  test("adds no parentheses when a tighter operator sits inside a looser one", () => {
    expect(sizeExpr(math("ADD", 1, math("MULTIPLY", 2, 3)))).toBe("1 + 2 * 3");
  });

  test("parenthesizes a looser operator inside a tighter one", () => {
    expect(sizeExpr(math("MULTIPLY", math("ADD", 1, 2), 3))).toBe("(1 + 2) * 3");
    expect(sizeExpr(math("MULTIPLY", 3, math("MINUS", 5, 2)))).toBe("3 * (5 - 2)");
  });

  test("keeps the grouping when dividing by a product", () => {
    expect(sizeExpr(math("DIVIDE", 8, math("MULTIPLY", 2, 2)))).toBe("8 / (2 * 2)");
  });

  test("chains the same additive operator without parentheses", () => {
    expect(sizeExpr(math("ADD", math("ADD", 1, 2), 3))).toBe("1 + 2 + 3");
  });

  test("keeps the grouping when subtracting a difference", () => {
    expect(sizeExpr(math("MINUS", 10, math("MINUS", 4, 3)))).toBe("10 - (4 - 3)");
  });

  test("writes powers as Math.pow so they need no parentheses", () => {
    expect(sizeExpr(math("MULTIPLY", 2, math("POWER", math("ADD", 1, 2), 2)))).toBe("2 * Math.pow(1 + 2, 2)");
  });

  test("fills empty operands with zero", () => {
    expect(sizeExpr(block("math_arithmetic", { OP: "ADD" }, { A: 4 }))).toBe("4 + 0");
  });

  test("keeps a negative number's sign when it is multiplied", () => {
    expect(sizeExpr(math("MULTIPLY", -2, 3))).toBe("-2 * 3");
  });

  test("parenthesizes an or inside an and but not the reverse", () => {
    const t = block("logic_boolean", { BOOL: "TRUE" });
    const f = block("logic_boolean", { BOOL: "FALSE" });
    const cond = (op: "AND" | "OR", inner: "AND" | "OR") =>
      compileWorkspaceJson(
        buildWorkspaceJson({
          draw: [block("controls_if", {}, { IF0: block("logic_operation", { OP: op }, { A: block("logic_operation", { OP: inner }, { A: t, B: f }), B: t }), DO0: [block("color_no_fill")] })],
        }),
      );
    expect(cond("AND", "OR")).toContain("if ((true || false) && true)");
    expect(cond("OR", "AND")).toContain("if (true && false || true)");
  });

  test("parenthesizes a logical operation inside a negation", () => {
    const code = compileWorkspaceJson(
      buildWorkspaceJson({
        draw: [
          block("controls_if", {}, {
            IF0: block("logic_negate", {}, { BOOL: block("logic_operation", { OP: "AND" }, { A: block("logic_boolean", { BOOL: "TRUE" }), B: block("logic_boolean", { BOOL: "FALSE" }) }) }),
            DO0: [block("color_no_fill")],
          }),
        ],
      }),
    );
    expect(code).toContain("if (!(true && false))");
  });
});

describe("variable names in compiled code", () => {
  const compileSet = (name: string) =>
    compileWorkspaceJson(buildWorkspaceJson({ draw: [block("variables_set", { VAR: name }, { VALUE: 1 }), block("shape_circle", {}, { X: v(name), Y: 0, SIZE: 1 })] }));

  test("avoids JavaScript reserved words", () => {
    const code = compileSet("class");
    expect(code).toContain("class2 = 1;");
    expect(code).toContain("circle(class2, 0, 1);");
  });

  test("avoids names of JavaScript globals", () => {
    expect(compileSet("Math")).toContain("Math2 = 1;");
  });

  test("turns names with spaces into valid identifiers", () => {
    expect(compileSet("my var")).toContain("my_var = 1;");
  });

  test("declares each variable once at the top", () => {
    const code = compileWorkspaceJson(
      buildWorkspaceJson({ draw: [block("variables_set", { VAR: "a" }, { VALUE: 1 }), block("variables_set", { VAR: "a" }, { VALUE: 2 })] }),
    );
    expect(code.match(/let a;/g)).toHaveLength(1);
  });
});

describe("loop variables in compiled code", () => {
  const grid = (...DO: BlockState[]) => compileWorkspaceJson(buildWorkspaceJson({ draw: [block("repeat_grid", { X: "x", Y: "y", SIZE: "cell", I: "i" }, { COLS: 2, ROWS: 2, DO })] }));

  test("declares only the ones the blocks inside read", () => {
    const code = grid(block("shape_circle", {}, { X: v("x"), Y: 0, SIZE: 1 }));
    expect(code).toContain("let x = ");
    expect(code).not.toContain("let cell = ");
  });

  test("counts code typed into a block as reading them, but not a longer name", () => {
    const code = grid(block("code_line", { CODE: "circle(x, 0, cell);" }), block("code_line", { CODE: "let index = 0;" }));
    expect(code).toContain("let x = ");
    expect(code).toContain("let cell = ");
    expect(code).not.toContain("let i = ");
  });
});
