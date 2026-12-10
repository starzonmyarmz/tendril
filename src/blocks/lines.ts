import { parse, type Comment } from "acorn";
import { sameAst } from "./decompile";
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

/** Same as `alignLines`, but lines must match exactly. */
function alignExact(a: string[], b: string[]) {
  const ids = new Map<string, string>();
  const id = (l: string) => {
    if (!ids.has(l)) ids.set(l, `${ids.size}`);
    return ids.get(l)!;
  };
  return alignLines(a.map(id), b.map(id));
}

function program(code: string) {
  const comments: Comment[] = [];
  try {
    const ast = parse(code, { ecmaVersion: "latest", onComment: comments });
    return { body: ast.body, comments: comments.map((c) => c.value.trim()) };
  } catch {
    return null;
  }
}

/**
 * sketch.js after a block edit: `source` (as written) with the lines that changed between `before` and
 * `after` (what the blocks compiled to) replaced, so the rest keeps its formatting. Falls back to `after`
 * when the result wouldn't run the same as it, or would lose or gain comments.
 */
export function rewriteLines(source: string, before: string, after: string): string {
  if (source === before || before === after) return source === before ? after : source;
  const s = splitLines(source);
  const a = splitLines(before);
  const b = splitLines(after);
  const aToS = alignLines(a, s);
  const aToB = alignExact(a, b);
  const bToS = new Array<number>(b.length).fill(-1);
  aToB.forEach((j, i) => {
    if (j >= 0) bToS[j] = aToS[i];
  });
  const sMatched = new Set(aToS.filter((i) => i >= 0));
  const keepBetween = (from: number, to: number) => s.slice(from, to).filter((l, k) => !sMatched.has(from + k) && /^\s*(\/\/.*)?$/.test(l));
  const out: string[] = [];
  let next = 0;
  for (let j = 0; j < b.length; j++) {
    const at = bToS[j];
    if (at >= next) {
      out.push(...keepBetween(next, at), s[at]);
      next = at + 1;
    } else out.push(b[j]);
  }
  out.push(...keepBetween(next, s.length));
  const merged = out.join("\n") + "\n";
  const want = program(after);
  const got = program(merged);
  if (!want || !got || !sameAst(got.body, want.body) || got.comments.join("\n") !== want.comments.join("\n")) return after;
  return merged;
}
