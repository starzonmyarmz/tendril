import { beforeEach, describe, expect, test, vi } from "vitest";
import { setState } from "../state/store";
import { loadDataText } from "./schema";
import { sketchData, tidyRecords } from "./store";

vi.mock("../lib/backend", () => ({ inTauri: false, backend: {} }));

function open(files: Record<string, string>, dataFile?: string) {
  setState({ current: { id: "sketch", path: "", files, meta: { title: "Sketch", seed: 1, dataFile } } });
}

beforeEach(() => setState({ current: null }));

describe("sketchData", () => {
  test("is null without a sketch, without data and when the data can’t be read", () => {
    expect(sketchData()).toBeNull();
    open({});
    expect(sketchData()).toBeNull();
    open({ "data.json": "{ not json" });
    expect(sketchData()).toBeNull();
  });

  test("reads back rows that were loaded from a CSV file", () => {
    const rows = tidyRecords(loadDataText("trips.csv", "city,visits\nOslo,3\nRome,9\n").records);
    open({ "data.json": JSON.stringify(rows) }, "trips.csv");
    const data = sketchData()!;
    expect(data.fileName).toBe("trips.csv");
    expect(data.records).toEqual([
      { city: "Oslo", visits: 3 },
      { city: "Rome", visits: 9 },
    ]);
    expect(data.schema.fields.map((f) => f.name)).toEqual(["city", "visits"]);
  });

  test("keeps a list of records as the sketch sees it, even when it looks like a tree", () => {
    const rows = [{ name: "a", items: [{ name: "b" }] }, { name: "c", items: [] }];
    open({ "data.json": JSON.stringify(rows) });
    expect(sketchData()!.records).toEqual(rows);
  });

  test("is the same object until the data changes", () => {
    open({ "data.json": '[{"a":1}]' });
    const first = sketchData();
    expect(sketchData()).toBe(first);
    open({ "data.json": '[{"a":2}]' });
    expect(sketchData()!.records).toEqual([{ a: 2 }]);
  });
});
