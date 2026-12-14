import { expect, test } from "vitest";
import { setsDegrees } from "./angles";
import { decompile } from "./decompile";
import { chain } from "./programs";
import { compileWorkspaceJson } from "./registry";

test.each([
  ["angleMode(DEGREES);", true],
  ["angleMode( DEGREES )", true],
  ['load("http://x"); angleMode(DEGREES);', true],
  ["// it's off\nangleMode(DEGREES);", true],
  ["angleMode(RADIANS);", false],
  ["// angleMode(DEGREES);", false],
  ["/*\nangleMode(DEGREES);\n*/", false],
  ['print("angleMode(DEGREES)");', false],
])("setsDegrees(%j) is %s", (code, expected) => {
  expect(setsDegrees(code)).toBe(expected);
});

test("a comment that spans several code blocks doesn't count", () => {
  const lines = ["/*", "angleMode(DEGREES);", "*/"].map((CODE) => ({ type: "code_line", fields: { CODE } }));
  const turn = { type: "transform_rotate", inputs: { ANGLE: { block: { type: "math_number", fields: { NUM: 45 } } } } };
  const blocks = [
    { type: "code_global", x: 0, y: 0, inputs: { DO: { block: chain(lines) } } },
    { type: "code_function", x: 0, y: 400, fields: { HEADER: "function draw()" }, inputs: { DO: { block: turn } } },
  ];
  expect(compileWorkspaceJson({ blocks: { languageVersion: 0, blocks } })).toContain("rotate(radians(45));");
});

const setAndTurn = (name: string, mode: string) => {
  const set = { type: "variables_set", fields: { VAR: name }, inputs: { VALUE: { block: { type: "math_number", fields: { NUM: 45 } } } } };
  const turn = { type: "transform_rotate", inputs: { ANGLE: { block: { type: "variables_get", fields: { VAR: name } } } } };
  const blocks = [{ type: "code_function", x: 0, y: 0, fields: { HEADER: "function draw()" }, inputs: { DO: { block: chain([{ type: "code_line", fields: { CODE: mode } }, set, turn]) } } }];
  return compileWorkspaceJson({ blocks: { languageVersion: 0, blocks } });
};

test.each(["radians", "degrees"])("a variable named %s doesn't hide p5's function in a sketch that uses radians", (name) => {
  expect(setAndTurn(name, "noStroke();")).toContain(`let ${name}2;`);
  expect(setAndTurn(name, "noStroke();")).toContain(`  ${name}2 = 45;\n  rotate(radians(${name}2));`);
  expect(setAndTurn(name, "angleMode(DEGREES);")).toContain(`  ${name} = 45;\n  rotate(${name});`);
});

test("hand-written code with its own degrees variable still reads into blocks", () => {
  const code = "function draw() {\n  for (let i = 0; i < 9; i++) {\n    const degrees = i * 40;\n    rotate(radians(degrees));\n  }\n}\n";
  const json = JSON.stringify(decompile(code));
  expect(json).toContain("repeat_times");
  expect(json).toContain("transform_rotate");
  expect(compileWorkspaceJson(JSON.parse(json))).toBe(code);
});
