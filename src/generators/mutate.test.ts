import { describe, expect, test } from "vitest";
import type { ParamSchema } from "../../runtime/tendril.d.ts";
import { harmonize, mutateValues, shuffle } from "./mutate";

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32;
    return s / 2 ** 32;
  };
}

const schema: ParamSchema = {
  size: { type: "range", min: 0, max: 1, step: 0.05, value: 0.5, label: "Size" },
  count: { type: "int", min: 1, max: 10, step: 1, value: 5, label: "Count" },
  mode: { type: "choice", options: ["a", "b", "c"], value: "a", label: "Mode" },
};

describe("mutateValues", () => {
  test("keeps numbers in range and on their step", () => {
    const rng = seeded(1);
    for (let i = 0; i < 200; i++) {
      const out = mutateValues(schema, { size: 0.95, count: 10 }, 0.5, rng);
      expect(out.size).toBeGreaterThanOrEqual(0);
      expect(out.size).toBeLessThanOrEqual(1);
      expect(Math.round((out.size as number) / 0.05) * 0.05).toBeCloseTo(out.size as number, 10);
      expect(Number.isInteger(out.count)).toBe(true);
      expect(out.count).toBeGreaterThanOrEqual(1);
      expect(out.count).toBeLessThanOrEqual(10);
      expect(["a", "b", "c"]).toContain(out.mode);
    }
  });

  test("falls back to the schema default for missing values", () => {
    expect(mutateValues(schema, {}, 0, seeded(2))).toEqual({ size: 0.5, count: 5, mode: "a" });
  });
});

describe("shuffle", () => {
  test("returns a reordered copy with the same items", () => {
    const items = [1, 2, 3, 4, 5];
    const out = shuffle(items, seeded(3));
    expect(items).toEqual([1, 2, 3, 4, 5]);
    expect([...out].sort()).toEqual(items);
  });
});

describe("harmonize", () => {
  test("builds the requested number of hex colors around the base", () => {
    const out = harmonize("#2a9d8f", 9);
    expect(out).toHaveLength(9);
    expect(out[1]).toBe("#2a9d8f");
    for (const c of out) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });

  test("gives at least two colors", () => {
    expect(harmonize("#888", 1)).toHaveLength(2);
  });
});
