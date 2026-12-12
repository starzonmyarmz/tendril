import type { KnobSpec } from "../../runtime/tendril.d.ts";
import { clamp } from "./math";

export type NumericSpec = Extract<KnobSpec, { type: "range" | "int" }>;

/** Moves a number into a knob's range, whole for an int knob. `step` also snaps it to the knob's step. */
export function fitToKnob(spec: NumericSpec, value: number, { step = false } = {}) {
  const clamped = clamp(value, spec.min, spec.max);
  if (spec.type === "int") return Math.round(clamped);
  if (!step || !(spec.step > 0)) return clamped;
  const snapped = Math.round((clamped - spec.min) / spec.step) * spec.step + spec.min;
  return Number(Math.min(spec.max, snapped).toFixed(10));
}
