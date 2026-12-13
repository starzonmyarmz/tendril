import type { FieldKind } from "../../data/schema";
import { clamp } from "../../lib/math";

/** Editable values on a block. Values are stored the way blocks.json saves them. */
export type FieldSpec =
  | { kind: "text"; name: string; default: string; spellcheck: boolean; validate?: (v: string) => string | null }
  | { kind: "number"; name: string; default: number; min: number; max: number; precision: number }
  | { kind: "dropdown"; name: string; default: string; options: Array<[string, string]> }
  | { kind: "checkbox"; name: string; default: "TRUE" | "FALSE" }
  | { kind: "swatch"; name: string; default: string }
  | { kind: "variable"; name: string; default: string }
  | { kind: "knob"; name: string; default: string }
  /** A column of the sketch's data. `prefers` lists the kinds of column to start on, best first. */
  | { kind: "column"; name: string; default: string; prefers: FieldKind[] };

type RawArg = Record<string, unknown> & { type: string; name?: string };

const HEX = /^#[0-9a-f]{6}$/i;

export function normalizeHex(v: unknown): string | null {
  let s = String(v ?? "")
    .trim()
    .toLowerCase();
  if (!s.startsWith("#")) s = `#${s}`;
  if (/^#[0-9a-f]{3}$/.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return HEX.test(s) ? s : null;
}

/** Reads a field argument from a block definition (Blockly's JSON format). Null for non-field args. */
export function parseField(arg: RawArg): FieldSpec | null {
  const name = arg.name ?? "";
  switch (arg.type) {
    case "field_input":
      return {
        kind: "text",
        name,
        default: String(arg.text ?? ""),
        spellcheck: arg.spellcheck !== false,
        validate: arg.validate as ((v: string) => string | null) | undefined,
      };
    case "field_number":
      return {
        kind: "number",
        name,
        default: Number(arg.value ?? 0),
        min: typeof arg.min === "number" ? arg.min : -Infinity,
        max: typeof arg.max === "number" ? arg.max : Infinity,
        precision: typeof arg.precision === "number" ? arg.precision : 0,
      };
    case "field_dropdown": {
      const options = (arg.options as Array<[string, string]>) ?? [];
      return { kind: "dropdown", name, default: options[0]?.[1] ?? "", options };
    }
    case "field_checkbox":
      return { kind: "checkbox", name, default: arg.checked === true || arg.checked === "TRUE" ? "TRUE" : "FALSE" };
    case "field_swatch":
      return { kind: "swatch", name, default: normalizeHex(arg.color) ?? "#1a1917" };
    case "field_variable":
      return { kind: "variable", name, default: String(arg.variable ?? "item") };
    case "field_knob":
      return { kind: "knob", name, default: String(arg.knob ?? "") };
    case "field_column":
      return { kind: "column", name, default: String(arg.column ?? ""), prefers: (arg.prefers as FieldKind[]) ?? [] };
    default:
      return null;
  }
}

function decimalPlaces(precision: number) {
  if (!precision) return null;
  const s = String(precision);
  return s.includes(".") ? s.split(".")[1].length : 0;
}

const MAX_PLACES = 10;

/** How many decimal places a typed number has. */
export function placesIn(text: string) {
  return Math.min(/\.(\d+)\s*$/.exec(text)?.[1].length ?? 0, MAX_PLACES);
}

/** Moves a number by `steps` of its last decimal place: 0.3 steps by 0.1, 24 by 1. */
export function stepNumber(value: number, steps: number, places: number) {
  return Number((value + steps * 10 ** -places).toFixed(places));
}

/** Normalizes a value for a field the way the editor stores it, or null when the field rejects it. */
export function validateField(spec: FieldSpec, raw: unknown): unknown {
  switch (spec.kind) {
    case "text": {
      const s = String(raw ?? "");
      return spec.validate ? spec.validate(s) : s;
    }
    case "number": {
      if (raw === null || raw === undefined) return null;
      const s = `${raw}`.replace(/O/gi, "0").replace(/,/g, "").replace(/infinity/i, "Infinity");
      let n = Number(s || 0);
      if (Number.isNaN(n)) return null;
      n = clamp(n, spec.min, spec.max);
      if (spec.precision && Number.isFinite(n)) n = Math.round(n / spec.precision) * spec.precision;
      const places = decimalPlaces(spec.precision);
      if (places !== null) n = Number(n.toFixed(places));
      return n;
    }
    case "column":
      return String(raw ?? "");
    case "dropdown":
      return spec.options.some((o) => o[1] === raw) ? raw : null;
    case "checkbox":
      if (raw === true || raw === "TRUE") return "TRUE";
      if (raw === false || raw === "FALSE") return "FALSE";
      return null;
    case "swatch":
      return normalizeHex(raw);
    case "variable": {
      const s = String(raw ?? "").trim();
      return s ? s : null;
    }
    case "knob":
      return typeof raw === "string" && /^[A-Za-z_$][\w$]*$/.test(raw) ? raw : null;
  }
}

export function defaultValue(spec: FieldSpec): unknown {
  return spec.default;
}
