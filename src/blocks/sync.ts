import type { SketchMeta } from "../lib/sketchFormat";
import { codeError, decompile, type CodeError } from "./decompile";
import { compileWorkspaceJson } from "./registry";

/** cyrb53: a short, stable fingerprint of sketch.js. */
export function codeHash(code: string) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < code.length; i++) {
    const ch = code.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** blocks.json contents: the workspace plus the fingerprint of the sketch.js it was saved with. */
export function blocksFile(state: object, code: string) {
  return JSON.stringify({ ...state, codeHash: codeHash(code) }, null, 2) + "\n";
}

function readBlocksFile(raw: string | undefined): { state: object; hash?: string } | null {
  if (!raw) return null;
  try {
    const { codeHash: hash, ...state } = JSON.parse(raw);
    return { state, hash: typeof hash === "string" ? hash : undefined };
  } catch {
    return null;
  }
}

function compilesTo(state: object, code: string) {
  try {
    const compiled = compileWorkspaceJson(state);
    return compiled === code || compiled === code.replace(/^const P = params\(/m, "const P = knobs(");
  } catch {
    return false;
  }
}

const EMPTY_WORKSPACE = { blocks: { languageVersion: 0, blocks: [] } };

/**
 * Where the blocks for a sketch come from:
 * - `blocks`: blocks.json, saved with this very sketch.js.
 * - `legacy`: blocks.json from before it carried a fingerprint. The blocks win and sketch.js is rewritten from them.
 * - `code`: read from sketch.js.
 * - `paused`: sketch.js doesn't parse. The last good blocks are shown, if any, and `error` says what's wrong.
 */
export type WorkspaceSource = "blocks" | "legacy" | "code" | "paused";

/**
 * The blocks to show for a sketch. sketch.js is the source of truth: saved blocks are used only while
 * they still match it (or for sketches saved as block sketches before every sketch had blocks).
 * Otherwise the blocks are read from the code.
 */
export function workspaceFor(files: Record<string, string>, meta: SketchMeta): { state: object; source: WorkspaceSource; error?: CodeError } {
  const code = files["sketch.js"] ?? "";
  const stored = readBlocksFile(files["blocks.json"]);
  const error = codeError(code);
  if (error) return { state: stored?.state ?? EMPTY_WORKSPACE, source: "paused", error };
  if (stored?.hash) {
    if (stored.hash === codeHash(code)) return { state: stored.state, source: "blocks" };
  } else if (stored && (meta.kind === "blocks" || compilesTo(stored.state, code))) {
    return { state: stored.state, source: "legacy" };
  }
  return { state: decompile(code), source: "code" };
}
