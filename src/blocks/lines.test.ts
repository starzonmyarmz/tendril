import { describe, expect, test } from "vitest";
import { alignLines, remapLines, rewriteLines } from "./lines";

describe("alignLines", () => {
  test("pairs lines that differ only in whitespace", () => {
    expect(alignLines(["a(1, 2);", "b();"], ["a(1,2);", "  b();"])).toEqual([0, 1]);
  });

  test("skips lines only one side has", () => {
    expect(alignLines(["a();", "b();", "c();"], ["a();", "", "c();", "d();"])).toEqual([0, -1, 2]);
  });

  test("keeps the pairs in order", () => {
    expect(alignLines(["a();", "b();"], ["b();", "a();"])).toEqual([-1, 0]);
  });
});

describe("remapLines", () => {
  const compiled = "function draw() {\n  circle(1, 2, 3);\n}\n";
  const written = "// hi\nfunction draw() {\n\n  circle(1,2,3);\n}\n";

  test("leaves ranges alone when the code is the same", () => {
    const lines = { a: [[0, 2]] as Array<[number, number]> };
    expect(remapLines(lines, compiled, compiled)).toBe(lines);
  });

  test("moves ranges onto the lines as written", () => {
    expect(remapLines({ hat: [[0, 2]], c: [[1, 1]] }, compiled, written)).toEqual({ hat: [[1, 4]], c: [[3, 3]] });
  });

  test("drops blocks whose lines aren't there", () => {
    expect(remapLines({ c: [[1, 1]] }, compiled, "function draw() {\n}\n")).toEqual({});
  });
});

describe("rewriteLines", () => {
  const before = "function draw() {\n  background(20);\n  // the dot\n  circle(1, 2, 3);\n}\n";
  const written = "function draw() {\n  background( 20 );\n\n  // the dot\n  circle(1,2,3);\n}\n";

  test("changes only the lines that changed, keeping the rest as written", () => {
    const after = before.replace("circle(1, 2, 3)", "circle(1, 2, 9)");
    expect(rewriteLines(written, before, after)).toBe("function draw() {\n  background( 20 );\n\n  // the dot\n  circle(1, 2, 9);\n}\n");
  });

  test("adds new lines where the blocks put them", () => {
    const after = before.replace("  background(20);\n", "  background(20);\n  noStroke();\n");
    expect(rewriteLines(written, before, after)).toBe("function draw() {\n  background( 20 );\n  noStroke();\n\n  // the dot\n  circle(1,2,3);\n}\n");
  });

  test("drops removed lines", () => {
    const after = before.replace("  background(20);\n", "");
    expect(rewriteLines(written, before, after)).toBe("function draw() {\n\n  // the dot\n  circle(1,2,3);\n}\n");
  });

  test("uses the blocks' code when merging would change what runs", () => {
    const split = "function draw() {\n  background(20);\n  circle(1,\n    2, 3);\n}\n";
    const after = before.replace("background(20)", "background(30)");
    expect(rewriteLines(split, before, after)).toBe(after);
  });

  test("uses the blocks' code when the code was theirs anyway", () => {
    const after = before.replace("20", "30");
    expect(rewriteLines(before, before, after)).toBe(after);
  });
});
