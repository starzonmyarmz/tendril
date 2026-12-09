import type { ParamSchema, ParamSpec, ParamValues } from "../../runtime/tendril.d.ts";
import { actions, currentParams, getState } from "../state/store";
import { newSeed } from "../lib/sketchFormat";

export const WILD_STRENGTH = 0.5;

export const mutateSettings = { strength: 0.1 };

function snapNumber(spec: Extract<ParamSpec, { type: "range" | "int" }>, v: number) {
  const clamped = Math.min(spec.max, Math.max(spec.min, v));
  if (spec.type === "int") return Math.round(clamped);
  if (!(spec.step > 0)) return clamped;
  const snapped = Math.round((clamped - spec.min) / spec.step) * spec.step + spec.min;
  return Number(Math.min(spec.max, snapped).toFixed(10));
}

/** Nudge every parameter by up to `strength` of its range (0.1 = ±10%). */
export function mutateValues(schema: ParamSchema, values: ParamValues, strength: number, rng: () => number = Math.random): ParamValues {
  const out: ParamValues = {};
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
  actions.setParams(mutateValues(s.schema, currentParams(), strength));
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

function hexToHsl(hex: string): [number, number, number] {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let hue = 0;
  if (max === r) hue = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  return [hue * 60, s, l];
}

function hslToHex(h: number, s: number, l: number) {
  const hue = (((h % 360) + 360) % 360) / 360;
  const sat = Math.min(1, Math.max(0, s));
  const lig = Math.min(1, Math.max(0, l));
  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
  const p = 2 * lig - q;
  const channel = (t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  const toHex = (v: number) => Math.round(v * 255).toString(16).padStart(2, "0");
  if (sat === 0) return `#${toHex(lig)}${toHex(lig)}${toHex(lig)}`;
  return `#${toHex(channel(hue + 1 / 3))}${toHex(channel(hue))}${toHex(channel(hue - 1 / 3))}`;
}

/** Build a calm palette around one colour: a dark anchor, the colour, neighbours, a muted accent and a light ground. */
export function harmonize(base: string, count: number): string[] {
  const [h, s, l] = hexToHsl(base);
  const ring = [
    hslToHex(h + 8, s * 0.6, 0.16),
    base,
    hslToHex(h - 28, s * 0.75, Math.min(0.75, l + 0.18)),
    hslToHex(h + 180, s * 0.45, 0.5),
    hslToHex(h + 20, s * 0.25, 0.92),
    hslToHex(h + 35, s * 0.9, Math.max(0.25, l - 0.12)),
    hslToHex(h - 60, s * 0.5, 0.65),
  ];
  const n = Math.max(2, count);
  return Array.from({ length: n }, (_, i) => ring[i % ring.length]);
}
