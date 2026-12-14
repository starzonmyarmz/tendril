import { validateField, type FieldSpec } from "./fields";
import { byListInput, fieldSpecs, getSpec, inputParts, listInput, type BlockSpec, type Check } from "./spec";

/** True when `child` may go in a value input with `check`, a statement input, or after a block (`check` undefined). */
export function canConnect(child: Block, target: { kind: "value"; check: Check } | { kind: "statement" | "next" }) {
  if (target.kind !== "value") return !!child.spec.previous && child.spec.output === undefined;
  const out = child.spec.output;
  if (out === undefined) return false;
  return out === null || target.check === null || out.some((o) => target.check!.includes(o));
}

/** Saved input state (blocks.json). */
export type InputState = { shadow?: BlockState; block?: BlockState };
export interface BlockState {
  type: string;
  id?: string;
  x?: number;
  y?: number;
  fields?: Record<string, unknown>;
  inputs?: Record<string, InputState>;
  next?: { block: BlockState };
  extraState?: unknown;
  icons?: { comment?: { text: string; pinned?: boolean; height?: number; width?: number } };
}

export interface WorkspaceState {
  blocks?: { languageVersion?: number; blocks?: BlockState[] };
  variables?: Array<{ name: string; id: string; type?: string }>;
}

export interface Slot {
  block: Block | null;
  shadow: Block | null;
}

const ID_CHARS = "!#$%()*+,-./:;=?@[]^_`{|}~ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export function genId() {
  let id = "";
  for (let i = 0; i < 20; i++) id += ID_CHARS[Math.floor(Math.random() * ID_CHARS.length)];
  return id;
}

let blocksMade = 0;

export class Block {
  readonly id: string;
  /** Unlike `id`, which undo can give to a new object, this is never used twice. */
  readonly serial = ++blocksMade;
  readonly type: string;
  readonly spec: BlockSpec;
  readonly workspace: Workspace;
  fields: Record<string, unknown> = {};
  slots = new Map<string, Slot>();
  next: Block | null = null;
  parent: Block | null = null;
  /** The input this block is plugged into, or null when it follows `parent` in a stack. */
  parentInput: string | null = null;
  x = 0;
  y = 0;
  comment: string | null = null;
  extra: Record<string, unknown> = {};
  shadow = false;

  constructor(ws: Workspace, type: string, id?: string) {
    const spec = getSpec(type);
    if (!spec) throw new Error(`Unknown block type "${type}"`);
    this.workspace = ws;
    this.type = type;
    this.spec = spec;
    this.id = id && !ws.getBlockById(id) ? id : genId();
    this.reset();
  }

  /** Makes this a fresh block of its type, unhooked from everything. */
  reset() {
    this.extra = this.spec.defaultExtra?.() ?? {};
    this.fields = {};
    for (const f of this.fieldSpecs()) this.fields[f.name] = f.default;
    this.slots = new Map();
    this.syncSlots();
    this.next = null;
    this.parent = null;
    this.parentInput = null;
    this.x = 0;
    this.y = 0;
    this.comment = null;
    this.shadow = false;
  }

  fieldSpecs(): FieldSpec[] {
    return fieldSpecs(this.spec, this.extra);
  }

  fieldSpec(name: string) {
    return this.fieldSpecs().find((f) => f.name === name);
  }

  inputParts() {
    return inputParts(this.spec, this.extra);
  }

  /** Makes `slots` match the inputs the block currently has (they change with if/else). */
  syncSlots() {
    const names = new Set(this.inputParts().map((p) => p.name));
    for (const name of names) if (!this.slots.has(name)) this.slots.set(name, { block: null, shadow: null });
    for (const [name, slot] of [...this.slots]) {
      if (names.has(name)) continue;
      if (slot.block) this.workspace.removeTree(slot.block);
      if (slot.shadow) this.workspace.removeTree(slot.shadow);
      this.slots.delete(name);
    }
  }

  /** Moves a growing block's values up to fill any gap, leaving one empty input at the end. */
  fitList() {
    if (!this.spec.grows) return;
    const filled = [...this.slots.values()].filter((s) => s.block || s.shadow);
    this.slots = new Map(filled.map((slot, i) => [listInput(i), slot]));
    for (const [name, slot] of this.slots) for (const b of [slot.block, slot.shadow]) if (b) b.parentInput = name;
    this.extra = { count: filled.length };
    this.syncSlots();
  }

  get outputConnection() {
    return this.spec.output !== undefined;
  }

  get previousConnection() {
    return this.spec.previous;
  }

  get nextConnection() {
    return this.spec.next;
  }

  /** Whether it can be dragged, selected and deleted. Shadows can't, unless they're in a list that can be any length. */
  get movable() {
    return !this.shadow || !!this.parent?.spec.grows;
  }

  get isHat() {
    return !this.spec.previous && this.spec.output === undefined;
  }

  getFieldValue(name: string): any {
    return this.fields[name];
  }

  getInput(name: string) {
    return this.inputParts().find((p) => p.name === name) ?? null;
  }

  getInputTargetBlock(name: string): Block | null {
    const slot = this.slots.get(name);
    return slot ? (slot.block ?? slot.shadow) : null;
  }

  getNextBlock() {
    return this.next;
  }

  getPreviousBlock() {
    return this.parent && this.parentInput === null ? this.parent : null;
  }

  getParent() {
    return this.parent;
  }

  /** The block this one sits inside (skipping blocks it merely follows in a stack). */
  getSurroundParent(): Block | null {
    let b: Block = this;
    let prev: Block;
    do {
      prev = b;
      if (!b.parent) return null;
      b = b.parent;
    } while (b.next === prev);
    return b;
  }

  getRootBlock(): Block {
    let b: Block = this;
    while (b.parent) b = b.parent;
    return b;
  }

  /** Blocks plugged into inputs (including visible shadows), then the next block. */
  getChildren(): Block[] {
    const out: Block[] = [];
    for (const p of this.inputParts()) {
      const t = this.getInputTargetBlock(p.name);
      if (t) out.push(t);
    }
    if (this.next) out.push(this.next);
    return out;
  }

  getDescendants(_ordered = false): Block[] {
    const out: Block[] = [this];
    for (const c of this.getChildren()) out.push(...c.getDescendants());
    return out;
  }

  /** In the editor, blocks left loose (not under a hat block) don't run. */
  isEnabled() {
    return !this.workspace.disableOrphans || this.getRootBlock().isHat;
  }

  getCommentText() {
    return this.comment;
  }

  setFieldValue(name: string, raw: unknown) {
    const spec = this.fieldSpec(name);
    if (!spec) return false;
    const v = validateField(spec, raw);
    if (v === null || v === undefined) return false;
    if (spec.kind === "variable") this.workspace.ensureVariable(String(v));
    if (this.fields[name] === v) return true;
    this.fields[name] = v;
    this.workspace.changed();
    return true;
  }
}

export interface WorkspaceEvent {
  /** UI-only events (selection) don't change the program. */
  isUiEvent: boolean;
}

type Listener = (e: WorkspaceEvent) => void;

const MERGE_WINDOW = 1200;
const LOOSE_OFFSET = 240;
const TOP_SORT_OFFSET = Math.sin((3 * Math.PI) / 180);

type Spot = { kind: "after" | "before"; block: Block } | { kind: "in"; block: Block; name: string };

const statementInputs = (b: Block) => b.inputParts().flatMap((p) => (p.kind === "statement" ? [p.name] : []));

function spotBefore(b: Block): Spot | null {
  const { parent, parentInput } = b;
  if (parent) return parentInput === null ? { kind: "after", block: parent } : { kind: "in", block: parent, name: parentInput };
  return b.spec.previous ? { kind: "before", block: b } : null;
}

function spotAtEnd(b: Block, input: string): Spot | null {
  let last = b.slots.get(input)?.block;
  if (!last) return { kind: "in", block: b, name: input };
  while (last.next) last = last.next;
  return last.spec.next ? { kind: "after", block: last } : null;
}

/** Where a statement goes when it moves up one place, into the end of a block above it or out of the one around it. */
function spotUp(b: Block): Spot | null {
  const { parent, parentInput } = b;
  if (!parent) return null;
  const inputs = statementInputs(parent);
  const input = parentInput === null ? inputs.at(-1) : inputs[inputs.indexOf(parentInput) - 1];
  return input === undefined ? spotBefore(parent) : spotAtEnd(parent, input);
}

/** Where a statement goes when it moves down one place, into the start of a block below it or out of the one around it. */
function spotDown(b: Block): Spot | null {
  if (b.next) {
    const [input] = statementInputs(b.next);
    if (input !== undefined) return { kind: "in", block: b.next, name: input };
    return b.next.spec.next ? { kind: "after", block: b.next } : null;
  }
  let first = b;
  while (first.parent && first.parentInput === null) first = first.parent;
  const { parent, parentInput } = first;
  if (!parent || parentInput === null) return null;
  const inputs = statementInputs(parent);
  const input = inputs[inputs.indexOf(parentInput) + 1];
  if (input !== undefined) return { kind: "in", block: parent, name: input };
  return parent.spec.next ? { kind: "after", block: parent } : null;
}

/** The program being edited: top-level stacks of blocks plus the variables they use. */
export class Workspace {
  topBlocks: Block[] = [];
  /** Set by the editor so loose blocks are left out of the program. */
  disableOrphans = false;
  private byId = new Map<string, Block>();
  variables: string[] = [];
  private variableIds = new Map<string, string>();
  private listeners = new Set<Listener>();
  private batch = 0;
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private lastSnapshot: string | null = null;
  private mergeKey: string | null = null;
  private mergeUntil = 0;
  /** sketch.js as written. Undo steps keep it together with the blocks, so undo restores both. */
  source = "";

  addChangeListener(fn: Listener) {
    this.listeners.add(fn);
  }

  removeChangeListener(fn: Listener) {
    this.listeners.delete(fn);
  }

  emit(e: WorkspaceEvent) {
    if (!e.isUiEvent) this.bump();
    this.listeners.forEach((l) => l(e));
  }

  /** Increases on every change, including ones inside a transaction. */
  version = 0;
  private renderListeners = new Set<() => void>();

  /** Calls `fn` after every change, for redrawing. Returns an unsubscribe function. */
  onRender = (fn: () => void) => {
    this.renderListeners.add(fn);
    return () => void this.renderListeners.delete(fn);
  };

  /** Redraws without recording a change (layout after loading). */
  touch() {
    this.bump();
  }

  private bump() {
    this.version++;
    this.renderListeners.forEach((l) => l());
  }

  /** Marks the program as changed; listeners hear about it once the current batch ends. */
  changed() {
    if (this.batch) this.bump();
    else this.emit({ isUiEvent: false });
  }

  /**
   * Runs a change as one undo step. Changes with the same `merge` key in quick succession (typing
   * in a field) share a step.
   */
  transact<T>(fn: () => T, merge?: string): T {
    this.begin(merge);
    try {
      return fn();
    } finally {
      this.end();
    }
  }

  /** Starts a change that spans several events (a drag). Pair with `end()`. */
  begin(merge?: string) {
    if (this.batch === 0) {
      const now = Date.now();
      const merging = merge && merge === this.mergeKey && now < this.mergeUntil;
      if (!merging) {
        this.lastSnapshot ??= this.snapshot();
        this.undoStack.push(this.lastSnapshot);
        if (this.undoStack.length > 200) this.undoStack.shift();
        this.redoStack = [];
      }
      this.mergeKey = merge ?? null;
      this.mergeUntil = now + MERGE_WINDOW;
    }
    this.batch++;
  }

  end() {
    this.batch--;
    if (this.batch > 0) return;
    this.lastSnapshot = this.snapshot();
    if (this.undoStack.at(-1) === this.lastSnapshot) this.undoStack.pop();
    this.emit({ isUiEvent: false });
  }

  /** Ends a change started with `begin()`, putting everything back as it was, or as a load since then left it. */
  cancel() {
    this.lastSnapshot ??= this.snapshot();
    if (this.undoStack.at(-1) === this.lastSnapshot) this.undoStack.pop();
    this.restore(this.lastSnapshot);
    this.batch--;
    this.emit({ isUiEvent: false });
  }

  clearUndo() {
    this.undoStack = [];
    this.redoStack = [];
    this.lastSnapshot = this.snapshot();
    this.mergeKey = null;
  }

  private snapshot() {
    return JSON.stringify({ blocks: this.save(), source: this.source });
  }

  /** Replaces sketch.js as written, and the blocks with `state` when given, as one undo step. */
  setSource(source: string, state?: WorkspaceState) {
    this.transact(() => {
      if (state) this.load(state);
      this.source = source;
      this.changed();
    });
  }

  /** Sets sketch.js as written without an undo step, for code that says what the blocks already say. */
  adoptSource(source: string) {
    this.source = source;
    this.rememberLayout();
  }

  /** Makes the current step remember stacks moved without an undo step of their own (placed after loading). */
  rememberLayout() {
    if (!this.batch) this.lastSnapshot = this.snapshot();
  }

  /** True during a change started with `begin()`, like a drag. */
  get busy() {
    return this.batch > 0;
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  /** Does nothing during a change started with `begin()`, like a drag. */
  undo(redo = false) {
    if (this.batch) return;
    const from = redo ? this.redoStack : this.undoStack;
    const to = redo ? this.undoStack : this.redoStack;
    const snap = from.pop();
    if (!snap) return;
    to.push(this.lastSnapshot ?? this.snapshot());
    this.restore(snap);
    this.lastSnapshot = snap;
    this.mergeKey = null;
    this.emit({ isUiEvent: false });
  }

  private restore(snap: string) {
    this.batch++;
    try {
      const { blocks, source } = JSON.parse(snap) as { blocks: WorkspaceState; source: string };
      this.load(blocks);
      this.source = source;
    } finally {
      this.batch--;
    }
  }

  // ---------- lookup ----------

  getBlockById(id: string) {
    return this.byId.get(id) ?? null;
  }

  getTopBlocks(ordered = false) {
    if (!ordered) return [...this.topBlocks];
    return [...this.topBlocks].sort((a, b) => a.y + TOP_SORT_OFFSET * a.x - (b.y + TOP_SORT_OFFSET * b.x));
  }

  getAllBlocks(ordered = false) {
    return this.getTopBlocks(ordered).flatMap((b) => b.getDescendants(ordered));
  }

  // ---------- variables ----------

  ensureVariable(name: string) {
    if (!this.variables.includes(name)) {
      this.variables.push(name);
      if (!this.variableIds.has(name)) this.variableIds.set(name, genId());
    }
    return name;
  }

  variableId(name: string) {
    this.ensureVariable(name);
    return this.variableIds.get(name)!;
  }

  /** Variables some block uses, in the order they first appear. */
  usedVariables() {
    const out: string[] = [];
    for (const b of this.getAllBlocks()) {
      for (const f of b.fieldSpecs()) {
        if (f.kind !== "variable") continue;
        const v = String(b.fields[f.name]);
        if (!out.includes(v)) out.push(v);
      }
    }
    return out;
  }

  renameVariable(from: string, to: string) {
    const name = to.trim();
    if (!name || name === from) return;
    this.transact(() => {
      for (const b of this.getAllBlocks()) for (const f of b.fieldSpecs()) if (f.kind === "variable" && b.fields[f.name] === from) b.fields[f.name] = name;
      const i = this.variables.indexOf(from);
      if (i >= 0 && !this.variables.includes(name)) this.variables[i] = name;
      else if (i >= 0) this.variables.splice(i, 1);
      this.variableIds.set(name, this.variableIds.get(from) ?? genId());
      this.changed();
    });
  }

  // ---------- building ----------

  private created: Block[] | null = null;

  private register(b: Block) {
    this.byId.set(b.id, b);
    this.created?.push(b);
  }

  /** The blocks from before a load, for it to use again. */
  private previous: Map<string, Block> | null = null;

  newBlock(type: string, id?: string) {
    const old = id && !this.byId.has(id) ? this.previous?.get(id) : undefined;
    const reuse = old?.type === type ? old : null;
    reuse?.reset();
    const b = reuse ?? new Block(this, type, id);
    this.register(b);
    return b;
  }

  /** Forgets a block and everything attached under it (without unhooking it from its parent). */
  removeTree(b: Block) {
    for (const d of b.getDescendants()) {
      this.byId.delete(d.id);
      for (const slot of d.slots.values()) {
        if (slot.shadow) for (const s of slot.shadow.getDescendants()) this.byId.delete(s.id);
      }
    }
    const i = this.topBlocks.indexOf(b);
    if (i >= 0) this.topBlocks.splice(i, 1);
  }

  /** Creates blocks from saved state and adds them as a new top-level stack. */
  append(state: BlockState): Block {
    const outer = this.created;
    this.created = [];
    let b: Block;
    try {
      b = this.fromState(state, false);
    } catch (e) {
      for (const c of this.created) this.byId.delete(c.id);
      throw e;
    } finally {
      this.created = outer;
    }
    b.x = state.x ?? 0;
    b.y = state.y ?? 0;
    this.topBlocks.push(b);
    this.changed();
    return b;
  }

  private fromState(state: BlockState, shadow: boolean): Block {
    const b = this.newBlock(state.type, state.id);
    b.shadow = shadow;
    if (state.extraState && typeof state.extraState === "object") {
      b.extra = { ...b.extra, ...(state.extraState as Record<string, unknown>) };
      b.syncSlots();
    }
    for (const [name, raw] of Object.entries(state.fields ?? {})) {
      const spec = b.fieldSpec(name);
      if (!spec) continue;
      if (spec.kind === "variable") {
        const name2 = this.variableNameFrom(raw);
        if (name2) b.fields[name] = this.ensureVariable(name2);
        continue;
      }
      const v = validateField(spec, raw);
      if (v !== null && v !== undefined) b.fields[name] = v;
    }
    for (const f of b.fieldSpecs()) if (f.kind === "variable") this.ensureVariable(String(b.fields[f.name]));
    if (state.icons?.comment?.text) b.comment = state.icons.comment.text;
    const inputs = Object.entries(state.inputs ?? {});
    if (b.spec.grows) {
      inputs.sort(([m], [n]) => byListInput(m, n)).forEach((entry, i) => (entry[0] = listInput(i)));
      b.extra = { count: inputs.length };
      b.syncSlots();
    }
    for (const [name, input] of inputs) {
      const slot = b.slots.get(name);
      const part = b.getInput(name);
      if (!slot || !part) continue;
      const check = (child: Block) => {
        if (!canConnect(child, part.kind === "value" ? { kind: "value", check: part.check } : { kind: "statement" }))
          throw new Error(`The block "${child.type}" can't go in input "${name}" of "${b.type}".`);
      };
      if (input.shadow && !(b.spec.grows && input.block)) {
        slot.shadow = this.fromState(input.shadow, true);
        check(slot.shadow);
        slot.shadow.parent = b;
        slot.shadow.parentInput = name;
      }
      if (input.block) {
        slot.block = this.fromState(input.block, false);
        check(slot.block);
        slot.block.parent = b;
        slot.block.parentInput = name;
      }
    }
    if (state.next?.block && b.spec.next) {
      const n = this.fromState(state.next.block, false);
      if (!canConnect(n, { kind: "next" })) throw new Error(`The block "${n.type}" can't follow "${b.type}".`);
      b.next = n;
      n.parent = b;
      n.parentInput = null;
    }
    return b;
  }

  private pendingVariables = new Map<string, string>();

  private variableNameFrom(raw: unknown): string | null {
    if (typeof raw === "string") return this.pendingVariables.get(raw) ?? raw;
    if (raw && typeof raw === "object") {
      const r = raw as { id?: string; name?: string };
      if (r.name) return r.name;
      if (r.id) return this.pendingVariables.get(r.id) ?? this.variableById(r.id) ?? r.id;
    }
    return null;
  }

  private variableById(id: string) {
    for (const [name, vid] of this.variableIds) if (vid === id) return name;
    return null;
  }

  clear() {
    this.topBlocks = [];
    this.byId.clear();
    this.variables = [];
    this.changed();
  }

  /** Brings saved state from older versions up to date before it's loaded. */
  static upgrade: (json: WorkspaceState) => WorkspaceState = (json) => json;

  /** Replaces the program. Blocks it has in common with the current one stay the same objects, so only what differs is redrawn. */
  load(json: WorkspaceState) {
    json = Workspace.upgrade(json);
    this.batch++;
    try {
      this.topBlocks = [];
      this.previous = this.byId;
      this.byId = new Map();
      this.variables = [];
      this.pendingVariables = new Map();
      for (const v of json.variables ?? []) {
        this.pendingVariables.set(v.id, v.name);
        this.variableIds.set(v.name, v.id);
        this.ensureVariable(v.name);
      }
      for (const s of json.blocks?.blocks ?? []) this.append(s);
      this.pendingVariables = new Map();
    } finally {
      this.previous = null;
      this.batch--;
    }
    this.changed();
  }

  save(): WorkspaceState {
    const blocks = this.topBlocks.map((b) => this.toState(b, true));
    const used = new Set(this.usedVariables());
    const variables = this.variables.filter((v) => used.has(v)).map((name) => ({ name, id: this.variableId(name) }));
    const out: WorkspaceState = { blocks: { languageVersion: 0, blocks } };
    if (variables.length) out.variables = variables;
    return out;
  }

  toState(b: Block, coords = false): BlockState {
    const s: BlockState = { type: b.type, id: b.id };
    if (coords) {
      s.x = Math.round(b.x);
      s.y = Math.round(b.y);
    }
    if (b.spec.defaultExtra) s.extraState = { ...b.extra };
    if (b.comment) s.icons = { comment: { text: b.comment, pinned: false } };
    const fields: Record<string, unknown> = {};
    for (const f of b.fieldSpecs()) {
      const v = b.fields[f.name];
      fields[f.name] = f.kind === "variable" ? { id: this.variableId(String(v)) } : v;
    }
    if (Object.keys(fields).length) s.fields = fields;
    const inputs: Record<string, InputState> = {};
    for (const p of b.inputParts()) {
      const slot = b.slots.get(p.name);
      if (!slot || (!slot.block && !slot.shadow)) continue;
      const i: InputState = {};
      if (slot.shadow) i.shadow = this.toState(slot.shadow);
      if (slot.block) i.block = this.toState(slot.block);
      inputs[p.name] = i;
    }
    if (Object.keys(inputs).length) s.inputs = inputs;
    if (b.next) s.next = { block: this.toState(b.next) };
    return s;
  }

  // ---------- editing ----------

  /** Unhooks a block (and, for statements, everything after it) from where it sits, making it a top-level stack. */
  detach(b: Block) {
    const p = b.parent;
    if (!p) return;
    if (b.parentInput === null) p.next = null;
    else {
      const slot = p.slots.get(b.parentInput);
      if (slot?.block === b) slot.block = null;
      else if (slot?.shadow === b) {
        slot.shadow = null;
        b.shadow = false;
      }
      p.fitList();
    }
    b.parent = null;
    b.parentInput = null;
    this.topBlocks.push(b);
    this.changed();
  }

  /** Removes a block from its stack, joining the blocks before and after it. */
  extract(b: Block) {
    const after = b.next;
    if (after) {
      b.next = null;
      after.parent = null;
    }
    const p = b.parent;
    const input = b.parentInput;
    if (p) this.detach(b);
    if (after) {
      if (p && input === null) this.attachNext(p, after);
      else if (p && input !== null) this.attachInput(p, input, after);
      else {
        after.x = b.x;
        after.y = b.y;
        this.topBlocks.push(after);
      }
    }
    this.changed();
  }

  /** Moves a statement one place up or down, going in and out of the blocks it passes, as one undo step. False when there's nowhere to go. */
  moveStep(b: Block, direction: "up" | "down"): boolean {
    if (!b.spec.previous || !b.spec.next) return false;
    const spot = direction === "up" ? spotUp(b) : spotDown(b);
    if (!spot) return false;
    this.transact(() => {
      this.extract(b);
      if (spot.kind === "in") this.attachInput(spot.block, spot.name, b);
      else if (spot.kind === "after") this.attachNext(spot.block, b);
      else {
        b.x = spot.block.x;
        b.y = spot.block.y;
        this.attachNext(b, spot.block);
      }
    });
    return true;
  }

  private unlinkTop(b: Block) {
    const i = this.topBlocks.indexOf(b);
    if (i >= 0) this.topBlocks.splice(i, 1);
  }

  private lastInStack(b: Block) {
    let last = b;
    while (last.next) last = last.next;
    return last;
  }

  /** Puts stack `b` after `prev`, moving whatever followed `prev` to the end of `b`. */
  attachNext(prev: Block, b: Block) {
    if (b.parent) this.detach(b);
    this.unlinkTop(b);
    const rest = prev.next;
    prev.next = b;
    b.parent = prev;
    b.parentInput = null;
    if (rest) {
      const last = this.lastInStack(b);
      if (last.spec.next) {
        last.next = rest;
        rest.parent = last;
      } else {
        rest.parent = null;
        rest.x = b.x;
        rest.y = b.y + 40;
        this.topBlocks.push(rest);
      }
    }
    this.changed();
  }

  /** Plugs `b` into input `name` of `parent`. A statement stack goes before what's there; a value replaces it. */
  attachInput(parent: Block, name: string, b: Block) {
    let slot = parent.slots.get(name);
    if (!slot) return;
    if (b.parent) this.detach(b);
    // Taking `b` out of this same list renames the inputs after it, and replaces the empty one.
    [name, slot] = [...parent.slots].find(([, s]) => s === slot) ?? [...parent.slots].at(-1)!;
    this.unlinkTop(b);
    const part = parent.getInput(name);
    const old = slot.block;
    slot.block = b;
    if (parent.spec.grows && slot.shadow) {
      this.removeTree(slot.shadow);
      slot.shadow = null;
    }
    b.parent = parent;
    b.parentInput = name;
    if (old) {
      old.parent = null;
      old.parentInput = null;
      if (part?.kind === "statement") {
        const last = this.lastInStack(b);
        if (last.spec.next) {
          last.next = old;
          old.parent = last;
        } else this.topBlocks.push(old);
      } else {
        old.x = parent.getRootBlock().x + 20;
        old.y = parent.getRootBlock().y - 40;
        this.topBlocks.push(old);
      }
    }
    parent.fitList();
    this.changed();
  }

  /** Deletes a block and everything inside it. With `heal`, the blocks after it close the gap. */
  deleteBlock(b: Block, heal = false) {
    if (!b.movable) return;
    if (heal) this.extract(b);
    else if (b.parent) this.detach(b);
    this.removeTree(b);
    this.changed();
  }

  /** Changes saved state that decides a block's inputs. Blocks in inputs that go away become loose stacks. */
  setExtra(b: Block, extra: Record<string, unknown>) {
    const before = [...b.slots];
    b.extra = { ...extra };
    const names = new Set(b.inputParts().map((p) => p.name));
    const root = b.getRootBlock();
    let dy = 0;
    for (const [name, slot] of before) {
      if (names.has(name) || !slot.block) continue;
      const c = slot.block;
      this.detach(c);
      c.x = root.x + LOOSE_OFFSET;
      c.y = root.y + dy;
      dy += LOOSE_OFFSET / 4;
    }
    b.syncSlots();
    this.changed();
  }

  moveTo(b: Block, x: number, y: number) {
    b.x = x;
    b.y = y;
    this.changed();
  }

  /** A copy of a block and what's inside it, plus the blocks after it if `withRest`, as saved state with fresh ids. */
  copyState(b: Block, withRest = false): BlockState {
    const s = this.toState(b);
    if (!withRest) delete s.next;
    const strip = (st: BlockState) => {
      delete st.id;
      for (const i of Object.values(st.inputs ?? {})) {
        if (i.block) strip(i.block);
        if (i.shadow) strip(i.shadow);
      }
      if (st.next) strip(st.next.block);
    };
    strip(s);
    return s;
  }
}
