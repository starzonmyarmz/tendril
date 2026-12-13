import Papa from "papaparse";

export type FieldKind = "number" | "category" | "date" | "text" | "boolean" | "lat" | "lon" | "array" | "object";

export interface FieldInfo {
  name: string;
  kind: FieldKind;
  count: number;
  missing: number;
  distinct: number;
  min?: number;
  max?: number;
  mean?: number;
  minDate?: string;
  maxDate?: string;
  categories?: { value: string; count: number }[];
  sample: unknown[];
}

export interface DataSchema {
  shape: "records" | "values" | "tree" | "object";
  rows: number;
  fields: FieldInfo[];
  /** Path to the array of records inside the file, e.g. ["data", "items"]. Empty for a top-level array. */
  recordsPath: string[];
  /** For tree data: the key that holds children. */
  childrenKey?: string;
  depth?: number;
}

export interface LoadedData {
  fileName: string;
  records: Record<string, unknown>[];
  raw: unknown;
  schema: DataSchema;
}

export function parseCsv(text: string): Record<string, unknown>[] {
  // Papa Parse expects one kind of line ending, and takes the first line as the header even when it's blank.
  const fromHeader = text.replace(/\r\n?/g, "\n").replace(/^[\s,;|]*\n/, "");
  const { data, meta } = Papa.parse<Record<string, string>>(fromHeader, {
    header: true,
    newline: "\n",
    skipEmptyLines: "greedy",
    transformHeader: (h, i) => h.trim() || `column${i + 1}`,
  });
  const header = meta.fields ?? [];
  const rows = data.map((row) => header.map((h) => (Object.hasOwn(row, h) ? row[h].trim() : "")));
  const toNumber = meta.delimiter === ";" ? semicolonFileNumbers(rows.flat()) : plainNumber;
  return rows.map((row) => Object.fromEntries(row.map((v, i) => [header[i], coerce(v, toNumber)])));
}

type ToNumber = (v: string) => number | null;

const COMMA_DECIMAL = /^-?(\d+|[1-9]\d{0,2}(\.\d{3})+),\d+([eE][-+]?\d+)?$/;
const DOT_DECIMAL = /^-?(\d+|[1-9]\d{0,2}(,\d{3})+)\.\d+([eE][-+]?\d+)?$/;
const COMMA_THOUSANDS = /^-?[1-9]\d{0,2}(,\d{3})+$/;
const DOT_THOUSANDS = /^-?[1-9]\d{0,2}(\.\d{3})+$/;

function plainNumber(v: string): number | null {
  const digits = v.replace(/,/g, "");
  return /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(digits) ? Number(digits) : null;
}

function commaDecimalNumber(v: string): number | null {
  return plainNumber(v.replace(/\./g, "").replace(",", "."));
}

/** `1,200` and `1.200` can each be read two ways, so the file's unambiguous numbers decide. */
function semicolonFileNumbers(values: string[]): ToNumber {
  const commaIsDecimal = values.some((v) => COMMA_DECIMAL.test(v) && !COMMA_THOUSANDS.test(v));
  const commaIsThousands = values.some(
    (v) => (DOT_DECIMAL.test(v) && !DOT_THOUSANDS.test(v)) || (COMMA_THOUSANDS.test(v) && !COMMA_DECIMAL.test(v)),
  );
  if (commaIsThousands && !commaIsDecimal) return plainNumber;
  const dotGroups = commaIsDecimal && !commaIsThousands;
  return (v) => (COMMA_DECIMAL.test(v) || (dotGroups && DOT_THOUSANDS.test(v)) ? commaDecimalNumber(v) : plainNumber(v));
}

function coerce(v: string, toNumber: ToNumber): unknown {
  if (v === "") return null;
  if (/^(true|false)$/i.test(v)) return v.toLowerCase() === "true";
  return toNumber(v) ?? v;
}

/** Parse a JSON or CSV file into records and infer a schema. */
export function loadDataText(fileName: string, text: string): LoadedData {
  const isCsv = /\.(csv|tsv)$/i.test(fileName) || !/^\s*[[{]/.test(text);
  const raw: unknown = isCsv ? parseCsv(text) : JSON.parse(text);
  const { records, path, tree } = findRecords(raw);
  const schema = inferSchema(records, path);
  if (tree) {
    schema.shape = "tree";
    schema.childrenKey = tree.childrenKey;
    schema.depth = tree.depth;
  } else if (!records.length && raw && typeof raw === "object") {
    schema.shape = "object";
  }
  return { fileName, records, raw, schema };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/** Describes rows that need no working out, exactly as they are. Null when `rows` isn't a list of records. */
export function describeRows(fileName: string, rows: unknown): LoadedData | null {
  if (!Array.isArray(rows) || !rows.every(isPlainObject)) return null;
  return { fileName, records: rows, raw: rows, schema: inferSchema(rows, []) };
}

const CHILD_KEYS = ["children", "items", "nodes", "kids", "sub", "subcategories"];

function treeInfo(v: unknown): { childrenKey: string; depth: number } | null {
  const root = Array.isArray(v) ? v[0] : v;
  if (!isPlainObject(root)) return null;
  const key = CHILD_KEYS.find((k) => Array.isArray(root[k]) && (root[k] as unknown[]).some(isPlainObject));
  if (!key) return null;
  const depthOf = (n: unknown): number => {
    if (!isPlainObject(n) || !Array.isArray(n[key])) return 1;
    return 1 + Math.max(0, ...(n[key] as unknown[]).map(depthOf));
  };
  const depth = Array.isArray(v) ? Math.max(...v.map(depthOf)) : depthOf(v);
  return depth >= 2 ? { childrenKey: key, depth } : null;
}

function flattenTree(v: unknown, key: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const walk = (n: unknown, depth: number, parent: string | null) => {
    if (!isPlainObject(n)) return;
    const { [key]: kids, ...rest } = n;
    const rec: Record<string, unknown> = { ...rest, depth, parent, childCount: Array.isArray(kids) ? kids.length : 0 };
    out.push(rec);
    const label = String(rest.name ?? rest.title ?? rest.id ?? out.length);
    if (Array.isArray(kids)) kids.forEach((k) => walk(k, depth + 1, label));
  };
  if (Array.isArray(v)) v.forEach((n) => walk(n, 0, null));
  else walk(v, 0, null);
  return out;
}

function findRecords(raw: unknown): { records: Record<string, unknown>[]; path: string[]; tree?: { childrenKey: string; depth: number } } {
  const tree = treeInfo(raw);
  if (tree) return { records: flattenTree(raw, tree.childrenKey), path: [], tree };
  if (Array.isArray(raw)) {
    if (raw.every((r) => isPlainObject(r))) return { records: raw as Record<string, unknown>[], path: [] };
    return { records: raw.map((value, index) => ({ index, value })), path: [] };
  }
  if (isPlainObject(raw)) {
    let best: { records: Record<string, unknown>[]; path: string[] } | null = null;
    const visit = (obj: Record<string, unknown>, path: string[], depth: number) => {
      for (const [k, v] of Object.entries(obj)) {
        if (Array.isArray(v) && v.length && v.every(isPlainObject)) {
          if (!best || v.length > best.records.length) best = { records: v as Record<string, unknown>[], path: [...path, k] };
        } else if (isPlainObject(v) && depth < 3) visit(v, [...path, k], depth + 1);
      }
    };
    visit(raw, [], 0);
    if (best) return best;
    const entries = Object.entries(raw);
    if (entries.length && entries.every(([, v]) => typeof v === "number")) {
      return { records: entries.map(([key, value]) => ({ key, value })), path: [] };
    }
    if (entries.length && entries.every(([, v]) => isPlainObject(v))) {
      return { records: entries.map(([key, v]) => ({ key, ...(v as Record<string, unknown>) })), path: [] };
    }
  }
  return { records: [], path: [] };
}

const DATE_RE = /^\d{4}-\d{2}(-\d{2})?([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$|^\d{1,2}\/\d{1,2}\/\d{2,4}$/;

function inferSchema(records: Record<string, unknown>[], recordsPath: string[]): DataSchema {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const r of records.slice(0, 500)) {
    for (const k of Object.keys(r)) {
      if (!seen.has(k)) {
        seen.add(k);
        names.push(k);
      }
    }
  }
  const fields = names.map((name) => inferField(name, records.map((r) => r[name])));
  return { shape: records.length && names.length === 2 && names.includes("value") && names.includes("index") ? "values" : "records", rows: records.length, fields, recordsPath };
}

function inferField(name: string, values: unknown[]): FieldInfo {
  const present = values.filter((v) => v !== null && v !== undefined && v !== "");
  const info: FieldInfo = {
    name,
    kind: "text",
    count: values.length,
    missing: values.length - present.length,
    distinct: new Set(present.map((v) => JSON.stringify(v))).size,
    sample: present.slice(0, 5),
  };
  if (!present.length) return info;
  const lname = name.toLowerCase();

  if (present.every((v) => typeof v === "number" && Number.isFinite(v))) {
    const nums = present as number[];
    info.min = Math.min(...nums);
    info.max = Math.max(...nums);
    info.mean = nums.reduce((a, b) => a + b, 0) / nums.length;
    if (/^(lat|latitude)$/.test(lname) && info.min >= -90 && info.max <= 90) info.kind = "lat";
    else if (/^(lon|lng|long|longitude)$/.test(lname) && info.min >= -180 && info.max <= 180) info.kind = "lon";
    else if (/(year)$/.test(lname) && info.min > 1000 && info.max < 3000 && nums.every(Number.isInteger)) {
      info.kind = "date";
      info.minDate = String(info.min);
      info.maxDate = String(info.max);
    } else if (info.distinct <= 6 && nums.every(Number.isInteger) && present.length > 20 && info.distinct < present.length / 4) {
      info.kind = "category";
      info.categories = topCategories(present);
    } else info.kind = "number";
    return info;
  }
  if (present.every((v) => typeof v === "boolean")) {
    info.kind = "boolean";
    info.categories = topCategories(present);
    return info;
  }
  if (present.every((v) => Array.isArray(v))) {
    info.kind = "array";
    return info;
  }
  if (present.every(isPlainObject)) {
    info.kind = "object";
    return info;
  }
  const strings = present.map(String);
  if (strings.every((s) => DATE_RE.test(s) && !Number.isNaN(Date.parse(s)))) {
    const times = strings.map((s) => Date.parse(s)).sort((a, b) => a - b);
    info.kind = "date";
    info.minDate = new Date(times[0]).toISOString();
    info.maxDate = new Date(times[times.length - 1]).toISOString();
    info.min = times[0];
    info.max = times[times.length - 1];
    return info;
  }
  const avgLen = strings.reduce((a, s) => a + s.length, 0) / strings.length;
  if (info.distinct <= Math.max(12, present.length * 0.5) && avgLen < 40 && info.distinct < present.length) {
    info.kind = "category";
    info.categories = topCategories(present);
    return info;
  }
  info.kind = "text";
  return info;
}

function topCategories(values: unknown[]) {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(String(v), (counts.get(String(v)) || 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24)
    .map(([value, count]) => ({ value, count }));
}

export const KIND_LABELS: Record<FieldKind, string> = {
  number: "number",
  category: "category",
  date: "date",
  text: "text",
  boolean: "yes/no",
  lat: "latitude",
  lon: "longitude",
  array: "list",
  object: "group",
};
