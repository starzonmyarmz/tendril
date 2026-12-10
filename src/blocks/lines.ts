import type { CompileResult } from "./generator";

const squash = (line: string) => line.replace(/\s+/g, "");

/**
 * Pairs up lines of `a` and `b` that say the same thing, ignoring whitespace, in order (a longest common
 * subsequence). Returns, for each line of `a`, the index of its line in `b`, or -1.
 */
export function alignLines(a: string[], b: string[]): number[] {
  const ka = a.map(squash);
  const kb = b.map(squash);
  const out = new Array<number>(a.length).fill(-1);
  let start = 0;
  while (start < ka.length && start < kb.length && ka[start] === kb[start]) out[start] = start++;
  let endA = ka.length;
  let endB = kb.length;
  while (endA > start && endB > start && ka[endA - 1] === kb[endB - 1]) out[--endA] = --endB;
  const n = endA - start;
  const m = endB - start;
  if (!n || !m) return out;
  const table = new Uint32Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[at(i, j)] = ka[start + i] === kb[start + j] ? table[at(i + 1, j + 1)] + 1 : Math.max(table[at(i + 1, j)], table[at(i, j + 1)]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (ka[start + i] === kb[start + j]) out[start + i++] = start + j++;
    else if (table[at(i + 1, j)] >= table[at(i, j + 1)]) i++;
    else j++;
  }
  return out;
}

const splitLines = (code: string) => code.replace(/\n$/, "").split("\n");

/**
 * Moves block → line ranges for `from` (the code the blocks compile to) onto `to` (sketch.js as written).
 * Lines with no counterpart in `to` are dropped, and a range keeps the span between its first and last
 * surviving lines.
 */
export function remapLines(lines: CompileResult["lines"], from: string, to: string): CompileResult["lines"] {
  if (from === to) return lines;
  const map = alignLines(splitLines(from), splitLines(to));
  const out: CompileResult["lines"] = {};
  for (const [id, ranges] of Object.entries(lines)) {
    const moved: Array<[number, number]> = [];
    for (const [a, b] of ranges) {
      const hits = map.slice(a, b + 1).filter((i) => i >= 0);
      if (hits.length) moved.push([Math.min(...hits), Math.max(...hits)]);
    }
    if (moved.length) out[id] = moved;
  }
  return out;
}
