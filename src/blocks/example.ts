import { formatNum, sampleText } from "../data/format";
import type { LoadedData } from "../data/schema";
import type { Block } from "./engine/model";

type Records = LoadedData["records"];

/** What the blocks are worked out with: one row of the data, the canvas size and the knobs. */
export interface ExampleScope {
  records: Records;
  row: number;
  width: number;
  height: number;
  knobs: Record<string, unknown>;
}

const DAY = 86400000;

const groupsRead = new WeakMap<Records, Map<string, Map<string, number>>>();

function groupNumber(records: Records, column: string, value: unknown) {
  if (!groupsRead.has(records)) groupsRead.set(records, new Map());
  const byColumn = groupsRead.get(records)!;
  if (!byColumn.has(column)) byColumn.set(column, new Map([...new Set(records.map((r) => String(r[column])))].map((v, i) => [v, i])));
  return byColumn.get(column)!.get(String(value)) ?? 0;
}

/** What each block that reads a column makes of its value, as its code does. */
const COLUMN_READERS: Record<string, (value: unknown, column: string, records: Records) => unknown> = {
  data_field: (value) => value,
  data_days: (value) => Date.parse(String(value)) / DAY,
  data_category: (value, column, records) => groupNumber(records, column, value),
  data_list_length: (value) => (Array.isArray(value) ? value.length : 0),
};

const ARITHMETIC: Record<string, (a: number, b: number) => number> = {
  ADD: (a, b) => a + b,
  MINUS: (a, b) => a - b,
  MULTIPLY: (a, b) => a * b,
  DIVIDE: (a, b) => a / b,
  POWER: (a, b) => a ** b,
};

const SINGLE: Record<string, (n: number) => number> = {
  ROOT: Math.sqrt,
  ABS: Math.abs,
  NEG: (n) => -n,
  ROUND: Math.round,
  ROUNDUP: Math.ceil,
  ROUNDDOWN: Math.floor,
};

/** Whether the variable `block` reads is the row or the row's number in the loop around it. Null when it's neither, or something changes it. */
function loopPart(block: Block, name: string): "row" | "number" | null {
  const changed = block.workspace.getAllBlocks().some((b) => (b.type === "variables_set" || b.type === "math_change") && b.getFieldValue("VAR") === name);
  if (changed) return null;
  for (let b = block.getSurroundParent(); b; b = b.getSurroundParent()) {
    const field = b.fieldSpecs().find((f) => f.kind === "variable" && b.getFieldValue(f.name) === name);
    if (!field) continue;
    if (b.type !== "data_each_row" && b.type !== "data_each_row_numbered") return null;
    return field.name === "ROW" ? "row" : "number";
  }
  return null;
}

/** What a value block gives for one row. Undefined when that can't be told without running the sketch. */
function valueOf(block: Block | null, scope: ExampleScope): unknown {
  if (!block) return undefined;
  const field = (name: string) => String(block.getFieldValue(name));
  const input = (name: string) => valueOf(block.getInputTargetBlock(name), scope);
  const numbers = <T>(names: string[], work: (...n: number[]) => T) => {
    const values = names.map((name) => input(name) ?? undefined);
    return values.every((v) => typeof v === "number") ? work(...values) : undefined;
  };
  const read = COLUMN_READERS[block.type];
  if (read) {
    const row = input("ROW");
    if (!row || typeof row !== "object") return undefined;
    const value = (row as Records[number])[field("FIELD")];
    return value === undefined ? undefined : read(value, field("FIELD"), scope.records);
  }
  switch (block.type) {
    case "math_number":
      return Number(block.getFieldValue("NUM"));
    case "math_arithmetic":
      return numbers(["A", "B"], ARITHMETIC[field("OP")]);
    case "math_single":
    case "math_round": {
      const work = SINGLE[field("OP")];
      return work && numbers(["NUM"], work);
    }
    case "math_modulo":
      return numbers(["DIVIDEND", "DIVISOR"], (a, b) => a % b);
    case "math_constrain":
      return numbers(["VALUE", "LOW", "HIGH"], (v, low, high) => Math.min(Math.max(v, low), high));
    case "canvas_value": {
      const { width, height } = scope;
      const size = { width, height, cx: width / 2, cy: height / 2 }[field("WHICH")];
      return size || undefined;
    }
    case "knob_get":
      return scope.knobs[field("NAME")];
    case "variables_get": {
      const part = scope.records[scope.row] && loopPart(block, field("VAR"));
      if (!part) return undefined;
      return part === "row" ? scope.records[scope.row] : scope.row;
    }
    case "data_count":
      return scope.records.length;
    case "data_map":
      return numbers(["V", "A", "B", "C", "D"], scaled);
    default:
      return undefined;
  }
}

/** p5's `map()`. */
const scaled = (v: number, a: number, b: number, c: number, d: number) => ((v - a) / (b - a)) * (d - c) + c;

/** What a scale block does to one row's value, like `-0.4 → 803.7`. Null when that can't be told without running the sketch. */
export function scaleExample(scale: Block, scope: ExampleScope): string | null {
  const value = valueOf(scale.getInputTargetBlock("V"), scope);
  const range = ["A", "B", "C", "D"].map((name) => valueOf(scale.getInputTargetBlock(name), scope));
  if (value === undefined || (value && typeof value === "object") || !range.every((n) => typeof n === "number")) return null;
  const [a, b, c, d] = range;
  // JavaScript counts an empty value as 0, so the sketch does too.
  const result = scaled(Number(value), a, b, c, d);
  return `${sampleText(value) || "empty"} → ${Number.isFinite(result) ? formatNum(result) : "not a number"}`;
}
