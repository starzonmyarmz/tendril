import { modKey } from "../app/commands";
import { sketchData } from "../data/store";
import { withColumns } from "./columns";
import { codeError } from "./decompile";
import { blockCatalog } from "./registry";
import { addToKnobList, freeKnob, KNOB_DECLARATIONS, uniqueKnobName } from "./defs/knobs";
import type { Block, BlockState, Workspace } from "./engine/model";
import { createStore } from "../state/createStore";
import { flag, saved, text } from "../lib/saved";
import { actions } from "../state/store";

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

export type BlocksPanel = "code" | "data";

interface BlocksUi {
  openPanel: BlocksPanel | null;
  showInfo: boolean;
}

const panel = saved<string | null>("tendril.blocks.panel", null, text);
const showCode = saved("tendril.blocks.showCode", false, flag);
const showInfo = saved("tendril.blocks.showInfo", true, flag);

/** Older versions saved only whether the code was open. */
function savedPanel(): BlocksPanel | null {
  const name = panel.get() ?? (showCode.get() ? "code" : "");
  return name === "code" || name === "data" ? name : null;
}

const uiStore = createStore<BlocksUi>({
  openPanel: savedPanel(),
  showInfo: showInfo.get(),
});

export function setBlocksUi(patch: Partial<BlocksUi>) {
  const ui = { ...uiStore.get(), ...patch };
  panel.set(ui.openPanel ?? "");
  showInfo.set(ui.showInfo);
  uiStore.set(ui);
}

export function getBlocksUi() {
  return uiStore.get();
}

export function useBlocksUi<T>(select: (u: BlocksUi) => T) {
  return uiStore.use(select);
}

// ---------- editor state shared with the editor component ----------

/** A block in the toolbox: its type, and the fields that tell it from others of that type, such as a variable's name. */
export interface BlockPick {
  type: string;
  fields?: Record<string, string>;
  /** Field values that rule a block out. */
  not?: Record<string, string>;
}

export function matchesPick({ type, fields = {}, not = {} }: BlockPick, blockType: string, fieldValue: (name: string) => unknown) {
  return (
    type === blockType &&
    Object.entries(fields).every(([name, value]) => fieldValue(name) === value) &&
    Object.entries(not).every(([name, value]) => fieldValue(name) !== value)
  );
}

export interface EditorState {
  selectedId: string | null;
  highlightedIds: string[];
  highlightedCategory: string | null;
  highlightedPick: BlockPick | null;
  openCategory: string | null;
  /** A line of sketch.js the code panel should show once it's open, counted from 1. */
  wantedLine: number | null;
}

const editorStore = createStore<EditorState>({
  selectedId: null,
  highlightedIds: [],
  highlightedCategory: null,
  highlightedPick: null,
  openCategory: null,
  wantedLine: null,
});

export function getEditorState() {
  return editorStore.get();
}

export function setEditorState(patch: Partial<EditorState>) {
  editorStore.set({ ...editorStore.get(), ...patch });
}

export function useEditorState<T>(select: (s: EditorState) => T) {
  return editorStore.use(select);
}

/** Goes to Edit with the code open, at `line` if there is one. */
export function showInCode(line: number | null) {
  setBlocksUi({ openPanel: "code" });
  setEditorState({ wantedLine: line });
  actions.setView("blocks");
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
  const listed = blockCatalog().find((b) => b.type === type)?.entry;
  const entry = listed && KNOB_DECLARATIONS.has(type) ? freeKnob(ws, listed) : listed;
  const state = initial ?? withColumns<BlockState>({ type, inputs: entry?.inputs, fields: entry?.fields }, sketchData()?.schema.fields ?? []);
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
  return getEditorState().highlightedCategory;
}

/** Highlights a block in the toolbox, seen once its category is open (pass null to clear). */
export function highlightToolboxBlock(pick: BlockPick | null) {
  setEditorState({ highlightedPick: pick });
}

/** Highlights blocks in the workspace by id (pass [] to clear). */
export function highlightBlocks(ids: string[]) {
  const { highlightedIds } = getEditorState();
  const same = ids.length === highlightedIds.length && ids.every((id, i) => highlightedIds[i] === id);
  if (!same) setEditorState({ highlightedIds: ids });
}
