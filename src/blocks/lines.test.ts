import { describe, expect, test } from "vitest";
import { alignLines, remapLines } from "./lines";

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
