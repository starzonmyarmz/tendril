import { describe, expect, test } from "vitest";
import { codeHash } from "./codeHash";
import { withDefaultPalette } from "./defaultPalette";

const RISO = ["#ff48b0", "#0078bf"];
const changed = (code: string, colors = RISO) => withDefaultPalette({ "sketch.js": code }, "palette", colors)?.["sketch.js"];

describe("withDefaultPalette", () => {
  test.each([
    ["a list", 'const P = knobs({ size: 4, palette: ["#111111", "#222222"] });', 'const P = knobs({ size: 4, palette: ["#ff48b0", "#0078bf"] });'],
    ["the older params()", 'const P = params({ palette: ["#111111", "#222222"] });', 'const P = params({ palette: ["#ff48b0", "#0078bf"] });'],
    [
      "a knob with options",
      'const P = knobs({ palette: { label: "Ink", value: ["#111111", "#222222"] } });',
      'const P = knobs({ palette: { label: "Ink", value: ["#ff48b0", "#0078bf"] } });',
    ],
    [
      "its own quotes, line breaks and comments",
      "const P = knobs({\n  palette: [\n    '#111', // ink\n    '#222222',\n  ],\n});",
      "const P = knobs({\n  palette: [\n    '#ff48b0', // ink\n    '#0078bf',\n  ],\n});",
    ],
  ])("changes only the colors in %s", (_name, code, next) => {
    expect(changed(code)).toBe(next);
  });

  test.each([
    ["colors worked out in code", "const P = knobs({ palette: [INK, PAPER] });"],
    ["a palette from a variable", "const P = knobs({ palette: COLORS });"],
    ["a different number of colors", 'const P = knobs({ palette: ["#111111"] });'],
    ["no such knob", 'const P = knobs({ other: ["#111111", "#222222"] });'],
    ["code that doesn't parse", 'const P = knobs({ palette: ["#111111", "#222222"] '],
    ["a list outside knobs()", 'const P = { palette: ["#111111", "#222222"] };'],
  ])("has nothing to change with %s", (_name, code) => {
    expect(changed(code)).toBeUndefined();
  });

  const code = (colors: string[]) => `const P = knobs({ palette: ${JSON.stringify(colors)} });`;
  const blocksWith = (knob: object, hash: string) => ({ blocks: { blocks: [{ type: "knob_list", x: 7, y: 9, inputs: { DO: { block: knob } } }] }, codeHash: hash });

  test.each([
    ["the palette block", (c: string[]) => ({ type: "knob_palette", fields: { NAME: "palette", ...Object.fromEntries(c.map((hex, i) => [`C${i + 1}`, hex])) } })],
    ["a line of code in a block", (c: string[]) => ({ type: "code_line", fields: { CODE: `palette: ${JSON.stringify(c)},` } })],
  ])("changes %s and keeps the rest of blocks.json", (_name, knob) => {
    const before = ["#111111", "#222222"];
    const files = { "sketch.js": code(before), "blocks.json": JSON.stringify(blocksWith(knob(before), codeHash(code(before)))) };
    const out = withDefaultPalette(files, "palette", RISO)!;
    expect(out["sketch.js"]).toBe(code(RISO));
    expect(JSON.parse(out["blocks.json"])).toEqual(blocksWith(knob(RISO), codeHash(code(RISO))));
  });

  test("leaves a line that looks the same outside the knobs block alone", () => {
    const before = ["#111111", "#222222"];
    const theme = `const THEME = {\n  palette: ${JSON.stringify(before)},\n};\n`;
    const line = (colors: string[]) => ({ type: "code_line", fields: { CODE: `palette: ${JSON.stringify(colors)},` } });
    const blocks = (colors: string[], hash: string) => {
      const knobs = blocksWith(line(colors), hash);
      return { ...knobs, blocks: { blocks: [...knobs.blocks.blocks, { type: "code_global", inputs: { DO: { block: line(before) } } }] } };
    };
    const files = { "sketch.js": theme + code(before), "blocks.json": JSON.stringify(blocks(before, codeHash(theme + code(before)))) };
    const out = withDefaultPalette(files, "palette", RISO)!;
    expect(out["sketch.js"]).toBe(theme + code(RISO));
    expect(JSON.parse(out["blocks.json"])).toEqual(blocks(RISO, codeHash(theme + code(RISO))));
  });
});
