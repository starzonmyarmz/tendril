import { describe, expect, test } from "vitest";
import type { KnobSchema } from "../../runtime/tendril.d.ts";
import { canMutate, mutateValues } from "./mutate";

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32;
    return s / 2 ** 32;
  };
}

const schema: KnobSchema = {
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

describe("canMutate", () => {
  const paper: KnobSchema = { paper: { type: "color", value: "#ffffff", label: "Paper" } };
  const palette: KnobSchema = { palette: { type: "palette", value: ["#111111", "#222222"], label: "Palette" } };

  test("needs a knob that mutations change", () => {
    expect(canMutate({})).toBe(false);
    expect(canMutate(paper)).toBe(false);
    expect(canMutate({ ...paper, ...schema })).toBe(true);
    expect(canMutate({ on: { type: "bool", value: false, label: "On" } })).toBe(true);
  });

  test("ignores knobs with only one possible value", () => {
    expect(canMutate({ size: { type: "range", min: 5, max: 5, step: 1, value: 5, label: "Size" } })).toBe(false);
    expect(canMutate({ size: { type: "range", min: 0, max: 1, step: 5, value: 0, label: "Size" } })).toBe(false);
    expect(canMutate({ mode: { type: "choice", options: ["a"], value: "a", label: "Mode" } })).toBe(false);
  });

  test("goes by the palette's current colors", () => {
    expect(canMutate(palette)).toBe(true);
    expect(canMutate(palette, { palette: ["#111111", "#111111"] })).toBe(false);
  });
});
