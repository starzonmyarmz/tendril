import type { CategoryKey } from "../theme";
import { parseField, type FieldSpec } from "./fields";

export type Check = string[] | null;

export type Part =
  | { kind: "label"; text: string }
  | { kind: "field"; field: FieldSpec }
  | { kind: "value"; name: string; check: Check }
  | { kind: "statement"; name: string };

/** What a block type looks like and how it connects. Built from Blockly-style JSON definitions. */
export interface BlockSpec {
  type: string;
  category: CategoryKey;
  /** One entry per line of the block. A statement input always sits alone on its line. */
  rows: Part[][];
  /** Present on value blocks: the types the value can be used as (null for anything). */
  output?: Check;
  previous: boolean;
  next: boolean;
  tooltip?: string;
  /** For blocks whose inputs depend on saved state (like if / else if / else). */
  rowsFor?: (extra: Record<string, unknown>) => Part[][];
  defaultExtra?: () => Record<string, unknown>;
  /** Its inputs are a list of any length, named by `listInput`, with an empty one at the end. */
  grows?: boolean;
}

export type BlockDef = { type: string } & Record<string, unknown>;

const STYLE_CATEGORY: Record<string, CategoryKey> = {
  logic_blocks: "math",
  math_blocks: "math",
  loop_blocks: "repeat",
  variable_blocks: "math",
};

function categoryOfStyle(style: unknown): CategoryKey {
  const s = String(style ?? "");
  if (s.startsWith("tendril_")) return s.slice("tendril_".length) as CategoryKey;
  return STYLE_CATEGORY[s] ?? "math";
}

export function toCheck(check: unknown): Check {
  if (check === null || check === undefined) return null;
  return Array.isArray(check) ? check.map(String) : [String(check)];
}

/** Turns one message/args pair into parts. */
export function parseMessage(message: string, args: Array<Record<string, unknown> & { type: string }>): Part[] {
  const parts: Part[] = [];
  const tokens = message.split(/(%\d+)/);
  for (const token of tokens) {
    const m = /^%(\d+)$/.exec(token);
    if (!m) {
      const text = token.trim();
      if (text) parts.push({ kind: "label", text });
      continue;
    }
    const arg = args[Number(m[1]) - 1];
    if (!arg) continue;
    if (arg.type === "input_value") parts.push({ kind: "value", name: String(arg.name), check: toCheck(arg.check) });
    else if (arg.type === "input_statement") parts.push({ kind: "statement", name: String(arg.name) });
    else if (arg.type === "input_dummy" || arg.type === "input_end_row") continue;
    else if (arg.type === "field_label" || arg.type === "field_label_serializable") {
      const text = String(arg.text ?? "").trim();
      if (text) parts.push({ kind: "label", text });
    } else {
      const field = parseField(arg);
      if (field) parts.push({ kind: "field", field });
    }
  }
  return parts;
}

/** Splits parts so every statement input gets its own row. */
function splitRows(parts: Part[]): Part[][] {
  const rows: Part[][] = [];
  let cur: Part[] = [];
  for (const p of parts) {
    if (p.kind === "statement") {
      if (cur.length) rows.push(cur);
      rows.push([p]);
      cur = [];
    } else cur.push(p);
  }
  if (cur.length) rows.push(cur);
  return rows;
}

/** The name of a growing block's input: A to Z, then AA, AB and so on. */
export function listInput(i: number): string {
  return (i < 26 ? "" : listInput(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
}

/** Puts the names of a growing block's inputs in list order. */
export const byListInput = (a: string, b: string) => a.length - b.length || (a < b ? -1 : 1);

/** The rows of a block whose last part is an input that repeats, `extra.count` times and once more, empty. */
function growingRows(row: Part[]) {
  const last = row.at(-1);
  if (last?.kind !== "value") throw new Error("A growing block has to end with a value input.");
  return (extra: Record<string, unknown>) => [[...row.slice(0, -1), ...Array.from({ length: (Number(extra.count) || 0) + 1 }, (_, i) => ({ ...last, name: listInput(i) }))]];
}

export function parseDef(def: BlockDef): BlockSpec {
  const rows: Part[][] = [];
  for (let i = 0; `message${i}` in def; i++) {
    const parts = parseMessage(String(def[`message${i}`]), (def[`args${i}`] as Array<Record<string, unknown> & { type: string }>) ?? []);
    rows.push(...splitRows(parts));
  }
  return {
    type: def.type,
    category: categoryOfStyle(def.style),
    rows,
    output: "output" in def ? toCheck(def.output) : undefined,
    previous: "previousStatement" in def,
    next: "nextStatement" in def,
    tooltip: typeof def.tooltip === "string" ? def.tooltip : undefined,
    ...(def.grows ? { grows: true, rowsFor: growingRows(rows[0]) } : {}),
  };
}

const SPECS = new Map<string, BlockSpec>();

export function defineSpec(spec: BlockSpec) {
  SPECS.set(spec.type, spec);
}

export function defineBlocks(defs: BlockDef[]) {
  for (const d of defs) defineSpec(parseDef(d));
}

export function getSpec(type: string): BlockSpec | undefined {
  return SPECS.get(type);
}

export function allSpecs() {
  return [...SPECS.values()];
}

export function rowsOf(spec: BlockSpec, extra: Record<string, unknown>) {
  return spec.rowsFor ? spec.rowsFor(extra) : spec.rows;
}

export function partsOf(spec: BlockSpec, extra: Record<string, unknown>) {
  return rowsOf(spec, extra).flat();
}

export function fieldSpecs(spec: BlockSpec, extra: Record<string, unknown> = {}): FieldSpec[] {
  return partsOf(spec, extra).flatMap((p) => (p.kind === "field" ? [p.field] : []));
}

export function inputParts(spec: BlockSpec, extra: Record<string, unknown> = {}) {
  return partsOf(spec, extra).filter((p): p is Extract<Part, { kind: "value" | "statement" }> => p.kind === "value" || p.kind === "statement");
}
