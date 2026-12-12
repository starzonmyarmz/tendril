import { describe, expect, test } from "vitest";
import { fitToKnob, type NumericSpec } from "./fitToKnob";

const range: NumericSpec = { type: "range", min: 0.1, max: 1, step: 0.2, value: 0.5, label: "Size" };
const int: NumericSpec = { type: "int", min: 1, max: 10, step: 1, value: 5, label: "Count" };

describe("fitToKnob", () => {
  test("keeps a number in the knob's range", () => {
    expect(fitToKnob(range, -3)).toBe(0.1);
    expect(fitToKnob(range, 3)).toBe(1);
  });

  test("rounds for an int knob", () => {
    expect(fitToKnob(int, 4.6)).toBe(5);
  });

  test("leaves a number between steps alone unless asked to snap it", () => {
    expect(fitToKnob(range, 0.37)).toBe(0.37);
    expect(fitToKnob(range, 0.37, { step: true })).toBe(0.3);
  });

  test("snapping never goes past the knob's max", () => {
    expect(fitToKnob(range, 1, { step: true })).toBe(1);
  });

  test("a knob without a step isn't snapped", () => {
    expect(fitToKnob({ ...range, step: 0 }, 0.37, { step: true })).toBe(0.37);
  });
});
