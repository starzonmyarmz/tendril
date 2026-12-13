import { CompletionContext } from "@codemirror/autocomplete";
import { javascript } from "@codemirror/lang-javascript";
import { EditorState } from "@codemirror/state";
import { describe, expect, test } from "vitest";
import p5 from "../../node_modules/p5/lib/p5.js?raw";
import p5Types from "../../node_modules/p5/types/global.d.ts?raw";
import runtime from "../../runtime/tendril.js?raw";
import { P5_CONSTANTS, P5_FUNCTIONS, P5_VARIABLES, sketchCompletions, TENDRIL_FUNCTIONS } from "./completions";

const KNOBS = `const P = knobs({
  size: { type: "int", min: 1, max: 9, value: 2 },
  paper: "#f4f2ee",
});
`;

/** The names suggested at the | in `code`, and where they'd be inserted. */
function suggest(code: string, { readOnly = false, explicit = false } = {}) {
  const pos = code.indexOf("|");
  const state = EditorState.create({ doc: code.replace("|", ""), extensions: [javascript(), EditorState.readOnly.of(readOnly)] });
  const result = sketchCompletions(new CompletionContext(state, pos, explicit));
  return result && { from: result.from, names: result.options.map((o) => o.label) };
}

describe("knob names", () => {
  test.each([
    ["at the end of a line", "function draw() {\n  P.|\n}\n"],
    ["before another statement", "function draw() {\n  P.|\n  circle(1, 2, 3);\n}\n"],
    ["in an unfinished call", "function draw() {\n  circle(P.|\n}\n"],
    ["partway through a name", "function draw() {\n  circle(1, 2, P.si|);\n}\n"],
  ])("are suggested %s", (_, code) => {
    expect(suggest(KNOBS + code)?.names).toEqual(["size", "paper"]);
  });

  test("replace the part already typed", () => {
    const code = `${KNOBS}P.si|`;
    expect(suggest(code)?.from).toBe(code.indexOf("si|"));
  });

  test("follow whatever the variable is called", () => {
    expect(suggest("let look;\nlook = params({ size: 4 });\nlook.|")?.names).toEqual(["size"]);
  });

  test("include quoted ones that can follow a dot", () => {
    expect(suggest(`const P = knobs({ "size": 4, 'paper': "#fff", "line width": 2 });\nP.|`)?.names).toEqual(["size", "paper"]);
  });

  test("aren't suggested on other objects", () => {
    expect(suggest(`${KNOBS}other.|`)).toBeNull();
    expect(suggest(`${KNOBS}other.P.|`)).toBeNull();
    expect(suggest(`${KNOBS}P.size.|`)).toBeNull();
  });
});

describe("other names", () => {
  test("p5.js and Tendril names are suggested while typing a word", () => {
    expect(suggest("function draw() {\n  ci|\n}")?.names).toEqual(expect.arrayContaining(["circle", "chance", "width", "CENTER"]));
  });

  test("deprecated names aren't suggested", () => {
    const { names } = suggest("function draw() {\n  ra|\n}")!;
    expect(names).toContain("random");
    for (const name of ["rand", "randInt", "pick"]) expect(names).not.toContain(name);
  });

  test("Math functions are suggested after Math", () => {
    expect(suggest("Math.|")?.names).toEqual(expect.arrayContaining(["floor", "PI"]));
  });

  test.each([
    ["a comment", "// ci|"],
    ["a string", 'fill("re|");'],
    ["a new variable's name", "const ci|"],
    ["a number", "circle(1|"],
    ["an object's key", "knobs({ size: { min: 1, ma|"],
    ["blank space", "circle(1, 2, 3);\n|"],
  ])("nothing is suggested in %s", (_, code) => {
    expect(suggest(code)).toBeNull();
  });

  test("nothing is suggested in read-only code", () => {
    expect(suggest(`${KNOBS}P.|`, { readOnly: true, explicit: true })).toBeNull();
  });
});

test("every p5.js name suggested is in the p5.js Tendril runs", () => {
  const missing = [...P5_FUNCTIONS, ...P5_VARIABLES, ...P5_CONSTANTS].filter((name) => !new RegExp(`^ *${name}[(:]`, "m").test(p5Types) && !p5.includes(`fn.${name} = `));
  expect(missing).toEqual([]);
});

test("the names documented and suggested are the ones the runtime adds", () => {
  const api = runtime.match(/var api = \{([\s\S]*?)\};/)![1];
  const added = [...api.matchAll(/(\w+):/g)].map((m) => m[1]).filter((name) => !["params", "hosted", "mode"].includes(name));
  expect([...TENDRIL_FUNCTIONS].sort()).toEqual(added.sort());
});

test("suggestions say where a name comes from", () => {
  const state = EditorState.create({ doc: "o", extensions: [javascript()] });
  const options = sketchCompletions(new CompletionContext(state, 1, false))!.options;
  const detail = (name: string) => options.find((o) => o.label === name)!.detail;
  expect(detail("osc")).toBe("Tendril");
  expect(detail("circle")).toBe("p5.js");
  expect(detail("Math")).toBeUndefined();
});
