import { describe, expect, test } from "vitest";
import { loadDataText, parseCsv } from "./schema";

describe("parseCsv", () => {
  test("reads quoted fields, escaped quotes and CRLF line endings", () => {
    const text = 'name,note\r\n"Smith, Jo","said ""hi"""\r\n';
    expect(parseCsv(text)).toEqual([{ name: "Smith, Jo", note: 'said "hi"' }]);
  });

  test("detects semicolon and tab delimiters", () => {
    expect(parseCsv("a;b\n1;2\n")).toEqual([{ a: 1, b: 2 }]);
    expect(parseCsv("a\tb\n1\t2\n")).toEqual([{ a: 1, b: 2 }]);
  });

  test("coerces numbers, thousands separators, booleans and blanks", () => {
    expect(parseCsv('n,big,flag,empty\n-1.5e3,"1,200",TRUE,\n')).toEqual([{ n: -1500, big: 1200, flag: true, empty: null }]);
  });

  test("names blank headers and skips blank rows", () => {
    expect(parseCsv("a,\n1,2\n,\n")).toEqual([{ a: 1, column2: 2 }]);
  });
});

describe("loadDataText", () => {
  test("finds the largest array of records nested in an object", () => {
    const text = JSON.stringify({ meta: { tags: [{ t: 1 }] }, data: { items: [{ x: 1 }, { x: 2 }] } });
    const { records, schema } = loadDataText("data.json", text);
    expect(records).toEqual([{ x: 1 }, { x: 2 }]);
    expect(schema.recordsPath).toEqual(["data", "items"]);
    expect(schema.shape).toBe("records");
  });

  test("flattens trees with their depth and parent", () => {
    const text = JSON.stringify({ name: "root", children: [{ name: "a", children: [{ name: "b" }] }] });
    const { records, schema } = loadDataText("tree.json", text);
    expect(schema).toMatchObject({ shape: "tree", childrenKey: "children", depth: 3 });
    expect(records).toEqual([
      { name: "root", depth: 0, parent: null, childCount: 1 },
      { name: "a", depth: 1, parent: "root", childCount: 1 },
      { name: "b", depth: 2, parent: "a", childCount: 0 },
    ]);
  });

  test("turns a list of plain values into indexed records", () => {
    const { records, schema } = loadDataText("values.json", "[3, 1, 2]");
    expect(records[1]).toEqual({ index: 1, value: 1 });
    expect(schema.shape).toBe("values");
  });

  test("turns an object of numbers into key/value records", () => {
    expect(loadDataText("counts.json", '{"a": 1, "b": 2}').records).toEqual([
      { key: "a", value: 1 },
      { key: "b", value: 2 },
    ]);
  });

  test("reads text that doesn't look like JSON as CSV", () => {
    expect(loadDataText("paste", "a,b\n1,2\n").records).toEqual([{ a: 1, b: 2 }]);
  });

  test("infers field kinds", () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({
      lat: 40 + i / 10,
      lng: -70 - i / 10,
      year: 2000 + i,
      when: `2025-01-${String((i % 28) + 1).padStart(2, "0")}`,
      group: ["a", "b", "c"][i % 3],
      ok: i % 2 === 0,
      label: `A long and unique description number ${i}`,
      tags: [i],
    }));
    const kinds = Object.fromEntries(loadDataText("rows.json", JSON.stringify(rows)).schema.fields.map((f) => [f.name, f.kind]));
    expect(kinds).toEqual({ lat: "lat", lng: "lon", year: "date", when: "date", group: "category", ok: "boolean", label: "text", tags: "array" });
  });
});
