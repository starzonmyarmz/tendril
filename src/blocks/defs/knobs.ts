import { fmt, Order } from "../generator";
import { styleFor } from "../theme";
import type { Block, BlockState, Workspace, WorkspaceState } from "../engine/model";
import { doInput, paletteCode, paletteSwatches, statement, type BlockModule } from "./shared";

const style = styleFor("knobs");

/** "dot size" → "dotSize": knob names become `P.<name>` in code. */
export function knobName(raw: string) {
  const words = raw
    .replace(/[^A-Za-z0-9 _]/g, " ")
    .trim()
    .split(/[\s_]+/)
    .filter(Boolean);
  if (!words.length) return null;
  const name = words.map((w, i) => (i === 0 ? w[0].toLowerCase() + w.slice(1) : w[0].toUpperCase() + w.slice(1))).join("");
  return /^\d/.test(name) ? `knob${name}` : name;
}

/** The block that holds the sketch's knobs: it compiles to `const P = params({ … })`. */
export const KNOB_LIST = "knob_list";
/** Blocks that declare a knob. They only go inside the knobs block. */
export const KNOB_DECLARATIONS = new Set(["knob_number", "knob_color", "knob_palette"]);

const nameField = (text: string) => ({ type: "field_input", name: "NAME", text, spellcheck: false, validate: (v: string) => knobName(v) ?? null });

export const knobsModule: BlockModule = {
  key: "knobs",
  name: "Knobs",
  blocks: [
    { type: KNOB_LIST, message0: "knobs", message1: "%1", args1: [doInput()], style },
    {
      type: "knob_number",
      message0: "knob %1 %2 from %3 to %4",
      args0: [
        nameField("size"),
        { type: "field_number", name: "VALUE", value: 80 },
        { type: "field_number", name: "MIN", value: 10 },
        { type: "field_number", name: "MAX", value: 200 },
      ],
      ...statement,
      style,
    },
    {
      type: "knob_color",
      message0: "color knob %1 %2",
      args0: [nameField("ink"), { type: "field_swatch", name: "COLOR", colour: "#1a1917" }],
      ...statement,
      style,
    },
    {
      type: "knob_palette",
      message0: "palette knob %1 %2 %3 %4 %5 %6",
      args0: [
        nameField("palette"),
        ...paletteSwatches,
      ],
      ...statement,
      style,
    },
    { type: "knob_get", message0: "%1", args0: [{ type: "field_knob", name: "NAME", knob: "size" }], output: null, style },
  ],
  generators: {
    [KNOB_LIST]: () => "",
    knob_number: (b, g) => {
      let min = Number(b.getFieldValue("MIN"));
      let max = Number(b.getFieldValue("MAX"));
      if (min > max) [min, max] = [max, min];
      const value = Math.min(max, Math.max(min, Number(b.getFieldValue("VALUE"))));
      const whole = [min, max, value].every(Number.isInteger);
      return g.knob(b, `{ ${whole ? 'type: "int", ' : ""}min: ${fmt(min)}, max: ${fmt(max)}, value: ${fmt(value)} }`);
    },
    knob_color: (b, g) => g.knob(b, JSON.stringify(b.getFieldValue("COLOR"))),
    knob_palette: (b, g) => g.knob(b, paletteCode(b)),
    knob_get: (b, g) => {
      const name = String(b.getFieldValue("NAME"));
      if (!g.knobReads.includes(name)) g.knobReads.push(name);
      return [`P.${name}`, Order.MEMBER];
    },
  },
  toolbox: [
    { kind: "block", type: "knob_number", fields: { NAME: "size" } },
    { kind: "block", type: "knob_number", fields: { NAME: "count", VALUE: 12, MIN: 1, MAX: 60 } },
    { kind: "block", type: "knob_color", fields: { NAME: "ink" } },
    { kind: "block", type: "knob_palette", fields: { NAME: "palette" } },
  ],
};

export function knobList(ws: Workspace): Block | null {
  return ws.getTopBlocks().find((b) => b.type === KNOB_LIST) ?? null;
}

/** Names of the knobs the knobs block declares, in order. */
export function knobNames(ws: Workspace): string[] {
  const names: string[] = [];
  for (let b = knobList(ws)?.getInputTargetBlock("DO") ?? null; b; b = b.next) {
    const name = KNOB_DECLARATIONS.has(b.type) ? String(b.getFieldValue("NAME")) : null;
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

const KNOB_TYPES: Record<string, string> = { knob_number: "Number", knob_color: "Colour", knob_palette: "Palette" };

/** What a knob's block can be used as, from the knob block that declares it (null when there isn't one). */
export function knobOutput(ws: Workspace, name: string): string[] | null {
  for (let b = knobList(ws)?.getInputTargetBlock("DO") ?? null; b; b = b.next) {
    if (KNOB_TYPES[b.type] && b.getFieldValue("NAME") === name) return [KNOB_TYPES[b.type]];
  }
  return null;
}

/** `base`, or `base2`, `base3`, … when a knob already has that name. */
export function uniqueKnobName(ws: Workspace, base: string) {
  const taken = new Set(knobNames(ws));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

const HAT_HEIGHT = 56;
const KNOB_HEIGHT = 46;
const GAP = 32;

/** The knobs block, added above the other blocks when the sketch has none yet. */
export function ensureKnobList(ws: Workspace): Block {
  const existing = knobList(ws);
  if (existing) return existing;
  const tops = ws.getTopBlocks();
  const x = tops.length ? Math.min(...tops.map((b) => b.x)) : 0;
  const y = tops.length ? Math.min(...tops.map((b) => b.y)) - HAT_HEIGHT - KNOB_HEIGHT - GAP : 0;
  return ws.append({ type: KNOB_LIST, x, y });
}

/** Moves a knob block to the end of the knobs block, moving the stacks below down to make room. */
export function addToKnobList(ws: Workspace, knob: Block) {
  const list = ensureKnobList(ws);
  for (const b of ws.getTopBlocks()) if (b !== list && b !== knob && b.y > list.y) b.y += KNOB_HEIGHT;
  let last = list.getInputTargetBlock("DO");
  if (!last) return ws.attachInput(list, "DO", knob);
  while (last.getNextBlock()) last = last.getNextBlock()!;
  ws.attachNext(last, knob);
}

// ---------- reading older blocks.json ----------

/**
 * Brings saved blocks up to date. Knob blocks used to sit right where their value was used; now the
 * knobs block declares them and a knob's name block stands in for it. The old `code_params` hat is the
 * knobs block. Returns `json` itself when there's nothing to change. `order` lists knob names in the order
 * the code reads them, which was the order the old code declared them in.
 */
export function upgradeKnobs(json: WorkspaceState, order: string[] = []): WorkspaceState {
  const tops = json.blocks?.blocks;
  if (!tops?.length) return json;
  let changed = false;
  const renamed = tops.map((t) => {
    if (t.type !== "code_params") return t;
    changed = true;
    return { ...t, type: KNOB_LIST };
  });
  const declared = new Map<string, BlockState>();
  const visit = (s: BlockState): BlockState => {
    let inputs = s.inputs;
    if (inputs && s.type !== KNOB_LIST) {
      const next: NonNullable<BlockState["inputs"]> = {};
      for (const [name, input] of Object.entries(inputs)) {
        const lift = (child: BlockState | undefined) => {
          if (!child) return child;
          if (!KNOB_DECLARATIONS.has(child.type)) return visit(child);
          changed = true;
          const knob = String(child.fields?.NAME ?? "");
          if (!declared.has(knob)) declared.set(knob, { type: child.type, ...(child.id ? { id: child.id } : {}), ...(child.fields ? { fields: child.fields } : {}) });
          return { type: "knob_get", fields: { NAME: knob } };
        };
        next[name] = { ...(input.shadow ? { shadow: lift(input.shadow) } : {}), ...(input.block ? { block: lift(input.block) } : {}) };
      }
      inputs = next;
    }
    const after = s.next?.block ? { block: visit(s.next.block) } : undefined;
    return { ...s, ...(inputs ? { inputs } : {}), ...(after ? { next: after } : {}) };
  };
  const upgraded = renamed.map(visit);
  if (!changed) return json;

  if (declared.size) {
    const rankOf = (d: BlockState) => order.indexOf(String(d.fields?.NAME)) >>> 0;
    const decls = [...declared.values()].sort((a, b) => rankOf(a) - rankOf(b));
    const at = upgraded.findIndex((t) => t.type === KNOB_LIST);
    if (at >= 0) upgraded[at] = { ...upgraded[at], inputs: { ...upgraded[at].inputs, DO: { block: chainAfter(upgraded[at].inputs?.DO?.block, decls) } } };
    else {
      const x = Math.min(...upgraded.map((t) => t.x ?? 0));
      const y = Math.min(...upgraded.map((t) => t.y ?? 0)) - HAT_HEIGHT - decls.length * KNOB_HEIGHT - GAP;
      upgraded.unshift({ type: KNOB_LIST, x, y, inputs: { DO: { block: chainAfter(undefined, decls) } } });
    }
  }
  return { ...json, blocks: { ...json.blocks, blocks: upgraded } };
}

/** `first`'s stack with `more` added at the end. */
function chainAfter(first: BlockState | undefined, more: BlockState[]): BlockState {
  const all: BlockState[] = [];
  for (let s = first; s; s = s.next?.block) all.push(s);
  all.push(...more);
  let out: BlockState | undefined;
  for (let i = all.length - 1; i >= 0; i--) {
    const { next: _, ...rest } = all[i];
    out = out ? { ...rest, next: { block: out } } : rest;
  }
  return out!;
}
