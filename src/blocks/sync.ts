import { codeHash } from "../lib/codeHash";
import { jsonFile } from "../lib/jsonFile";
import type { SketchMeta } from "../lib/sketchFormat";
import { codeError, decompile, mistakesRadians, type CodeError } from "./decompile";
import { writeAsRandom } from "./oldRandom";
import { compileWorkspaceJson } from "./registry";
import { DATA_CALL } from "./rows";

/** blocks.json contents: the workspace plus the fingerprint of the sketch.js it was saved with. */
export function blocksFile(state: object, code: string) {
  return jsonFile({ ...state, codeHash: codeHash(code) });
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
    const current = code.replace(/^const P = params\(/m, "const P = knobs(");
    return [undefined, DATA_CALL].some((rowsFrom) => {
      const compiled = compileWorkspaceJson(state, rowsFrom);
      return compiled === current || compiled === writeAsRandom(current);
    });
  } catch {
    return false;
  }
}

const EMPTY_WORKSPACE = { blocks: { languageVersion: 0, blocks: [] } };

/**
 * Where the blocks for a sketch come from:
 * - `blocks`: blocks.json, saved with this very sketch.js, unless its angles are wrong (`mistakesRadians`).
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
    if (stored.hash === codeHash(code) && !mistakesRadians(stored.state, code)) return { state: stored.state, source: "blocks" };
  } else if (stored && (meta.kind === "blocks" || compilesTo(stored.state, code))) {
    return { state: stored.state, source: "legacy" };
  }
  return { state: decompile(code), source: "code" };
}
