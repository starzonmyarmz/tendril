import { describe, expect, test } from "vitest";
import { jsonForScript, parseData, scriptText } from "./sketchInit";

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
