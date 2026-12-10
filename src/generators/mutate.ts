import type { KnobSchema, KnobSpec, KnobValues } from "../../runtime/tendril.d.ts";
import { actions, currentKnobs, getState } from "../state/store";
import { newSeed } from "../lib/sketchFormat";

export const WILD_STRENGTH = 0.5;

export const mutateSettings = { strength: 0.1 };

function snapNumber(spec: Extract<KnobSpec, { type: "range" | "int" }>, v: number) {
  const clamped = Math.min(spec.max, Math.max(spec.min, v));
  if (spec.type === "int") return Math.round(clamped);
  if (!(spec.step > 0)) return clamped;
  const snapped = Math.round((clamped - spec.min) / spec.step) * spec.step + spec.min;
  return Number(Math.min(spec.max, snapped).toFixed(10));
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
      out[key] = snapNumber(spec, next);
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

export function keepAsPreset() {
  const cur = getState().current;
  if (!cur) return;
  const names = new Set((cur.meta.presets || []).map((p) => p.name));
  let n = names.size + 1;
  while (names.has(`Preset ${n}`)) n++;
  actions.savePreset(`Preset ${n}`);
}

export function shuffle<T>(a: T[], rng: () => number = Math.random) {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}
