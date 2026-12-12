import { describe, expect, test } from "vitest";
import { jsonForScript, parseData, scriptText, sketchInit } from "./sketchInit";

describe("sketchInit", () => {
  test("starts from what the sketch saved", () => {
    const animations = { size: { kind: "oscillate" as const, from: 0, to: 1, period: 4 } };
    const meta = { title: "Sketch", seed: 7, params: { size: 3 }, animations, size: [300, 200] as [number, number] };
    expect(sketchInit({ files: { "data.json": "[1]" }, meta })).toEqual({ seed: 7, params: { size: 3 }, animations, size: [300, 200], data: [1] });
  });

  test("fills in what the sketch doesn't have", () => {
    expect(sketchInit({ files: {}, meta: { title: "Sketch", seed: 7 } })).toEqual({ seed: 7, params: {}, animations: {}, size: null, data: undefined });
  });

  test("lets overrides win", () => {
    const meta = { title: "Sketch", seed: 7, params: { size: 3 } };
    expect(sketchInit({ files: {}, meta }, { seed: 8, params: {}, time: 2 })).toMatchObject({ seed: 8, params: {}, time: 2 });
  });
});

describe("parseData", () => {
  test("reads JSON, and gives nothing for a missing or broken file", () => {
    expect(parseData('[{"a":1}]')).toEqual([{ a: 1 }]);
    expect(parseData("null")).toBeNull();
    expect(parseData(undefined)).toBeUndefined();
    expect(parseData("not json")).toBeUndefined();
  });
});

describe("inlining into a script tag", () => {
  test("escapes closing script tags in code, keeping their case", () => {
    expect(scriptText('"</script>" + "</SCRIPT>"')).toBe('"<\\/script>" + "<\\/SCRIPT>"');
  });

  test("escapes angle brackets in JSON, and writes null for undefined", () => {
    expect(jsonForScript({ a: "</script>" })).toBe('{"a":"\\u003c/script>"}');
    expect(jsonForScript(undefined)).toBe("null");
  });
});
