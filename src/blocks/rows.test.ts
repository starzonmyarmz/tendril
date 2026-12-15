import { describe, expect, test } from "vitest";
import { block, buildWorkspaceJson, chain, math, v } from "./programs";
import type { BlockState } from "./defs/shared";
import { Workspace } from "./engine/model";
import { compileWorkspace, compileWorkspaceJson } from "./registry";
import { loadedInto, usesUndeclared } from "./rows";

const draw = (...body: BlockState[]) => compileWorkspaceJson(buildWorkspaceJson({ mode: "still", draw: body }));
const line = (code: string) => block("code_line", { CODE: code });
const loads = /^let rows;\n\nasync function setup\(\) \{\n {2}rows = await loadJSON\("data\.json"\);\n/m;

describe("blocks that read data", () => {
  test.each([
    ["for each row", block("data_each_row_numbered", { ROW: "row", I: "n" }), "for (const row of rows) {"],
    ["for each row, counting them", block("data_each_row_numbered", { ROW: "row", I: "n" }, { DO: [block("shape_point", {}, { X: v("n"), Y: 0 })] }), "for (let n = 0; n < rows.length; n++) {\n    const row = rows[n];"],
    ["number of rows", block("shape_point", {}, { X: block("data_count"), Y: 0 }), "point(rows.length, 0);"],
    ["group number", block("shape_point", {}, { X: block("data_category", { FIELD: "sky" }, { ROW: v("row") }), Y: 0 }), "new Set(rows.map("],
  ])("%s loads data.json in setup", (_name, b, code) => {
    const out = draw(b);
    expect(out).toContain(code);
    expect(out).toContain('async function setup() {\n  rows = await loadJSON("data.json");\n  createCanvas(');
  });

  test("a sketch without them loads nothing", () => {
    const out = draw(block("shape_point", {}, { X: 1, Y: 2 }));
    expect(out).toMatch(/^function setup\(\) \{$/m);
    expect(out).not.toContain("loadJSON");
  });

  test("the rows share the line that declares the sketch's variables", () => {
    expect(draw(block("variables_set", { VAR: "x" }, { VALUE: block("data_count") }))).toContain("let rows, x;\n");
  });

  test("a variable already called rows keeps its name", () => {
    const out = draw(block("variables_set", { VAR: "rows" }, { VALUE: block("data_count") }));
    expect(out).toContain("let rows2, rows;\n");
    expect(out).toContain('rows2 = await loadJSON("data.json");');
    expect(out).toContain("rows = rows2.length;");
  });

  test("a grid's own count of rows doesn't hide them", () => {
    const grid = block("repeat_grid", {}, { COLS: 2, ROWS: math("ADD", 1, 2), DO: [block("data_each_row_numbered", { ROW: "row", I: "n" })] });
    const program = (stack: BlockState) => ({
      blocks: {
        blocks: [
          { type: "code_function", fields: { HEADER: "async function setup()" }, inputs: { DO: { block: line('rows = await loadJSON("data.json");') } } },
          { type: "code_function", fields: { HEADER: "function draw()" }, inputs: { DO: { block: stack } } },
        ],
      },
    });
    const out = compileWorkspaceJson(program(grid));
    expect(out).toContain("const rows2 = 1 + 2;");
    expect(out).toContain(" of rows) {");
  });

  test("a hand-written sketch that doesn't load data.json gets data(), with nothing added", () => {
    const hat = { type: "code_function", fields: { HEADER: "function draw()" }, inputs: { DO: { block: block("data_each_row_numbered", { ROW: "row", I: "n" }) } } };
    expect(compileWorkspaceJson({ blocks: { blocks: [hat] } })).toBe("function draw() {\n  for (const row of data()) {\n  }\n}\n");
  });
});

describe("sketches from before the row loop always had a number", () => {
  const old = (...body: BlockState[]) => {
    const json = buildWorkspaceJson({ mode: "still", draw: [{ type: "data_each_row", fields: { ROW: "row" }, inputs: { DO: { block: chain(body) } } }] });
    const ws = new Workspace();
    ws.load(json);
    return ws;
  };
  const loop = (ws: Workspace) => ws.getAllBlocks().find((b) => b.type === "data_each_row_numbered");

  test("load the loop as the one with a number, and draw the same", () => {
    const ws = old(block("shape_point", {}, { X: block("data_field", { FIELD: "high" }, { ROW: v("row") }), Y: 0 }));
    expect(loop(ws)?.getFieldValue("I")).toBe("n");
    expect(compileWorkspace(ws).code).toContain("for (const row of rows) {\n    point(row.high, 0);");
  });

  test("give the number a name the sketch doesn't use, so it can't hide a variable", () => {
    const ws = old(block("variables_set", { VAR: "n" }, { VALUE: 1 }), block("shape_point", {}, { X: v("n"), Y: v("n2") }));
    expect(loop(ws)?.getFieldValue("I")).toBe("n3");
    expect(compileWorkspace(ws).code).toContain("for (const row of rows) {");
  });

  test("count names in code typed into a block as used", () => {
    const ws = old(line("circle(n, 0, 5);"));
    expect(loop(ws)?.getFieldValue("I")).toBe("n2");
    expect(compileWorkspace(ws).code).toContain("for (const row of rows) {\n    circle(n, 0, 5);");
  });
});

describe("code in a block sketch", () => {
  test("loads the data when it reads rows", () => {
    expect(draw(line("circle(rows[0].high, 0, 5);"))).toMatch(loads);
  });

  test.each(["function first(list = rows) {}", "const { list = rows } = {};"])("loads the data when a default value reads rows: %s", (code) => {
    expect(draw(line(code))).toMatch(loads);
  });

  test("loads the data when a knob reads rows", () => {
    const knobs = { type: "knob_list", inputs: { DO: { block: line("count: { min: 0, max: () => rows.length, value: 1 },") } } };
    expect(compileWorkspaceJson({ blocks: { blocks: [knobs, { type: "canvas_draw" }] } })).toMatch(loads);
  });

  test.each(["const rows = 4; circle(rows, 0, 5);", 'text("rows", 0, 0);', "table.rows = 4;", "list.map((rows) => rows * 2);", "box({ rows: 4 });", "const { rows } = table;", "const [a, ...rows] = list;"])("loads nothing for its own use of the word: %s", (code) => {
    expect(draw(line(code))).not.toContain("loadJSON");
  });
});

describe("loadedInto", () => {
  test.each([
    ['rows = await loadJSON("data.json");', "rows"],
    ["weather=await loadJSON('./data.json')", "weather"],
    ['rows = await loadJSON("other.json");', null],
    ['rows = loadJSON("data.json");', null],
    ['const rows = await loadJSON("data.json");', null],
  ])("%s", (code, name) => {
    expect(loadedInto(code)).toBe(name);
  });
});

test("usesUndeclared says no for code that doesn't parse", () => {
  expect(usesUndeclared("circle(rows", "rows")).toBe(false);
});
