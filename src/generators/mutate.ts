import type { KnobSchema, KnobValues } from "../../runtime/tendril.d.ts";
import { actions, currentKnobs, getState } from "../state/store";
import { fitToKnob } from "../lib/fitToKnob";
import { shuffle } from "../lib/math";
import { newSeed } from "../lib/sketchFormat";

export const WILD_STRENGTH = 0.5;

export const mutateSettings = { strength: 0.1 };

/** Whether a mutation can change any knob. Colors are left as picked, so they don't count. */
export function canMutate(schema: KnobSchema, values: KnobValues = {}): boolean {
  return Object.entries(schema).some(([key, spec]) => {
    if (spec.type === "range" || spec.type === "int") return fitToKnob(spec, spec.min, { step: true }) !== fitToKnob(spec, spec.max, { step: true });
    if (spec.type === "choice") return new Set(spec.options).size > 1;
    if (spec.type === "palette") return new Set((values[key] ?? spec.value) as string[]).size > 1;
    return spec.type === "bool";
  });
}

/** Nudge every knob by up to `strength` of its range (0.1 = ±10%). */
export function mutateValues(schema: KnobSchema, values: KnobValues, strength: number, rng: () => number = Math.random): KnobValues {
  const out: KnobValues = {};
  const flip = Math.min(0.6, strength * 0.8);
  for (const [key, spec] of Object.entries(schema)) {
    const v = values[key] ?? spec.value;
    if (spec.type === "range" || spec.type === "int") {
      const span = spec.max - spec.min;
      let next = Number(v) + (rng() * 2 - 1) * strength * span;
      if (spec.type === "int" && Math.round(next) === Number(v) && rng() < strength * 4) next += rng() < 0.5 ? -1 : 1;
      out[key] = fitToKnob(spec, next, { step: true });
    } else if (spec.type === "bool") {
      out[key] = rng() < flip * 0.5 ? !v : v;
    } else if (spec.type === "choice") {
      out[key] = rng() < flip * 0.5 ? spec.options[Math.floor(rng() * spec.options.length)] : v;
    } else if (spec.type === "palette") {
      out[key] = rng() < flip * 0.5 ? shuffle(v as string[], rng) : v;
    } else {
      out[key] = v;
    }
  }
  return out;
}

export function mutateCurrent(wild = false) {
  const s = getState();
  if (!s.current) return;
  const strength = wild ? WILD_STRENGTH : mutateSettings.strength;
  actions.setKnobs(mutateValues(s.schema, currentKnobs(), strength));
  if (wild) actions.setSeed(newSeed(), { record: false });
  actions.recordHistory();
}
