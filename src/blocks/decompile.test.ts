import { describe, expect, test } from "vitest";
import examples from "../../examples/index.json";
import { codeError, decompile } from "./decompile";
import { compileWorkspaceJson } from "./registry";
import { EXAMPLE_PROGRAMS, starterWorkspace } from "./programs";

const files = import.meta.glob<string>("../../examples/*/sketch.js", { query: "?raw", import: "default", eager: true });

interface Found {
  type: string;
  fields?: Record<string, unknown>;
  icons?: { comment?: { text: string } };
}

function collect(node: unknown, out: Found[] = []) {
  if (Array.isArray(node)) node.forEach((n) => collect(n, out));
  else if (node && typeof node === "object") {
    if (typeof (node as Found).type === "string") out.push(node as Found);
    Object.values(node).forEach((v) => collect(v, out));
  }
  return out;
}

const blocksOf = (code: string) => collect(decompile(code));
const typesOf = (code: string) => blocksOf(code).map((b) => b.type);
const ofType = (code: string, type: string) => blocksOf(code).filter((b) => b.type === type);
const regenerate = (code: string) => compileWorkspaceJson(decompile(code));

describe("examples", () => {
  test.each(examples)("%s regenerates to code that decompiles to itself", (name) => {
    const once = regenerate(files[`../../examples/${name}/sketch.js`]);
    expect(regenerate(once)).toBe(once);
  });
});

describe("hand-written code that blocks generate exactly", () => {
  test.each([
    ["shapes", "function draw() {\n  circle(10, 20, 30);\n  ellipse(1, 2, 3, 4);\n  line(1, 2, 3, 4);\n  triangle(1, 2, 3, 4, 5, 6);\n  point(1, 2);\n}\n", ["shape_circle", "shape_ellipse", "shape_line", "shape_triangle", "shape_point"]],
    ["colors", 'function draw() {\n  fill("#ff0000");\n  stroke("#00ff00");\n  strokeWeight(2);\n  noFill();\n  noStroke();\n  background("#112233");\n  blendMode(MULTIPLY);\n}\n', ["color_blend", "color_fill", "color_stroke", "color_stroke_weight", "color_no_fill", "color_no_stroke", "canvas_background"]],
    ["transforms", "function draw() {\n  translate(1, 2);\n  scale(2);\n}\n", ["transform_move", "transform_scale"]],
    ["time", "function draw() {\n  circle(time(), phase(), osc(0, 1, 2));\n  circle(frameCount, 1, 2);\n}\n", ["time_seconds", "time_phase", "time_osc", "time_frame"]],
    ["random", "function draw() {\n  circle(random(0, 5), 1, 2);\n}\n", ["random_between"]],
    ["data", "function draw() {\n  circle(data().length, 1, map(2, 0, 1, 0, 100));\n}\n", ["data_count", "data_map"]],
    ["math", "function draw() {\n  circle(sqrt(9), abs(x), constrain(x, 0, 10));\n  strokeWeight(dist(0, 0, 3, 4));\n}\n", ["math_single", "math_constrain", "math_distance"]],
    ["a scale that stays in range", "function draw() {\n  circle(map(x, 0, 10, 0, 100, true), 1, 2);\n}\n", ["data_map"]],
    ["a point around another", "function setup() {\n  angleMode(DEGREES);\n}\n\nfunction draw() {\n  circle(width / 2 + cos(phase() * 360) * 200, 50 + sin(30) * r, 2);\n}\n", ["math_around"]],
  ])("%s", (_name, code, expected) => {
    expect(typesOf(code)).toEqual(expect.arrayContaining(expected));
    expect(regenerate(code)).toBe(code);
  });

  test("numbers in a block's inputs become number fields", () => {
    expect(ofType("function draw() {\n  circle(10, 20, 30);\n}\n", "math_number").map((b) => b.fields?.NUM)).toEqual([10, 20, 30]);
  });

  test("a negative number stays a number field", () => {
    const code = "function draw() {\n  translate(-5, -x);\n}\n";
    expect(ofType(code, "math_number").map((b) => b.fields?.NUM)).toEqual([-5]);
    expect(ofType(code, "math_single").map((b) => b.fields?.OP)).toEqual(["NEG"]);
    expect(regenerate(code)).toBe(code);
  });

  test.each(["-width / 2", "sqrt(width)", "abs(P.low)", "constrain(width, 0, 100)", "dist(0, 0, width, height)"])("a knob that starts at %s is a knob block", (value) => {
    const code = `const P = knobs({\n  low: { type: "int", min: 0, max: 10, value: 5 },\n  x: { min: () => ${value}, max: 2000, value: 1000 },\n});\n\nfunction draw() {\n  circle(P.x, 0, 10);\n}\n`;
    expect(ofType(code, "knob_number").map((b) => b.fields?.NAME)).toEqual(["low", "x"]);
    expect(regenerate(code)).toBe(code);
  });

  test("a number or a sum used as a color becomes number blocks", () => {
    const code = "function draw() {\n  background(240);\n  stroke(frameCount * 2);\n}\n";
    expect(typesOf(code)).toEqual(expect.arrayContaining(["math_number", "math_arithmetic"]));
    expect(typesOf(code)).not.toContain("code_value");
    expect(regenerate(code)).toBe(code);
  });

  test("a number can be mixed with a color or made see-through", () => {
    const stroke = (color: object) => ({
      blocks: { languageVersion: 0, blocks: [{ type: "canvas_draw", x: 0, y: 0, inputs: { DO: { block: { type: "color_stroke", inputs: { COLOR: { block: color } } } } } }] },
    });
    const gray = { block: { type: "math_number", fields: { NUM: 120 } } };
    expect(compileWorkspaceJson(stroke({ type: "color_lerp", inputs: { A: gray } }))).toContain("stroke(lerpColor(color(120), ");
    expect(compileWorkspaceJson(stroke({ type: "color_alpha", inputs: { COLOR: gray } }))).toContain("stroke(withAlpha(120, ");
  });

  test("hex strings become swatch fields", () => {
    expect(ofType('function draw() {\n  fill("#ff0000");\n}\n', "color_value").map((b) => b.fields?.COLOR)).toEqual(["#ff0000"]);
  });

  test("an arc keeps how it's closed, and needs an angle in degrees", () => {
    const draw = "function draw() {\n  arc(1, 2, 3, 4, 0, 90);\n  arc(1, 2, 3, 4, 0, 90, PIE);\n  arc(1, 2, 3, 4, 0, 90, CHORD);\n}\n";
    const code = `angleMode(DEGREES);\n\n${draw}`;
    expect(ofType(code, "shape_arc").map((b) => b.fields?.MODE)).toEqual(["OPEN_EDGE", "PIE", "CHORD"]);
    expect(regenerate(code)).toBe(code);
    expect(typesOf(draw)).not.toContain("shape_arc");
  });

  describe("rounding", () => {
    const ops = (code: string) => ofType(code, "math_round").map((b) => b.fields?.OP);
    const inDraw = (line: string) => `function draw() {\n  ${line}\n}\n`;

    test("round(), ceil() and floor() become blocks", () => {
      const code = inDraw("circle(round(x), ceil(x), floor(x));");
      expect(ops(code)).toEqual(["ROUND", "ROUNDUP", "ROUNDDOWN"]);
      expect(regenerate(code)).toBe(code);
    });

    test("Math's versions become the same blocks", () => {
      const code = inDraw("circle(Math.round(x), Math.ceil(x), Math.floor(x));");
      expect(ops(code)).toEqual(["ROUND", "ROUNDUP", "ROUNDDOWN"]);
      expect(regenerate(code)).toBe(inDraw("circle(round(x), ceil(x), floor(x));"));
    });

    test.each([
      ["decimal places", inDraw("circle(round(x, 2), Math.round(x, 2), 1);")],
      ["a sketch's own floor", `const floor = 4;\n\n${inDraw("circle(Math.floor(x), floor, 1);")}`],
      ["code that runs before p5 loads", "let x;\nx = Math.floor(3.5);\n"],
      ["a function called before p5 loads", "const n = cells(90);\n\nfunction cells(w) {\n  return Math.floor(w / 40);\n}\n\nfunction draw() {\n  circle(Math.floor(n), 1, 2);\n}\n"],
      ["text in a line no block writes", inDraw("const n = Math.floor(x) + 1;")],
    ])("%s stays as it's written", (_name, code) => {
      expect(ops(code)).toEqual([]);
      expect(regenerate(code)).toBe(code);
    });

    test("a Math call in code text doesn't stop the blocks around it", () => {
      const code = inDraw("circle(list[Math.floor(x)], 1, 2);");
      expect(typesOf(code)).toContain("shape_circle");
      expect(regenerate(code)).toBe(code);
    });

    test("a knob that rounds is a knob block", () => {
      const knob = (value: string) => `const P = knobs({\n  x: { min: 0, max: () => ${value}, value: 1 },\n});\n\nfunction draw() {\n  circle(P.x, 1, 2);\n}\n`;
      const code = knob("Math.round(width / 3)");
      expect(typesOf(code)).toContain("knob_number");
      expect(ops(code)).toEqual(["ROUND"]);
      expect(regenerate(code)).toBe(knob("round(width / 3)"));
    });
  });

  test("a closed custom shape keeps its vertices", () => {
    const code = "function draw() {\n  beginShape();\n    vertex(1, 2);\n    vertex(3, 4);\n  endShape(CLOSE);\n}\n";
    expect(ofType(code, "shape_custom").map((b) => b.fields?.CLOSED)).toEqual(["TRUE"]);
    expect(ofType(code, "shape_vertex")).toHaveLength(2);
    expect(regenerate(code)).toBe(code);
  });

  test("push and pop wrap the statements between them", () => {
    const code = "function draw() {\n  push();\n    translate(1, 2);\n  pop();\n}\n";
    expect(typesOf(code)).toEqual(expect.arrayContaining(["transform_saved", "transform_move"]));
    expect(regenerate(code)).toBe(code);
  });

  test("a value with no matching block stays a code value inside the block that takes it", () => {
    const code = "function draw() {\n  circle(row.x, 0, 5);\n}\n";
    expect(typesOf(code)).toContain("shape_circle");
    expect(ofType(code, "code_value").map((b) => b.fields?.CODE)).toEqual(["row.x"]);
  });
});

describe("angle and rect modes", () => {
  const draw = (line: string) => `function draw() {\n  ${line}\n}\n`;

  test("a plain angle only becomes a block once angleMode(DEGREES) is set", () => {
    expect(typesOf(draw("rotate(30);"))).not.toContain("transform_rotate");
    expect(typesOf(`angleMode(DEGREES);\n\n${draw("rotate(30);")}`)).toContain("transform_rotate");
    expect(typesOf(`// angleMode(DEGREES);\n\n${draw("rotate(30);")}`)).not.toContain("transform_rotate");
  });

  test.each([
    ["transform_rotate", "rotate(radians(30));"],
    ["shape_arc", "arc(1, 2, 3, 4, radians(0), radians(90), PIE);"],
    ["math_trig", "circle(sin(radians(30)), cos(radians(x)), degrees(atan(1)));"],
    ["math_around", "circle(10 + cos(radians(30)) * 5, 10 + sin(radians(30)) * 5, 1);"],
  ])("without it, %s reads an angle that radians() converts", (type, line) => {
    const code = draw(line);
    expect(typesOf(code)).toContain(type);
    expect(regenerate(code)).toBe(code);
  });

  test.each([
    ["transform_rotate", "rotate(45);", "rotate(radians(45));"],
    ["shape_arc", "arc(0, 0, 0, 0, 0, 0);", "arc(0, 0, 0, 0, radians(0), radians(0));"],
    ["repeat_radial", "rotate((360 * i) / 12);", "rotate(radians((360 * i) / 12));"],
    ["repeat_tree", "rotate(-25);", "rotate(radians(-25));"],
    ["shape_polygon", "const angle = (360 * k) / sides - 90;", "const angle = radians((360 * k) / sides - 90);"],
  ])("a new %s block writes the angle the sketch works in", (type, inDegrees, inRadians) => {
    const inputs = type === "transform_rotate" ? { ANGLE: { block: { type: "math_number", fields: { NUM: 45 } } } } : {};
    const hat = { type: "code_function", x: 0, y: 100, fields: { HEADER: "function draw()" }, inputs: { DO: { block: { type, inputs } } } };
    const mode = (code: string) => ({ type: "code_global", x: 0, y: 0, inputs: { DO: { block: { type: "code_line", fields: { CODE: code } } } } });
    const compile = (...blocks: object[]) => compileWorkspaceJson({ blocks: { languageVersion: 0, blocks } });
    expect(compile(hat)).toContain(inRadians);
    expect(compile(mode("// angleMode(DEGREES);"), hat)).toContain(inRadians);
    expect(compile(mode("angleMode(DEGREES);"), hat)).toContain(inDegrees);
  });

  test("rect and square only become blocks once rectMode(CENTER) is set", () => {
    const body = "function draw() {\n  rect(1, 2, 3, 4);\n  square(1, 2, 3);\n}\n";
    expect(typesOf(body)).not.toContain("shape_rect");
    expect(typesOf(body)).not.toContain("shape_square");
    const centered = `rectMode(CENTER);\n\n${body}`;
    expect(typesOf(centered)).toEqual(expect.arrayContaining(["shape_rect", "shape_square"]));
    expect(regenerate(centered)).toBe(centered);
  });
});

describe("structure", () => {
  test("code before the first function lands in a top-of-sketch block", () => {
    const code = "let x = 5;\n\nfunction draw() {\n  circle(x, 1, 2);\n}\n";
    expect(typesOf(code).slice(0, 2)).toEqual(["code_global", "code_line"]);
    expect(regenerate(code)).toBe(code);
  });

  test("each function becomes a function block headed by its signature", () => {
    const code = "function setup() {\n  createCanvas(400, 400);\n}\n\nfunction draw() {\n  background(\"#fff\");\n}\n";
    expect(ofType(code, "code_function").map((b) => b.fields?.HEADER)).toEqual(["function setup()", "function draw()"]);
    expect(regenerate(code)).toBe(code);
  });

  test("const P = knobs({...}) becomes the knobs block, with a line for each entry no knob block writes", () => {
    const code = "const P = knobs({\n  size: 10,\n  gap: 2,\n});\n\nfunction draw() {\n  circle(P.size, 0, P.gap);\n}\n";
    expect(typesOf(code)).toContain("knob_list");
    expect(ofType(code, "code_line").map((b) => b.fields?.CODE)).toEqual(["size: 10,", "gap: 2,"]);
    expect(regenerate(code)).toBe(code);
  });

  test("knobs entries a knob block writes become knob blocks", () => {
    const code =
      'const P = knobs({\n  // how many\n  count: { type: "int", min: 1, max: 60, value: 12 },\n  size: { min: 0.5, max: 2, value: 1 },\n  ink: "#1a1917",\n  palette: ["#1d3557", "#457b9d", "#a8dadc", "#e63946", "#f1faee"],\n  loose: { min: 1, max: 2, value: 1, step: 0.5 },\n});\n\nfunction draw() {\n  circle(P.size, P.count, 1);\n}\n';
    expect(ofType(code, "knob_number").map((b) => b.fields?.NAME)).toEqual(["count", "size"]);
    expect(ofType(code, "knob_color").map((b) => b.fields?.NAME)).toEqual(["ink"]);
    expect(ofType(code, "knob_palette").map((b) => b.fields?.NAME)).toEqual(["palette"]);
    expect(ofType(code, "code_line").map((b) => b.fields?.CODE)).toEqual(["// how many", "loose: { min: 1, max: 2, value: 1, step: 0.5 },"]);
    expect(regenerate(code)).toBe(code);
  });

  test("true and false knobs become switch knobs, and an if that reads one holds its block", () => {
    const code = "const P = knobs({\n  outline: true,\n  wavy: false,\n});\n\nfunction draw() {\n  if (P.outline) {\n    circle(1, 2, 3);\n  }\n}\n";
    expect(ofType(code, "knob_switch").map((b) => b.fields)).toEqual([
      { NAME: "outline", ON: "TRUE" },
      { NAME: "wavy", ON: "FALSE" },
    ]);
    expect(ofType(code, "controls_if")[0]).toMatchObject({ inputs: { IF0: { block: { type: "knob_get", fields: { NAME: "outline" } } } } });
    expect(typesOf(code)).not.toContain("code_line");
    expect(regenerate(code)).toBe(code);
  });

  test("knobs that depend on the canvas become knob blocks with canvas blocks in them", () => {
    const code = "const P = knobs({\n  x: { min: 0, max: () => width, value: () => width / 2 },\n  y: { min: 0, max: () => height - 40, value: 10 },\n});\n\nfunction draw() {\n  circle(P.x, P.y, 1);\n}\n";
    expect(ofType(code, "knob_number").map((b) => b.fields?.NAME)).toEqual(["x", "y"]);
    expect(ofType(code, "canvas_value").map((b) => b.fields?.WHICH)).toEqual(["width", "cx", "height"]);
    expect(regenerate(code)).toBe(code);
  });

  test("knobs that depend on other knobs become knob blocks with those knobs in them", () => {
    const code = "const P = knobs({\n  jitter: { min: 0, max: () => P.offset, value: () => P.offset / 2 },\n  offset: { type: \"int\", min: 0, max: 300, value: 200 },\n});\n\nfunction draw() {\n  circle(random(P.jitter, P.offset), 0, 1);\n}\n";
    expect(ofType(code, "knob_number").map((b) => b.fields?.NAME)).toEqual(["jitter", "offset"]);
    expect(ofType(code, "knob_get").map((b) => b.fields?.NAME)).toEqual(["offset", "offset", "jitter", "offset"]);
    expect(regenerate(code)).toBe(code);
  });

  test("a 0 to 1 knob is a block when it takes decimals, and stays code when it's a whole number", () => {
    const code = 'const P = knobs({\n  amount: { min: 0, max: 1, value: 1 },\n  flag: { type: "int", min: 0, max: 1, value: 1 },\n});\n\nfunction draw() {\n  circle(P.amount, 0, 1);\n}\n';
    expect(ofType(code, "knob_number").map((b) => b.fields?.NAME)).toEqual(["amount"]);
    expect(regenerate(code)).toBe(code);
  });

  test("a knob that uses something its block can't hold stays a line of code", () => {
    const code = "const P = knobs({\n  x: { min: 0, max: () => random(5), value: 1 },\n  y: { min: 0, max: () => { return width; }, value: 1 },\n});\n";
    expect(typesOf(code)).not.toContain("knob_number");
    expect(regenerate(code)).toBe(code);
  });

  test("P.name in a block's input becomes the knob's block", () => {
    const code = "const P = knobs({\n  size: 10,\n});\n\nfunction draw() {\n  circle(P.size, 0, 1);\n}\n";
    expect(ofType(code, "knob_get").map((b) => b.fields?.NAME)).toEqual(["size"]);
  });

  test("P.name is only a knob when knobs({...}) declares it", () => {
    const other = "const P = { a: 1 };\n\nfunction draw() {\n  circle(P.a, 0, 1);\n}\n";
    expect(typesOf(other)).not.toContain("knob_get");
    expect(regenerate(other)).toBe(other);
    const undeclared = "const P = knobs({\n  size: 10,\n});\n\nfunction draw() {\n  circle(P.size, P.gap, 1);\n}\n";
    expect(ofType(undeclared, "knob_get").map((b) => b.fields?.NAME)).toEqual(["size"]);
    expect(regenerate(undeclared)).toBe(undeclared);
  });

  test("older sketches that call params({...}) still open as knob blocks, and write knobs({...}) back", () => {
    const code = 'const P = params({\n  size: 10,\n  ink: "#1a1917",\n});\n\nfunction draw() {\n  circle(P.size, 0, 1);\n}\n';
    expect(typesOf(code)).toContain("knob_list");
    expect(ofType(code, "knob_color").map((b) => b.fields?.NAME)).toEqual(["ink"]);
    expect(ofType(code, "knob_get").map((b) => b.fields?.NAME)).toEqual(["size"]);
    expect(regenerate(code)).toBe(code.replace("params(", "knobs("));
  });

  test("older sketches that call rand(), randInt() and pick() still open as blocks, and write random() back", () => {
    const draw = "  circle(rand(0, 5), randInt(1, width + 1), 2);\n  fill(pick(P.ink));\n  stroke(pick([1, 2, 3, 4]));\n";
    const code = `const P = knobs({\n  ink: ["#111111", "#222222", "#333333", "#444444", "#555555"],\n});\n\nfunction draw() {\n${draw}}\n`;
    expect(typesOf(code)).toEqual(expect.arrayContaining(["random_between", "random_int", "color_random_from_palette", "random_pick"]));
    const next = "  circle(random(0, 5), floor(random(1, width + 1)), 2);\n  fill(random(P.ink));\n  stroke(random([1, 2, 3, 4]));\n";
    expect(regenerate(code)).toBe(code.replace(draw, next));
  });

  test.each([1, 2, 3, 5, 8, 30])("a list of %i to pick from reads as one block", (n) => {
    const code = `function draw() {\n  circle(random([${Array.from({ length: n }, (_, i) => i * 10).join(", ")}]), 1, 2);\n}\n`;
    expect(ofType(code, "random_pick")).toHaveLength(1);
    expect(typesOf(code)).not.toContain("code_value");
    expect(regenerate(code)).toBe(code);
  });

  test("five colors to pick from read as a palette, and fewer as a list", () => {
    const fill = (...colors: string[]) => `function draw() {\n  fill(random(${JSON.stringify(colors).replaceAll(",", ", ")}));\n}\n`;
    const five = fill("#111111", "#222222", "#333333", "#444444", "#555555");
    expect(typesOf(five)).toEqual(expect.arrayContaining(["color_random_from_palette", "color_palette"]));
    expect(regenerate(five)).toBe(five);
    const stroke = five.replace("fill", "stroke");
    expect(typesOf(stroke)).toEqual(expect.arrayContaining(["color_random_from_palette", "color_palette"]));
    const two = fill("#111111", "#222222");
    expect(typesOf(two)).toContain("random_pick");
    expect(regenerate(two)).toBe(two);
  });

  test("a list that spreads another, or has holes, stays as code", () => {
    for (const list of ["[...sizes]", "[1, ...sizes]", "[1, , 2]"]) {
      const code = `function draw() {\n  circle(random(${list}), 1, 2);\n}\n`;
      expect(typesOf(code)).not.toContain("random_pick");
      expect(regenerate(code)).toBe(code);
    }
  });

  test("randInt() up to a value that could be negative keeps its 0", () => {
    const code = "function draw() {\n  circle(randInt(n + 1), 1, 2);\n}\n";
    expect(typesOf(code)).toContain("random_int");
    expect(regenerate(code)).toBe(code.replace("randInt(n + 1)", "floor(random(0, n + 1))"));
  });

  test("an older call that random() might not match stays as it is", () => {
    const code = 'const LETTERS = "abc";\n\nfunction draw() {\n  fill(pick(LETTERS));\n}\n';
    expect(typesOf(code)).not.toContain("color_random_from_palette");
    expect(regenerate(code)).toBe(code);
  });

  test("random() of a number isn't read as a color from a palette", () => {
    const code = "const P = knobs({\n  size: 10,\n});\n\nfunction draw() {\n  fill(random(9));\n  stroke(random(P.size));\n}\n";
    expect(typesOf(code)).not.toContain("color_random_from_palette");
    expect(regenerate(code)).toBe(code);
  });

  test("a knobs call that isn't const P = knobs({...}) is plain code", () => {
    const code = "const Q = knobs({\n  size: 10,\n});\n";
    expect(typesOf(code)).not.toContain("knob_list");
  });

  test("a counting loop becomes a repeat block with its body inside", () => {
    const code = "function draw() {\n  for (let i = 0; i < 10; i++) {\n    // each dot\n    circle(i, 0, 5);\n    // done\n  }\n  circle(0, 0, 1);\n}\n";
    expect(typesOf(code)).toContain("repeat_times");
    expect(ofType(code, "repeat_times")[0].fields?.VAR).toBe("i");
    expect(ofType(code, "code_block")).toEqual([]);
    expect(regenerate(code)).toBe(code);
  });

  test("other loops become code blocks with their body inside", () => {
    const code = "function draw() {\n  for (let i = 10; i > 0; i--) {\n    circle(i, 0, 5);\n  }\n  while (x < 9) {\n    x++;\n  }\n}\n";
    expect(ofType(code, "code_block").map((b) => b.fields?.HEADER)).toEqual(["for (let i = 10; i > 0; i--)", "while (x < 9)"]);
    expect(typesOf(code)).toContain("shape_circle");
    expect(regenerate(code)).toBe(code);
  });

  test("for...of over data() becomes a data block", () => {
    const code = "function draw() {\n  for (const row of data()) {\n    circle(row.x, 0, 5);\n  }\n}\n";
    expect(typesOf(code)).toContain("data_each_row_numbered");
    expect(ofType(code, "code_block")).toEqual([]);
    expect(regenerate(code)).toBe(code);
  });

  describe("reading data.json", () => {
    const own = (name: string) =>
      `let ${name};\n\nasync function setup() {\n  ${name} = await loadJSON("data.json");\n  createCanvas(400, 400);\n}\n\nfunction draw() {\n  for (const day of ${name}) {\n    circle(day.x, 0, ${name}.length);\n  }\n}\n`;

    test.each(["rows", "weather"])("loops over the variable setup() loads it into (%s) become data blocks", (name) => {
      expect(typesOf(own(name))).toEqual(expect.arrayContaining(["data_each_row_numbered", "data_count"]));
      expect(regenerate(own(name))).toBe(own(name));
    });

    test("a loop over another list stays code", () => {
      const code = own("rows").replace("of rows)", "of others)");
      expect(ofType(code, "code_block").map((b) => b.fields?.HEADER)).toEqual(["for (const day of others)"]);
      expect(regenerate(code)).toBe(code);
    });

    test("changing the variable stays code", () => {
      const code = own("rows").replace("  for", "  rows = 5;\n  for");
      expect(typesOf(code)).not.toContain("variables_set");
      expect(typesOf(code)).toContain("data_each_row_numbered");
      expect(regenerate(code)).toBe(code);
    });

    const blocks = (code: string) => compileWorkspaceJson(decompile(code));
    const loop = { type: "data_each_row_numbered", fields: { ROW: "row", I: "n" } };
    const written = compileWorkspaceJson({ blocks: { blocks: [{ type: "canvas_setup" }, { type: "canvas_draw", inputs: { DO: { block: loop } } }] } });

    test("code the blocks wrote comes back as setup and draw blocks", () => {
      expect(written).toContain('let rows;\n\nasync function setup() {\n  rows = await loadJSON("data.json");\n  createCanvas(');
      expect(typesOf(written)).toEqual(["canvas_setup", "canvas_draw", "data_each_row_numbered"]);
      expect(blocks(written)).toBe(written);
    });

    test("the blocks keep loading the data when only code reads it", () => {
      const code = written.replace("of rows)", "of rows.slice(0, 30))");
      expect(typesOf(code)).toEqual(["canvas_setup", "canvas_draw", "code_block"]);
      expect(blocks(code)).toBe(code);
    });

    test("older block sketches that call data() are still setup and draw blocks, and load the data once edited", () => {
      const old = written.replace("let rows;\n\nasync ", "").replace('  rows = await loadJSON("data.json");\n', "").replace("of rows)", "of data())");
      expect(old).not.toContain("rows");
      expect(typesOf(old)).toEqual(["canvas_setup", "canvas_draw", "data_each_row_numbered"]);
      expect(blocks(old)).toBe(written);
    });
  });

  test("an if / else if / else chain becomes one code block per branch", () => {
    const code = "function draw() {\n  if (x > 1) {\n    x = 2;\n  } else if (x < 0) {\n    x = 3;\n  } else {\n    x = 4;\n  }\n}\n";
    expect(ofType(code, "code_block").map((b) => b.fields?.HEADER)).toEqual(["if (x > 1)", "else if (x < 0)", "else"]);
    const again = regenerate(code);
    expect(regenerate(again)).toBe(again);
  });

  test("a braceless body is wrapped in braces", () => {
    expect(regenerate("function draw() {\n  while (x < 9) x++;\n}\n")).toBe("function draw() {\n  while (x < 9) {\n    x++;\n  }\n}\n");
  });
});

describe("comments", () => {
  test("a comment before a statement becomes a comment on its block", () => {
    const code = "function draw() {\n  // dots\n  circle(1, 2, 3);\n}\n";
    expect(blocksOf(code).flatMap((b) => (b.icons?.comment ? [b.icons.comment.text] : []))).toEqual(["dots"]);
    expect(regenerate(code)).toBe(code);
  });

  test("a comment before a function sits on the function block", () => {
    const code = "// the frame\nfunction draw() {\n  circle(1, 2, 3);\n}\n";
    const [fn] = ofType(code, "code_function");
    expect(fn.icons?.comment?.text).toBe("the frame");
    expect(regenerate(code)).toBe(code);
  });

  test("a block comment is split into one line comment per line", () => {
    const code = "function draw() {\n  /* one\n   * two */\n  circle(1, 2, 3);\n}\n";
    expect(regenerate(code)).toBe("function draw() {\n  // one\n  // two\n  circle(1, 2, 3);\n}\n");
  });

  test("a comment at the end of a body is kept as a comment line", () => {
    const code = "function draw() {\n  circle(1, 2, 3);\n  // done\n}\n";
    expect(regenerate(code)).toBe(code);
  });
});

describe("code with no matching block", () => {
  test.each([
    ["a method call", "foo.bar(1);\n"],
    ["a declaration with an arrow function", "const double = (x) => x * 2;\n"],
    ["a statement inside a function", "function draw() {\n  foo.bar(1);\n}\n"],
  ])("%s becomes code blocks and survives a round trip unchanged", (_name, code) => {
    expect(typesOf(code).every((t) => t.startsWith("code_"))).toBe(true);
    expect(regenerate(code)).toBe(code);
  });

  test("a multi-line statement keeps its lines when joining them would change it", () => {
    const code = "const s = `a\nb`;\n";
    expect(regenerate(code)).toBe(code);
  });

  test("a multi-line statement without comments or template strings joins onto one line", () => {
    expect(regenerate("const o = {\n  k: 1,\n};\n")).toBe("const o = { k: 1, };\n");
  });
});

describe("programs blocks wrote", () => {
  const code = compileWorkspaceJson(EXAMPLE_PROGRAMS["block-dot-grid"]());

  test("come back as setup and draw blocks", () => {
    expect(typesOf(code)).toEqual(expect.arrayContaining(["canvas_setup", "canvas_draw"]));
    expect(typesOf(code)).not.toContain("code_function");
    expect(regenerate(code)).toBe(code);
  });

  test("a new sketch comes back as its background and circle", () => {
    const starter = compileWorkspaceJson(starterWorkspace());
    expect(starter).toContain("background(\"#f4f2ee\");\n  circle(width / 2, height / 2, 400);");
    expect(typesOf(starter)).toEqual(expect.arrayContaining(["canvas_background", "shape_circle", "canvas_value"]));
    expect(typesOf(starter).filter((t) => t.startsWith("code_"))).toEqual([]);
    expect(regenerate(starter)).toBe(starter);
  });

  test("the dot grid's grid comes back as a grid block, with its own variable lines", () => {
    expect(typesOf(code)).toContain("repeat_grid");
    expect(typesOf(code)).not.toContain("code_block");
  });

  test("comments on the knobs, setup and draw blocks are written above their code and read back", () => {
    const json = EXAMPLE_PROGRAMS["block-dot-grid"]();
    for (const b of collect(json)) {
      if (b.type === "knob_list") b.icons = { comment: { text: "tweak me" } };
      if (b.type === "canvas_setup") b.icons = { comment: { text: "size\nand modes" } };
      if (b.type === "canvas_draw") b.icons = { comment: { text: "the frame" } };
    }
    const commented = compileWorkspaceJson(json);
    expect(commented).toMatch(/^\/\/ tweak me\nconst P = knobs\(\{/);
    expect(commented).toContain("// size\n// and modes\nfunction setup() {");
    expect(commented).toContain("// the frame\nfunction draw() {");
    expect(ofType(commented, "knob_list")[0].icons?.comment?.text).toBe("tweak me");
    expect(ofType(commented, "canvas_setup")[0].icons?.comment?.text).toBe("size\nand modes");
    expect(ofType(commented, "canvas_draw")[0].icons?.comment?.text).toBe("the frame");
    expect(regenerate(commented)).toBe(commented);
  });

  test("setup without the canvas lines stays a function", () => {
    const own = "function setup() {\n  createCanvas(100, 100);\n}\n\nfunction draw() {\n  circle(1, 2, 3);\n}\n";
    expect(typesOf(own)).not.toContain("canvas_setup");
    expect(regenerate(own)).toBe(own);
  });

  test("a negative number is a number block", () => {
    const own = "function draw() {\n  circle(-40, 0, 10);\n}\n";
    expect(ofType(own, "math_number").map((b) => b.fields?.NUM)).toEqual([-40, 0, 10]);
    expect(regenerate(own)).toBe(own);
  });

  test("a variable the code declares itself is still read, as code", () => {
    const own = "let x = 5;\n\nfunction draw() {\n  circle(x, 0, 10);\n}\n";
    expect(typesOf(own)).toContain("shape_circle");
    expect(typesOf(own)).not.toContain("variables_get");
    expect(regenerate(own)).toBe(own);
  });
});

describe("code that doesn't parse", () => {
  const broken = "function draw( {\n  background(\"#fff\");\n";

  test("isn't read into blocks", () => {
    expect(() => decompile(broken)).toThrow(SyntaxError);
  });

  test("reports where the error is", () => {
    expect(codeError(broken)).toEqual({ line: 2, column: 13, from: 29, to: 30, message: "Unexpected token" });
  });

  test("reports no error for code that parses", () => {
    expect(codeError("circle(1, 2, 3);\n")).toBeNull();
  });
});

describe("blend modes", () => {
  const sketch = (mode: "still" | "animated", blends: string[]) => {
    const body = ["", ...blends].reduceRight<object | undefined>(
      (next, blend) => ({ ...(blend === "" ? { type: "color_no_stroke" } : { type: "color_blend", fields: { MODE: blend } }), ...(next ? { next: { block: next } } : {}) }),
      undefined,
    );
    return compileWorkspaceJson({
      blocks: {
        languageVersion: 0,
        blocks: [
          { type: "canvas_setup", x: 0, y: 0, fields: { W: 1080, H: 1080, MODE: mode } },
          { type: "canvas_draw", x: 0, y: 400, inputs: { DO: { block: body } } },
        ],
      },
    });
  };

  test.each(["still", "animated"] as const)("a %s sketch starts each frame without one, and reads back into setup and draw blocks", (mode) => {
    const code = sketch(mode, ["MULTIPLY"]);
    expect(code).toContain("function draw() {\n  blendMode(BLEND);\n  noStroke();\n  blendMode(MULTIPLY);\n}");
    expect(typesOf(code)).toContain("canvas_draw");
    expect(ofType(code, "color_blend").map((b) => b.fields?.MODE)).toEqual(["MULTIPLY"]);
    expect(regenerate(code)).toBe(code);
  });

  test("a sketch that doesn't blend has no blend mode", () => {
    expect(sketch("still", [])).not.toContain("blendMode");
  });

  test.each([
    ["no reset", "  noStroke();\n  blendMode(MULTIPLY);\n"],
    ["only the reset", "  blendMode(BLEND);\n  noStroke();\n"],
    ["a comment on the reset", "  // Start fresh\n  blendMode(BLEND);\n  noStroke();\n  blendMode(MULTIPLY);\n"],
  ])("code with %s stays as it is, in setup and draw blocks", (_name, body) => {
    const code = sketch("still", []).replace("  noStroke();\n", body);
    expect(typesOf(code)).toContain("canvas_draw");
    expect(regenerate(code)).toBe(code);
  });
});

describe("empty code", () => {
  test("round trips to the same output twice", () => {
    const once = regenerate("");
    expect(regenerate(once)).toBe(once);
  });
});
