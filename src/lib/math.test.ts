import { describe, expect, test } from "vitest";
import { clamp, shuffle } from "./math";

describe("clamp", () => {
  test.each([
    [-1, 0],
    [0.5, 0.5],
    [2, 1],
  ])("keeps %d between 0 and 1", (value, expected) => {
    expect(clamp(value, 0, 1)).toBe(expected);
  });
});

describe("shuffle", () => {
  test("returns a reordered copy with the same items", () => {
    const items = [1, 2, 3, 4, 5];
    const out = shuffle(items, () => 0);
    expect(items).toEqual([1, 2, 3, 4, 5]);
    expect(out).toEqual([2, 3, 4, 5, 1]);
  });
});
