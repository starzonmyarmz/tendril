import { codeHash } from "./codeHash";
import { jsonFile } from "./jsonFile";

export interface SavedBlock {
  type?: string;
  fields?: Record<string, unknown>;
  inputs?: Record<string, { block?: SavedBlock }>;
  next?: { block?: SavedBlock };
}

/**
 * blocks.json after `edit` made the change that turned sketch.js from `code` into `next`. `edit` returns true for each block it changed.
 * Null when the saved blocks don't go with the code, or none of them changed. They're then read from the code.
 */
export function editSavedBlocks(raw: string | undefined, code: string, next: string, edit: (b: SavedBlock) => boolean): string | null {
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
    if (edit(node as SavedBlock)) found = true;
    Object.values(node).forEach(visit);
  };
  visit(saved);
  if (!found) return null;
  if (saved.codeHash) saved.codeHash = codeHash(next);
  return jsonFile(saved);
}
