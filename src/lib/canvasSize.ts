import { codeHash } from "./codeHash";
import { COMMENTS_AND_STRINGS } from "./usesRandomness";

export type CanvasSize = [number, number];

/** A canvas size written in sketch.js as plain numbers. */
export interface WrittenSize {
  size: CanvasSize;
  /** The call up to its last number, such as `canvasSize(800, 600`. */
  call: string;
  /** Where `call` starts in the code. */
  at: number;
}

const NOT_CODE = new RegExp(`${COMMENTS_AND_STRINGS.source}|\`(?:\\\\.|[^\`\\\\])*\``, "g");
const SIZE_CALL = /(?<![$\w])(?<!(?<!\.\.)\.)(canvasSize|createCanvas|resizeCanvas)\s*\(/g;
const TWO_NUMBERS = /\s*([1-9]\d*)\s*,\s*([1-9]\d*)(?=\s*[,)])/y;

/** Null when the size isn't plain numbers in one place, such as `canvasSize(W, H)`, so there's nothing to rewrite. */
export function writtenSize(code: string): WrittenSize | null {
  const text = code.replace(NOT_CODE, (m) => " ".repeat(m.length));
  const calls = [...text.matchAll(SIZE_CALL)];
  if (calls.some((c) => c[1] === "resizeCanvas")) return null;
  const sized = calls.filter((c) => c[1] === "canvasSize");
  const [call, ...others] = sized.length ? sized : calls;
  if (!call || others.length) return null;
  TWO_NUMBERS.lastIndex = call.index + call[0].length;
  const numbers = TWO_NUMBERS.exec(text);
  if (!numbers) return null;
  return { size: [Number(numbers[1]), Number(numbers[2])], call: code.slice(call.index, TWO_NUMBERS.lastIndex), at: call.index };
}

/** The size the sketch draws at, as far as its files say. `override` is `size` in tendril.json, which only `canvasSize()` reads. */
export function shownSize(written: WrittenSize | null, override: CanvasSize | null): CanvasSize | null {
  if (!written) return override;
  return (written.call.startsWith("canvasSize") && override) || written.size;
}

export function sameSize(a: CanvasSize | null | undefined, b: CanvasSize | null | undefined) {
  return a?.[0] === b?.[0] && a?.[1] === b?.[1];
}

function rewritten(code: string, { call, at }: WrittenSize, size: CanvasSize) {
  return code.slice(0, at) + call.replace(/\(.*/s, `(${size.join(", ")}`) + code.slice(at + call.length);
}

/** The sketch's files with a new size in sketch.js, and in blocks.json so it still matches the code and keeps its layout. */
export function withSize(files: Record<string, string>, written: WrittenSize, size: CanvasSize): Record<string, string> {
  const code = files["sketch.js"];
  const next = rewritten(code, written, size);
  const blocks = resizeBlocks(files["blocks.json"], code, next, (b) => {
    if (b.type === "canvas_setup") {
      b.fields = { ...b.fields, W: size[0], H: size[1] };
      return true;
    }
    if (b.type !== "code_line") return false;
    const line = String(b.fields?.CODE);
    const inLine = writtenSize(line);
    if (inLine?.call !== written.call) return false;
    b.fields = { ...b.fields, CODE: rewritten(line, inLine, size) };
    return true;
  });
  return { "sketch.js": next, ...(blocks && { "blocks.json": blocks }) };
}

interface SavedBlock {
  type?: string;
  fields?: Record<string, unknown>;
}

/** Null when the saved blocks don't go with the code, or none of them holds the size. They're then read from the code. */
function resizeBlocks(raw: string | undefined, code: string, next: string, resize: (b: SavedBlock) => boolean): string | null {
  if (!raw) return null;
  let saved: { codeHash?: string };
  try {
    saved = JSON.parse(raw);
  } catch {
    return null;
  }
  if (saved.codeHash && saved.codeHash !== codeHash(code)) return null;
  let found = false;
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (resize(node as SavedBlock)) found = true;
    Object.values(node).forEach(visit);
  };
  visit(saved);
  if (!found) return null;
  if (saved.codeHash) saved.codeHash = codeHash(next);
  return JSON.stringify(saved, null, 2) + "\n";
}
