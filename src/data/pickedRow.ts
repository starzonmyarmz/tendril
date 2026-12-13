import { createStore } from "../state/createStore";
import type { LoadedData } from "./schema";

const picked = createStore<{ data: LoadedData | null; row: number }>({ data: null, row: 0 });

export function pickRow(data: LoadedData, row: number) {
  picked.set({ data, row });
}

/** The row of `data` the blocks show examples for: the one picked in the data table, or the first. */
export function usePickedRow(data: LoadedData | null) {
  return picked.use((p) => (p.data === data ? p.row : 0));
}
