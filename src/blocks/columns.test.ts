import { beforeAll, describe, expect, test } from "vitest";
import { describeRows } from "../data/schema";
import { withColumns } from "./columns";
import type { BlockState } from "./engine/model";
import { ensureBlocks } from "./registry";

beforeAll(() => ensureBlocks());

const days = Array.from({ length: 30 }, (_, i) => ({ date: `2025-01-${String(i + 1).padStart(2, "0")}`, high: i / 2, sky: i % 2 ? "rain" : "clear" }));
const columns = describeRows("days.json", days)!.schema.fields;
const columnOf = (type: string, from = columns) => withColumns<BlockState>({ type }, from).fields?.FIELD;

describe("withColumns", () => {
  test("starts each data block on the first column that suits it", () => {
    expect(columnOf("data_field")).toBe("high");
    expect(columnOf("data_category")).toBe("sky");
    expect(columnOf("data_days")).toBe("date");
  });

  test("leaves the block alone when nothing suits it", () => {
    expect(columnOf("data_list_length")).toBeUndefined();
    expect(columnOf("data_field", [])).toBeUndefined();
    expect(withColumns({ type: "shape_circle" }, columns)).toEqual({ type: "shape_circle" });
  });

  test("keeps a column that's already chosen", () => {
    expect(withColumns({ type: "data_field", fields: { FIELD: "sky" } }, columns).fields).toEqual({ FIELD: "sky" });
  });
});
