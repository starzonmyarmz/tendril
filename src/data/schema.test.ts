import { describe, expect, test } from "vitest";
import { loadDataText, parseCsv } from "./schema";

describe("parseCsv", () => {
  test("reads quoted fields, escaped quotes and CRLF line endings", () => {
    const text = 'name,note\r\n"Smith, Jo","said ""hi"""\r\n';
    expect(parseCsv(text)).toEqual([{ name: "Smith, Jo", note: 'said "hi"' }]);
  });

  test("reads files that mix line endings", () => {
    const rows = [
      { a: 1, b: 2 },
      { a: 3, b: 4 },
    ];
    expect(parseCsv("a,b\r\n1,2\n3,4\n")).toEqual(rows);
    expect(parseCsv("a,b\n1,2\r3,4\n")).toEqual(rows);
  });

  test("detects semicolon, tab and pipe delimiters", () => {
    expect(parseCsv("a;b\n1;2\n")).toEqual([{ a: 1, b: 2 }]);
    expect(parseCsv("a\tb\n1\t2\n")).toEqual([{ a: 1, b: 2 }]);
    expect(parseCsv("a|b\n1|2\n")).toEqual([{ a: 1, b: 2 }]);
  });

  test("reads headers named like an object's built-in properties", () => {
    expect(parseCsv("a,constructor\n1\n")).toEqual([{ a: 1, constructor: null }]);
    expect(parseCsv("a,__proto__\n1,2\n")[0].a).toBe(1);
  });

  test("coerces numbers, thousands separators, booleans and blanks", () => {
    expect(parseCsv('n,big,flag,empty\n-1.5e3,"1,200",TRUE,\n')).toEqual([{ n: -1500, big: 1200, flag: true, empty: null }]);
  });

  describe("numbers in semicolon-separated files", () => {
    const column = (...values: string[]) => parseCsv(`name;n\n${values.map((v) => `x;${v}`).join("\n")}\n`).map((r) => r.n);

    test("reads commas as decimals", () => {
      expect(column("1,5", "-0,25", "2,5e3", "7")).toEqual([1.5, -0.25, 2500, 7]);
      expect(parseCsv("a;b\n1,5;2,5\n3,5;4,5\n")).toEqual([
        { a: 1.5, b: 2.5 },
        { a: 3.5, b: 4.5 },
      ]);
    });

    test("reads 1,200 as a decimal when nothing else in the file settles it", () => {
      expect(column("1,200", "3")).toEqual([1.2, 3]);
    });

    test.each([
      ["1.5", 1.5],
      ["1,200.50", 1200.5],
      ["1,200,000", 1200000],
    ])("keeps commas as thousands separators when the file has %s", (value, number) => {
      expect(column("1,200", value)).toEqual([1200, number]);
    });

    test("doesn't take a list such as 1,2,3 as a sign of thousands separators", () => {
      expect(column("1,200", "1,2,3")[0]).toBe(1.2);
      expect(column("1,5", "1.200", "1,2,3").slice(0, 2)).toEqual([1.5, 1200]);
    });

    test("reads dots as thousands separators beside decimal commas", () => {
      expect(column("1.200,50", "1.200", "1.200.000")).toEqual([1200.5, 1200, 1200000]);
    });

    test("keeps dots as decimals when no number has a decimal comma", () => {
      expect(column("52.520", "13.405")).toEqual([52.52, 13.405]);
    });

    test("reads each number as written when the file mixes both", () => {
      expect(column("1,5", "1.5")).toEqual([1.5, 1.5]);
    });
  });

  test("keeps commas as thousands separators in tab-separated files", () => {
    expect(parseCsv("a\tb\n1,200\t2\n")).toEqual([{ a: 1200, b: 2 }]);
  });

  test("names blank headers and skips blank rows", () => {
    expect(parseCsv("a,\n1,2\n,\n")).toEqual([{ a: 1, column2: 2 }]);
    expect(parseCsv("\n,\na,b\n1,2\n")).toEqual([{ a: 1, b: 2 }]);
  });

  test("keeps a quote in the middle of a field, and the rows after it", () => {
    expect(parseCsv('size,item\n5" pipe,a\n6,b\n')).toEqual([
      { size: '5" pipe', item: "a" },
      { size: 6, item: "b" },
    ]);
  });

  test("ignores delimiters inside a quoted header", () => {
    expect(parseCsv('"a;b;c",d\n1,2\n')).toEqual([{ "a;b;c": 1, d: 2 }]);
  });

  test("keeps every column when headers repeat", () => {
    expect(parseCsv("x,x\n1,2\n")).toEqual([{ x: 1, x_1: 2 }]);
  });

  test("fills in short rows and drops values past the last header", () => {
    expect(parseCsv("a,b\n1\n1,2,3\n")).toEqual([
      { a: 1, b: null },
      { a: 1, b: 2 },
    ]);
  });

  test("reads a single column", () => {
    expect(parseCsv("a\n1\n2\n")).toEqual([{ a: 1 }, { a: 2 }]);
  });

  test("returns nothing for empty text or a header alone", () => {
    expect(parseCsv("")).toEqual([]);
    expect(parseCsv("a,b\n")).toEqual([]);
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
