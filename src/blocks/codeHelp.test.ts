import { javascript } from "@codemirror/lang-javascript";
import { EditorState } from "@codemirror/state";
import { expect, test } from "vitest";
import { globalAt, helpFor } from "./codeHelp";

/** The name found at the | in `code`. */
function nameAt(code: string) {
  const pos = code.indexOf("|");
  const state = EditorState.create({ doc: code.replace("|", ""), extensions: [javascript()] });
  return globalAt(state, pos, 1)?.name ?? null;
}

test("finds the name under the pointer", () => {
  expect(nameAt("circle(0, 0, o|sc(40, 110, 3));")).toBe("osc");
  expect(nameAt("|circle(0, 0, 10);")).toBe("circle");
});

test.each([
  ["a property", "P.|time;"],
  ["a comment", "// o|sc"],
  ["a string", 'text("o|sc");'],
  ["the sketch's own variable", "let time = 0;\ncircle(t|ime, 0, 10);"],
  ["the sketch's own function", "function pick() {}\np|ick();"],
  ["a loop's variable", "for (const seed of list) {\n  circle(s|eed, 0, 10);\n}"],
  ["a variable from an outer function", "function draw() {\n  const time = 1;\n  [1].map(() => t|ime);\n}"],
  ["an arrow function's parameter", "list.map((data) => d|ata);"],
  ["a parameter", "function bar(data) {\n  return d|ata;\n}"],
])("leaves %s alone", (_, code) => {
  expect(nameAt(code)).toBeNull();
});

test.each([
  ["another function's parameter", "function bar(data) {}\nd|ata();", "data"],
  ["another function's variable", "function bar() {\n  const time = 1;\n}\nt|ime();", "time"],
  ["another loop's variable", "for (const seed of []) {}\ns|eed();", "seed"],
])("isn't put off by %s", (_, code, name) => {
  expect(nameAt(code)).toBe(name);
});

test("says whether Tendril or p5.js adds a name", () => {
  expect(helpFor("osc")).toMatchObject({ from: "Tendril", entry: { signature: "osc(min, max, period)" } });
  expect(helpFor("circle")).toEqual({ from: "p5.js", label: "circle()", url: "https://p5js.org/reference/p5/circle/" });
  expect(helpFor("width")).toMatchObject({ from: "p5.js", label: "width" });
  expect(helpFor("CENTER")).toEqual({ from: "p5.js", label: "CENTER" });
  expect(helpFor("banana")).toBeNull();
});
