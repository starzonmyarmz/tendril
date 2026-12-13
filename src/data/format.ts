import type { FieldInfo } from "./schema";

function shortDate(iso: string | undefined) {
  return iso ? iso.slice(0, 10) : "";
}

export function formatNum(n: number) {
  return Math.abs(n) >= 1000 ? Math.round(n).toLocaleString() : String(Number(n.toPrecision(4)));
}

/** What a column holds, in a few words: its range, or its most common values. */
export function rangeText(f: FieldInfo) {
  if (f.kind === "date") return f.minDate === f.maxDate ? shortDate(f.minDate) : `${shortDate(f.minDate)} to ${shortDate(f.maxDate)}`;
  if ((f.kind === "number" || f.kind === "lat" || f.kind === "lon") && f.min != null && f.max != null) return `${formatNum(f.min)} to ${formatNum(f.max)}`;
  if (f.categories?.length) {
    const top = f.categories.slice(0, 4).map((c) => `${c.value} (${c.count})`);
    return f.categories.length > 4 ? `${top.join(", ")}, …` : top.join(", ");
  }
  if (f.kind === "array" || f.kind === "object") return "";
  return f.distinct === 1 ? "1 value" : `${f.distinct} different values`;
}

export function sampleText(value: unknown) {
  if (value == null) return "";
  if (typeof value === "number") return formatNum(value);
  if (typeof value === "object") return JSON.stringify(value).slice(0, 40);
  return String(value);
}
