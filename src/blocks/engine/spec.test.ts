import { describe, expect, test } from "vitest";
import { fieldSpecs, inputParts, parseDef, parseMessage, toCheck, type BlockSpec } from "./spec";

describe("toCheck", () => {
  test("keeps null and undefined as 'anything'", () => {
    expect(toCheck(null)).toBeNull();
    expect(toCheck(undefined)).toBeNull();
  });

  test("wraps a single type in an array", () => {
    expect(toCheck("Number")).toEqual(["Number"]);
  });

  test("stringifies each entry of an array", () => {
    expect(toCheck(["Colour", "String"])).toEqual(["Colour", "String"]);
  });
});

describe("parseMessage", () => {
  test("turns text between placeholders into labels", () => {
    const parts = parseMessage("circle at x %1 y %2", [
      { type: "input_value", name: "X", check: "Number" },
      { type: "input_value", name: "Y", check: "Number" },
    ]);
    expect(parts).toEqual([
      { kind: "label", text: "circle at x" },
      { kind: "value", name: "X", check: ["Number"] },
      { kind: "label", text: "y" },
      { kind: "value", name: "Y", check: ["Number"] },
    ]);
  });

  test("uses a null check for value inputs without one", () => {
    expect(parseMessage("%1", [{ type: "input_value", name: "A" }])).toEqual([{ kind: "value", name: "A", check: null }]);
  });

  test("keeps statement inputs and drops dummy and end-row args", () => {
    const parts = parseMessage("%1 %2 %3", [{ type: "input_dummy" }, { type: "input_statement", name: "DO" }, { type: "input_end_row" }]);
    expect(parts).toEqual([{ kind: "statement", name: "DO" }]);
  });

  test("reads field args through parseField", () => {
    const parts = parseMessage("size %1", [{ type: "field_number", name: "N", value: 2 }]);
    expect(parts[1]).toMatchObject({ kind: "field", field: { kind: "number", name: "N", default: 2 } });
  });

  test("turns non-empty label fields into labels and drops empty ones", () => {
    const parts = parseMessage("%1 %2", [
      { type: "field_label", text: " px " },
      { type: "field_label_serializable", text: "  " },
    ]);
    expect(parts).toEqual([{ kind: "label", text: "px" }]);
  });

  test("skips placeholders with no matching arg and unknown arg types", () => {
    expect(parseMessage("a %2 b", [{ type: "input_dummy" }])).toEqual([
      { kind: "label", text: "a" },
      { kind: "label", text: "b" },
    ]);
    expect(parseMessage("%1", [{ type: "field_mystery", name: "M" }])).toEqual([]);
  });

  test("handles placeholders with more than one digit", () => {
    const args = Array.from({ length: 10 }, (_, i) => ({ type: "input_value", name: `A${i + 1}` }));
    const parts = parseMessage("%10", args);
    expect(parts).toEqual([{ kind: "value", name: "A10", check: null }]);
  });
});

describe("parseDef", () => {
  test("reads connections: statement blocks have previous and next but no output", () => {
    const spec = parseDef({ type: "t", message0: "go", previousStatement: null, nextStatement: null });
    expect(spec).toMatchObject({ previous: true, next: true, output: undefined });
  });

  test("a block with output null accepts any use, one with a type is checked", () => {
    expect(parseDef({ type: "t", message0: "x", output: null }).output).toBeNull();
    expect(parseDef({ type: "t", message0: "x", output: "Number" }).output).toEqual(["Number"]);
    expect(parseDef({ type: "t", message0: "x" }).output).toBeUndefined();
  });

  test("a hat block has neither previous nor next", () => {
    const spec = parseDef({ type: "t", message0: "draw" });
    expect(spec).toMatchObject({ previous: false, next: false });
  });

  test("puts every statement input on its own row", () => {
    const spec = parseDef({
      type: "t",
      message0: "repeat %1 then %2 end %3",
      args0: [{ type: "input_value", name: "N" }, { type: "input_statement", name: "DO" }, { type: "field_checkbox", name: "C" }],
    });
    expect(spec.rows.map((r) => r.map((p) => p.kind))).toEqual([["label", "value", "label"], ["statement"], ["label", "field"]]);
  });

  test("concatenates rows from message0, message1, ... until one is missing", () => {
    const spec = parseDef({
      type: "t",
      message0: "first",
      message1: "second %1",
      args1: [{ type: "input_value", name: "A" }],
      message3: "ignored",
    });
    expect(spec.rows).toEqual([[{ kind: "label", text: "first" }], [{ kind: "label", text: "second" }, { kind: "value", name: "A", check: null }]]);
  });

  test("maps style names to categories", () => {
    expect(parseDef({ type: "t", message0: "x", style: "tendril_shapes" }).category).toBe("shapes");
    expect(parseDef({ type: "t", message0: "x", style: "loop_blocks" }).category).toBe("repeat");
    expect(parseDef({ type: "t", message0: "x", style: "colour_blocks" }).category).toBe("color");
    expect(parseDef({ type: "t", message0: "x", style: "unknown" }).category).toBe("math");
    expect(parseDef({ type: "t", message0: "x" }).category).toBe("math");
  });

  test("keeps string tooltips and help URLs only", () => {
    const spec = parseDef({ type: "t", message0: "x", tooltip: "tip", helpUrl: 5 });
    expect(spec.tooltip).toBe("tip");
    expect(spec.helpUrl).toBeUndefined();
  });
});

describe("fieldSpecs and inputParts", () => {
  const base: BlockSpec = {
    type: "t",
    category: "math",
    rows: [[{ kind: "label", text: "a" }, { kind: "value", name: "V", check: null }, { kind: "field", field: { kind: "checkbox", name: "C", default: "FALSE" } }]],
    previous: false,
    next: false,
  };

  test("pull fields and inputs out of the static rows", () => {
    expect(fieldSpecs(base).map((f) => f.name)).toEqual(["C"]);
    expect(inputParts(base).map((p) => p.name)).toEqual(["V"]);
  });

  test("use rowsFor with the block's extra state when the spec has it", () => {
    const spec: BlockSpec = { ...base, rowsFor: (extra) => [[{ kind: "statement", name: `S${extra.n}` }]] };
    expect(inputParts(spec, { n: 3 }).map((p) => p.name)).toEqual(["S3"]);
    expect(fieldSpecs(spec, { n: 3 })).toEqual([]);
  });
});
