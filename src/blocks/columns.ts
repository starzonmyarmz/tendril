import type { FieldInfo } from "../data/schema";
import type { BlockState } from "./engine/model";
import { fieldSpecs, getSpec } from "./engine/spec";

/** A block from the toolbox, reading the columns of the sketch's data that suit it best. */
export function withColumns<T extends BlockState>(state: T, columns: FieldInfo[]): T {
  const spec = getSpec(state.type);
  const fields: Record<string, unknown> = {};
  for (const f of spec ? fieldSpecs(spec) : []) {
    if (f.kind !== "column") continue;
    const fit = f.prefers.flatMap((kind) => columns.filter((c) => c.kind === kind))[0];
    if (fit) fields[f.name] = fit.name;
  }
  return Object.keys(fields).length ? { ...state, fields: { ...fields, ...state.fields } } : state;
}
