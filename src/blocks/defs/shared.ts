import type { CategoryKey } from "../theme";
import type { GenFn } from "../generator";

/** A Blockly JSON block definition (see Blockly's defineBlocksWithJsonArray). */
export type BlockDef = { type: string } & Record<string, unknown>;

/** Serialized input state, as used in toolbox entries and workspace JSON. */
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
  icons?: { comment?: { text: string; pinned: boolean } };
}

/** A toolbox entry: a block type plus the default inputs it's dragged out with. */
export interface ToolboxBlock {
  kind: "block";
  type: string;
  fields?: Record<string, unknown>;
  inputs?: Record<string, InputState>;
}

/**
 * A category of blocks: definitions, code generators and toolbox entries.
 * Add a module to MODULES in ./index.ts to make it available.
 */
export interface BlockModule {
  key: CategoryKey;
  name: string;
  blocks: BlockDef[];
  generators: Record<string, GenFn>;
  toolbox: Array<ToolboxBlock | { kind: "label"; text: string } | { kind: "sep"; gap?: number }>;
}

export const num = (v: number): InputState => ({ shadow: { type: "math_number", fields: { NUM: v } } });
export const hex = (v: string): InputState => ({ shadow: { type: "color_value", fields: { COLOR: v } } });
export const canvasValue = (v: "width" | "height" | "cx" | "cy"): InputState => ({ shadow: { type: "canvas_value", fields: { WHICH: v } } });
export const varGet = (name: string): InputState => ({ block: { type: "variables_get", fields: { VAR: { name } } } });

export const entry = (type: string, inputs?: Record<string, InputState>, fields?: Record<string, unknown>): ToolboxBlock => ({
  kind: "block",
  type,
  ...(inputs ? { inputs } : {}),
  ...(fields ? { fields } : {}),
});

export const statement = { previousStatement: null, nextStatement: null };
export const numberInput = (name: string) => ({ type: "input_value", name, check: "Number" });
export const colorInput = (name: string) => ({ type: "input_value", name, check: ["Colour", "String"] });
export const anyInput = (name: string) => ({ type: "input_value", name });
export const doInput = (name = "DO") => ({ type: "input_statement", name });
export const variable = (name: string, v: string) => ({ type: "field_variable", name, variable: v });
