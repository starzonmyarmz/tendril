import { describe, expect, test } from "vitest";
import { defaultValue, normalizeHex, parseField, validateField, type FieldSpec } from "./fields";

const number = (over: Partial<Extract<FieldSpec, { kind: "number" }>> = {}): FieldSpec => ({
  kind: "number",
  name: "N",
  default: 0,
  min: -Infinity,
  max: Infinity,
  precision: 0,
  ...over,
});

describe("normalizeHex", () => {
  test("lowercases and keeps six digit colors", () => {
    expect(normalizeHex("#A1B2C3")).toBe("#a1b2c3");
  });

  test("adds the missing hash and trims whitespace", () => {
    expect(normalizeHex("  FFAA00 ")).toBe("#ffaa00");
  });

  test("expands three digit shorthand", () => {
    expect(normalizeHex("#f0a")).toBe("#ff00aa");
    expect(normalizeHex("abc")).toBe("#aabbcc");
  });

  test.each(["", "#12345", "#1234567", "#ggg", "red", "#12 456"])("rejects %j", (v) => {
    expect(normalizeHex(v)).toBeNull();
  });

  test("rejects null and undefined", () => {
    expect(normalizeHex(null)).toBeNull();
    expect(normalizeHex(undefined)).toBeNull();
  });
});

describe("parseField", () => {
  test("reads a text field with its default and spellcheck flag", () => {
    expect(parseField({ type: "field_input", name: "T", text: "hi", spellcheck: false })).toMatchObject({ kind: "text", name: "T", default: "hi", spellcheck: false });
    expect(parseField({ type: "field_input", name: "T" })).toMatchObject({ default: "", spellcheck: true });
  });

  test("reads number limits and leaves missing ones unbounded", () => {
    expect(parseField({ type: "field_number", name: "N", value: 5, min: 1, max: 9, precision: 0.5 })).toEqual({
      kind: "number",
      name: "N",
      default: 5,
      min: 1,
      max: 9,
      precision: 0.5,
    });
    expect(parseField({ type: "field_number", name: "N" })).toEqual({ kind: "number", name: "N", default: 0, min: -Infinity, max: Infinity, precision: 0 });
  });

  test("defaults a dropdown to the value of its first option", () => {
    const options: Array<[string, string]> = [
      ["One", "1"],
      ["Two", "2"],
    ];
    expect(parseField({ type: "field_dropdown", name: "D", options })).toMatchObject({ kind: "dropdown", default: "1" });
    expect(parseField({ type: "field_dropdown", name: "D" })).toMatchObject({ default: "", options: [] });
  });

  test("reads checkbox state from booleans and TRUE strings", () => {
    expect(parseField({ type: "field_checkbox", name: "C", checked: true })).toMatchObject({ default: "TRUE" });
    expect(parseField({ type: "field_checkbox", name: "C", checked: "TRUE" })).toMatchObject({ default: "TRUE" });
    expect(parseField({ type: "field_checkbox", name: "C" })).toMatchObject({ default: "FALSE" });
  });

  test("normalizes swatch colors and falls back to the ink color", () => {
    expect(parseField({ type: "field_swatch", name: "S", colour: "#ABC" })).toMatchObject({ kind: "swatch", default: "#aabbcc" });
    expect(parseField({ type: "field_colour", name: "S", text: "ff0000" })).toMatchObject({ kind: "swatch", default: "#ff0000" });
    expect(parseField({ type: "field_swatch", name: "S", colour: "nope" })).toMatchObject({ default: "#1a1917" });
  });

  test("defaults a variable field to item", () => {
    expect(parseField({ type: "field_variable", name: "V" })).toMatchObject({ kind: "variable", default: "item" });
    expect(parseField({ type: "field_variable", name: "V", variable: "x" })).toMatchObject({ default: "x" });
  });

  test("returns null for arguments that aren't fields", () => {
    expect(parseField({ type: "input_value", name: "A" })).toBeNull();
    expect(parseField({ type: "input_statement", name: "A" })).toBeNull();
  });
});

describe("validateField for numbers", () => {
  test("passes numbers and numeric strings through", () => {
    expect(validateField(number(), 4)).toBe(4);
    expect(validateField(number(), "4.5")).toBe(4.5);
  });

  test("rejects values that aren't numbers", () => {
    expect(validateField(number(), "abc")).toBeNull();
    expect(validateField(number(), null)).toBeNull();
    expect(validateField(number(), undefined)).toBeNull();
    expect(validateField(number(), NaN)).toBeNull();
  });

  test("treats an empty string as zero", () => {
    expect(validateField(number(), "")).toBe(0);
  });

  test("strips thousands separators and reads a letter O as zero", () => {
    expect(validateField(number(), "1,000")).toBe(1000);
    expect(validateField(number(), "1O0")).toBe(100);
  });

  test("clamps to min and max", () => {
    const spec = number({ min: 16, max: 8000 });
    expect(validateField(spec, 3)).toBe(16);
    expect(validateField(spec, 99999)).toBe(8000);
    expect(validateField(spec, 100)).toBe(100);
  });

  test("snaps to the precision and drops float noise", () => {
    expect(validateField(number({ precision: 0.1 }), 0.30000000000000004)).toBe(0.3);
    expect(validateField(number({ precision: 0.5 }), 1.3)).toBe(1.5);
    expect(validateField(number({ precision: 1 }), 7.6)).toBe(8);
    expect(validateField(number({ precision: 5 }), 12)).toBe(10);
  });

  test("leaves decimals alone without a precision", () => {
    expect(validateField(number(), 0.123456)).toBe(0.123456);
  });

  test("accepts Infinity when the field is unbounded", () => {
    expect(validateField(number(), "infinity")).toBe(Infinity);
    expect(validateField(number({ max: 10 }), "Infinity")).toBe(10);
  });
});

describe("validateField for other kinds", () => {
  test("text becomes a string", () => {
    const spec = parseField({ type: "field_input", name: "T" })!;
    expect(validateField(spec, 12)).toBe("12");
    expect(validateField(spec, null)).toBe("");
  });

  test("text runs the field's own validator, which can reject", () => {
    const spec: FieldSpec = { kind: "text", name: "T", default: "", spellcheck: false, validate: (v) => (v.trim() ? v.toUpperCase() : null) };
    expect(validateField(spec, "abc")).toBe("ABC");
    expect(validateField(spec, "  ")).toBeNull();
  });

  test("dropdown only accepts option values, not labels", () => {
    const spec = parseField({
      type: "field_dropdown",
      name: "D",
      options: [
        ["Plus", "ADD"],
        ["Minus", "MINUS"],
      ],
    })!;
    expect(validateField(spec, "MINUS")).toBe("MINUS");
    expect(validateField(spec, "Minus")).toBeNull();
    expect(validateField(spec, undefined)).toBeNull();
  });

  test("checkbox maps booleans to TRUE and FALSE", () => {
    const spec = parseField({ type: "field_checkbox", name: "C" })!;
    expect(validateField(spec, true)).toBe("TRUE");
    expect(validateField(spec, "FALSE")).toBe("FALSE");
    expect(validateField(spec, false)).toBe("FALSE");
    expect(validateField(spec, "yes")).toBeNull();
    expect(validateField(spec, 1)).toBeNull();
  });

  test("swatch normalizes hex colors and rejects junk", () => {
    const spec = parseField({ type: "field_swatch", name: "S", colour: "#000000" })!;
    expect(validateField(spec, "F00")).toBe("#ff0000");
    expect(validateField(spec, "purple")).toBeNull();
  });

  test("variable trims its name and rejects blanks", () => {
    const spec = parseField({ type: "field_variable", name: "V" })!;
    expect(validateField(spec, "  count ")).toBe("count");
    expect(validateField(spec, "   ")).toBeNull();
    expect(validateField(spec, null)).toBeNull();
  });
});

describe("defaultValue", () => {
  test("returns the spec's default for each kind", () => {
    expect(defaultValue(parseField({ type: "field_number", name: "N", value: 3 })!)).toBe(3);
    expect(defaultValue(parseField({ type: "field_checkbox", name: "C", checked: true })!)).toBe("TRUE");
    expect(defaultValue(parseField({ type: "field_variable", name: "V" })!)).toBe("item");
  });
});
