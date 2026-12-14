/**
 * Public API of the block editor, for other features (data, tutorials).
 *
 * - Block types: `blockTypes()` lists every toolbox block with its category and label.
 * - Programs: build workspace JSON with `block`, `v`, `knob`, `math` and `buildWorkspaceJson`, then save
 *   it as blocks.json together with `compileWorkspaceJson(json)` as sketch.js. sketch.js is the source of
 *   truth: blocks.json that doesn't compile to it is ignored and the blocks are read from the code.
 * - Live editor: `getActiveWorkspace()`, `onActiveWorkspace(fn)`, `withWorkspace(fn)`, `addBlockOfType(ws, type)`.
 * - Tutorials: `highlightToolboxCategory(id, { open })`, `highlightToolboxBlock(pick)` and `highlightBlocks(ids)`.
 * - New categories: add a `BlockModule` (see defs/shared.ts) to `MODULES` in registry.ts.
 */
import { jsonFile } from "../lib/jsonFile";
import { compileWorkspaceJson, blockCatalog } from "./registry";
import { starterWorkspace } from "./programs";

export {
  compileWorkspace,
  compileWorkspaceJson,
  compileWorkspaceJsonDetailed,
  ensureBlocks,
  MODULES,
  toolboxCategories,
  type ToolboxCategory,
  categoryOf,
} from "./registry";
export { block, v, knob, math, chain, buildWorkspaceJson, starterWorkspace, EXAMPLE_PROGRAMS, type ProgramSpec, type InputValue } from "./programs";
export {
  getActiveWorkspace,
  onActiveWorkspace,
  withWorkspace,
  addBlockOfType,
  highlightToolboxCategory,
  highlightToolboxBlock,
  highlightBlocks,
  getBlocksUi,
  setBlocksUi,
  matchesPick,
  type BlockPick,
} from "./workspace";
export { LEARN, type LearnEntry, type LearnLink } from "./learn";
export type { CompileResult } from "./generator";
export type { BlockModule, BlockState, BlockDef, ToolboxBlock } from "./defs/shared";

/** Every block type in the toolbox: `{ type, category, categoryName, label }`. */
export function blockTypes() {
  return blockCatalog().map(({ type, category, categoryName, label }) => ({ type, category, categoryName, label }));
}

/** Files for a new sketch: the starter program and its compiled sketch.js. */
export function starterBlocksFiles(): { "sketch.js": string; "blocks.json": string } {
  const json = starterWorkspace();
  return { "sketch.js": compileWorkspaceJson(json), "blocks.json": jsonFile(json) };
}
