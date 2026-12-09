import { useSyncExternalStore } from "react";
import * as Blockly from "blockly/core";
import { blockCatalog } from "./registry";

let active: Blockly.WorkspaceSvg | null = null;
const wsListeners = new Set<(ws: Blockly.WorkspaceSvg | null) => void>();

/** The block editor's live workspace, or null when the blocks view isn't open. */
export function getActiveWorkspace() {
  return active;
}

/** Calls `fn` now and whenever the live workspace appears or goes away. Returns an unsubscribe function. */
export function onActiveWorkspace(fn: (ws: Blockly.WorkspaceSvg | null) => void) {
  wsListeners.add(fn);
  fn(active);
  return () => void wsListeners.delete(fn);
}

export function setActiveWorkspace(ws: Blockly.WorkspaceSvg | null) {
  active = ws;
  wsListeners.forEach((l) => l(ws));
  if (ws && pending.length) {
    const queued = pending.splice(0);
    queued.forEach((fn) => fn(ws));
  }
}

const pending: Array<(ws: Blockly.WorkspaceSvg) => void> = [];

/** Runs `fn` with the workspace as soon as there is one. */
export function withWorkspace(fn: (ws: Blockly.WorkspaceSvg) => void) {
  if (active) fn(active);
  else pending.push(fn);
}

// ---------- small UI store for the blocks view ----------

interface BlocksUi {
  showCode: boolean;
}

let ui: BlocksUi = { showCode: localStorage.getItem("tendril.blocks.showCode") === "1" };
const uiListeners = new Set<() => void>();

export function setBlocksUi(patch: Partial<BlocksUi>) {
  ui = { ...ui, ...patch };
  localStorage.setItem("tendril.blocks.showCode", ui.showCode ? "1" : "0");
  uiListeners.forEach((l) => l());
}

export function getBlocksUi() {
  return ui;
}

export function useBlocksUi<T>(select: (u: BlocksUi) => T) {
  return useSyncExternalStore(
    (l) => {
      uiListeners.add(l);
      return () => uiListeners.delete(l);
    },
    () => select(ui),
  );
}

// ---------- adding blocks ----------

/** Adds a block of `type` (with its toolbox defaults), attaching statements to the end of the draw stack. Returns the new block. */
export function addBlockOfType(ws: Blockly.WorkspaceSvg, type: string) {
  const item = blockCatalog().find((b) => b.type === type);
  const state = item ? { type, inputs: item.entry.inputs, fields: item.entry.fields } : { type };
  const created = Blockly.serialization.blocks.append(state as Blockly.serialization.blocks.State, ws) as Blockly.BlockSvg;
  const draw = ws
    .getTopBlocks(true)
    .find((b) => b.type === "canvas_draw" || (b.type === "code_function" && /^function\s+draw\s*\(/.test(b.getFieldValue("HEADER"))));
  let attached = false;
  if (draw && created.previousConnection && !created.outputConnection) {
    let last: Blockly.Block | null = draw.getInputTargetBlock("DO");
    if (!last) {
      draw.getInput("DO")?.connection?.connect(created.previousConnection);
      attached = true;
    } else {
      while (last.getNextBlock()) last = last.getNextBlock()!;
      if (last.nextConnection) {
        last.nextConnection.connect(created.previousConnection);
        attached = true;
      }
    }
  }
  if (!attached) {
    const view = ws.getMetricsManager().getViewMetrics(true);
    created.moveTo(new Blockly.utils.Coordinate(view.left + 40, view.top + 40));
  }
  Blockly.common.setSelected(created);
  ws.centerOnBlock(created.id);
  return created;
}

// ---------- tutorial helpers ----------

let highlightedCategory: string | null = null;

/**
 * Draws attention to a toolbox category (pass null to clear). `id` is the category key:
 * canvas, shapes, color, repeat, random, transform, time, knobs, math, variables, data.
 * With `open`, also opens its flyout.
 */
export function highlightToolboxCategory(id: string | null, opts: { open?: boolean } = {}) {
  const ws = active;
  const toolbox = ws?.getToolbox() as Blockly.Toolbox | null | undefined;
  document.querySelectorAll(".tb-is-highlighted").forEach((el) => el.classList.remove("tb-is-highlighted"));
  highlightedCategory = id;
  if (!toolbox || !id) return;
  const item = toolbox.getToolboxItemById(id) as Blockly.ToolboxCategory | null;
  item?.getDiv()?.querySelector(".blocklyToolboxCategory")?.classList.add("tb-is-highlighted");
  if (opts.open && item) toolbox.setSelectedItem(item);
}

export function getHighlightedCategory() {
  return highlightedCategory;
}

/** Highlights blocks in the workspace by id (pass [] to clear). */
export function highlightBlocks(ids: string[]) {
  const ws = active;
  if (!ws) return;
  ws.getAllBlocks(false).forEach((b) => b.getSvgRoot().classList.toggle("tendril-block-highlight", ids.includes(b.id)));
}
