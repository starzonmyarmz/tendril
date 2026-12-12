import { useSyncExternalStore } from "react";
import { modKey } from "../app/commands";
import { codeError } from "./decompile";
import { blockCatalog } from "./registry";
import { addToKnobList, KNOB_DECLARATIONS, uniqueKnobName } from "./defs/knobs";
import type { Block, BlockState, Workspace } from "./engine/model";

let active: Workspace | null = null;
const wsListeners = new Set<(ws: Workspace | null) => void>();

/** The block editor's live workspace, or null when the blocks view isn't open. */
export function getActiveWorkspace() {
  return active;
}

/** Calls `fn` now and whenever the live workspace appears or goes away. Returns an unsubscribe function. */
export function onActiveWorkspace(fn: (ws: Workspace | null) => void) {
  wsListeners.add(fn);
  fn(active);
  return () => void wsListeners.delete(fn);
}

export function setActiveWorkspace(ws: Workspace | null) {
  active = ws;
  wsListeners.forEach((l) => l(ws));
  if (ws && pending.length) {
    const queued = pending.splice(0);
    queued.forEach((fn) => fn(ws));
  }
}

const pending: Array<(ws: Workspace) => void> = [];

/** Runs `fn` with the workspace as soon as there is one. */
export function withWorkspace(fn: (ws: Workspace) => void) {
  if (active) fn(active);
  else pending.push(fn);
}

// ---------- small UI store for the blocks view ----------

interface BlocksUi {
  showCode: boolean;
  showInfo: boolean;
}

let ui: BlocksUi = {
  showCode: localStorage.getItem("tendril.blocks.showCode") === "1",
  showInfo: localStorage.getItem("tendril.blocks.showInfo") !== "0",
};
const uiListeners = new Set<() => void>();

export function setBlocksUi(patch: Partial<BlocksUi>) {
  ui = { ...ui, ...patch };
  localStorage.setItem("tendril.blocks.showCode", ui.showCode ? "1" : "0");
  localStorage.setItem("tendril.blocks.showInfo", ui.showInfo ? "1" : "0");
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

// ---------- editor state shared with the editor component ----------

export interface EditorState {
  selectedId: string | null;
  highlightedIds: string[];
  highlightedCategory: string | null;
  openCategory: string | null;
}

let editor: EditorState = { selectedId: null, highlightedIds: [], highlightedCategory: null, openCategory: null };
const editorListeners = new Set<() => void>();

export function getEditorState() {
  return editor;
}

export function setEditorState(patch: Partial<EditorState>) {
  editor = { ...editor, ...patch };
  editorListeners.forEach((l) => l());
}

function onEditorState(fn: () => void) {
  editorListeners.add(fn);
  return () => void editorListeners.delete(fn);
}

export function useEditorState<T>(select: (s: EditorState) => T) {
  return useSyncExternalStore(onEditorState, () => select(editor));
}

/** Lets the editor component scroll the canvas for code outside it. */
export interface EditorView {
  reveal(id: string): void;
  /** A free spot near the top left of what's visible, in workspace coordinates. */
  freeSpot(): { x: number; y: number };
  /** Call after loading a program: scrolls to it, first laying the stacks out in a column with `cleanUp`. */
  afterLoad(cleanUp: boolean): void;
  /** Call after code rebuilt the blocks: once drawn, places the stacks `unplaced` lists below the others and moves apart stacks that overlap. */
  afterRebuild(unplaced: string[]): void;
  /** Lines the stacks up in a column, as one undo step. */
  cleanUp(): void;
}

let view: EditorView | null = null;
export function setEditorView(v: EditorView | null) {
  view = v;
}

export function getEditorView() {
  return view;
}

export function revealBlock(id: string) {
  setEditorState({ selectedId: id });
  view?.reveal(id);
}

export const CLEAN_UP_SHORTCUT = `${modKey}L`;

/** Whether there are stacks to line up, and the blocks aren't paused by an error in the code. */
export function canCleanUp() {
  return !!active && !!view && active.getTopBlocks().length > 1 && !codeError(active.source);
}

export function cleanUpBlocks() {
  if (canCleanUp() && !active!.busy) view!.cleanUp();
}

// ---------- adding blocks ----------

function isDrawHat(b: Block) {
  return b.type === "canvas_draw" || (b.type === "code_function" && /^function\s+draw\s*\(/.test(String(b.getFieldValue("HEADER"))));
}

/** Adds a block of `type` (with its toolbox defaults, or `initial`), attaching statements to the end of the draw stack. Returns the new block. */
export function addBlockOfType(ws: Workspace, type: string, initial?: BlockState) {
  const item = blockCatalog().find((b) => b.type === type);
  const state = initial ?? (item ? { type, inputs: item.entry.inputs, fields: item.entry.fields } : { type });
  return ws.transact(() => {
    const spot = view?.freeSpot() ?? { x: 40, y: 40 };
    const created = ws.append({ ...state, x: spot.x, y: spot.y });
    const draw = ws.getTopBlocks(true).find(isDrawHat);
    if (KNOB_DECLARATIONS.has(type)) {
      created.setFieldValue("NAME", uniqueKnobName(ws, String(created.getFieldValue("NAME"))));
      addToKnobList(ws, created);
    } else if (draw && created.previousConnection && !created.outputConnection) {
      let last = draw.getInputTargetBlock("DO");
      if (!last) ws.attachInput(draw, "DO", created);
      else {
        while (last.getNextBlock()) last = last.getNextBlock()!;
        if (last.nextConnection) ws.attachNext(last, created);
      }
    }
    queueMicrotask(() => revealBlock(created.id));
    return created;
  });
}

// ---------- tutorial helpers ----------

/**
 * Draws attention to a toolbox category (pass null to clear). `id` is the category key:
 * canvas, shapes, color, repeat, random, transform, time, knobs, math, variables, data.
 * With `open`, also opens its flyout.
 */
export function highlightToolboxCategory(id: string | null, opts: { open?: boolean } = {}) {
  setEditorState({ highlightedCategory: id, ...(opts.open && id ? { openCategory: id } : {}) });
}

export function getHighlightedCategory() {
  return editor.highlightedCategory;
}

/** Highlights blocks in the workspace by id (pass [] to clear). */
export function highlightBlocks(ids: string[]) {
  const same = ids.length === editor.highlightedIds.length && ids.every((id, i) => editor.highlightedIds[i] === id);
  if (!same) setEditorState({ highlightedIds: ids });
}
