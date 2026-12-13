import { describe, expect, test } from "vitest";
import { P5_CONSTANTS, P5_FUNCTIONS, TENDRIL_FUNCTIONS } from "./completions";
import { decompile } from "./decompile";
import { starterWorkspace } from "./programs";
import { compileWorkspaceJson } from "./registry";
import { suggest } from "./suggest";

const examples = import.meta.glob<string>("../../examples/*/sketch.js", { query: "?raw", import: "default", eager: true });

/** A sketch laid out the way the setup and draw blocks write it. */
const blockSketch = (draw: string, { top = "", setup = "  noLoop();\n" } = {}) =>
  `${top}function setup() {\n  createCanvas(...canvasSize(100, 100));\n  angleMode(DEGREES);\n  rectMode(CENTER);\n${setup}}\n\nfunction draw() {\n  background("#ffffff");\n${draw}}\n`;

/** A sketch written by hand. */
const sketch = (draw: string, { top = "", setup = "" } = {}) => `${top}function setup() {\n  createCanvas(100, 100);\n${setup}}\n\nfunction draw() {\n${draw}}\n`;

const STILL = "`noLoop()` in `setup()`";
const about = (code: string, text: string) => suggest(code).filter((s) => s.message.includes(text));
const fixed = (code: string, text: string) => about(code, text)[0]?.fix?.code;

/** Every call a sketch makes over three frames. random() counts up, so using one more or one less shows. */
function drawn(code: string) {
  const calls: string[] = [];
  let next = 0;
  const env: Record<string, unknown> = { width: 100, height: 100, knobs: (o: object) => o, canvasSize: (w: number, h: number) => [w, h], random: () => ++next };
  for (const name of P5_CONSTANTS) env[name] = name;
  for (const name of [...P5_FUNCTIONS, ...TENDRIL_FUNCTIONS]) env[name] ??= (...args: unknown[]) => void calls.push(`${name}(${JSON.stringify(args)})`);
  const { setup, draw } = new Function(...Object.keys(env), `${code}\nreturn { setup, draw };`)(...Object.values(env)) as Record<string, () => void>;
  setup();
  for (let frame = 0; frame < 3; frame++) draw();
  return calls;
}

describe("sketches that need nothing", () => {
  test.each(Object.entries(examples))("%s has no suggestions", (_, code) => {
    expect(suggest(code)).toEqual([]);
  });

  test("a new sketch has no suggestions", () => {
    expect(suggest(compileWorkspaceJson(starterWorkspace()))).toEqual([]);
  });

  test("code that doesn't parse has no suggestions", () => {
    expect(suggest("function draw( {")).toEqual([]);
  });
});

test("a long sketch gets a short list", () => {
  expect(suggest(sketch("  x = x + noise(x);\n".repeat(1500), { top: "let x = 1;\n\n" }))).toHaveLength(10);
  const points = Array.from({ length: 1500 }, (_, k) => `  vertex(${k * 2}, 5);\n`).join("");
  expect(fixed(sketch(points), "follow a pattern")).toContain("i < 1500;");
});

describe("repeated lines", () => {
  const dots = [10, 30, 50, 70].map((x) => `  circle(${x}, 50, 8);\n`).join("");

  test("become a loop that draws the same", () => {
    const code = blockSketch(dots);
    const next = fixed(code, "follow a pattern")!;
    expect(next).toContain("  for (let i = 0; i < 4; i++) {\n    circle(10 + i * 20, 50, 8);\n  }\n");
    expect(drawn(next)).toEqual(drawn(code));
  });

  test("can come in groups, count down, and sit inside sums", () => {
    const code = blockSketch([0, 1, 2].map((k) => `  fill(P.palette[${k}]);\n  circle(width - ${k * 10}, ${5 - k * 5} * 2, random(3));\n`).join(""), {
      top: 'const P = knobs({\n  palette: ["#111111", "#222222", "#333333"],\n});\n\n',
    });
    const next = fixed(code, "follow a pattern")!;
    expect(next).toContain("fill(P.palette[i]);");
    expect(drawn(next)).toEqual(drawn(code));
  });

  test("take a counter the sketch doesn't use", () => {
    expect(fixed(sketch(`  const i = random(3);\n${dots}  circle(i, i, i);\n`), "follow a pattern")).toContain("for (let j = 0;");
  });

  test.each([
    ["uneven steps", "  circle(10, 5, 8);\n  circle(20, 5, 8);\n  circle(40, 5, 8);\n  circle(50, 5, 8);\n"],
    ["fractions, which can round differently", "  circle(0.1, 5, 8);\n  circle(0.2, 5, 8);\n  circle(0.3, 5, 8);\n  circle(0.4, 5, 8);\n"],
    ["too few lines to be worth it", "  circle(10, 5, 8);\n  circle(20, 5, 8);\n  circle(30, 5, 8);\n"],
    ["comments that would be lost", "  circle(10, 5, 8); // a\n  circle(20, 5, 8); // b\n  circle(30, 5, 8); // c\n  circle(40, 5, 8); // d\n"],
  ])("are left alone with %s", (_, draw) => {
    expect(about(blockSketch(draw), "follow a pattern")).toEqual([]);
  });
});

describe("a still picture that keeps redrawing", () => {
  const animated = { setup: "  loopLength(6);\n" };

  test("gets noLoop(), and the setup block becomes still", () => {
    const next = fixed(blockSketch("  circle(50, 50, 8);\n", animated), STILL)!;
    expect(next).toContain("  rectMode(CENTER);\n  noLoop();\n");
    expect(JSON.stringify(decompile(next))).toContain('"MODE":"still"');
  });

  test("is found in code with helpers and knobs", () => {
    const code = sketch("  background(P.paper);\n  dot(3);\n", { top: 'const P = knobs({\n  paper: "#ffffff",\n});\n\nfunction dot(x) {\n  fill(0);\n  circle(x, x, x);\n}\n\n' });
    expect(fixed(code, STILL)).toContain("  createCanvas(100, 100);\n  noLoop();\n");
  });

  test("can use randomness when draw() starts from the seed", () => {
    expect(about(sketch("  randomSeed(seed());\n  background(255);\n  circle(random(9), 5, 5);\n"), STILL)).toHaveLength(1);
    expect(about(sketch("  background(255);\n  circle(random(9), 5, 5);\n"), STILL)).toEqual([]);
  });

  test.each([
    ["uses time", "  background(255);\n  circle(osc(1, 5, 6), 5, 5);\n", ""],
    ["follows the mouse", "  background(255);\n  circle(mouseX, 5, 5);\n", ""],
    ["counts up", "  background(255);\n  x += 1;\n  circle(x, 5, 5);\n", "let x = 0;\n\n"],
    ["moves things in a list", "  background(255);\n  for (const d of dots) circle(d.x++, 5, 5);\n", "const dots = [{ x: 1 }];\n\n"],
    ["answers clicks", "  background(255);\n  circle(5, 5, 5);\n", "function mousePressed() {\n  circle(1, 1, 1);\n}\n\n"],
    ["builds up without a background", "  circle(5, 5, 5);\n  circle(9, 9, 9);\n", ""],
    ["fades with a see-through background", "  background(255, 10);\n  circle(5, 5, 5);\n", ""],
    ["has a background knob that's see-through", "  background(P.paper);\n  circle(5, 5, 5);\n", 'const P = knobs({\n  paper: "#ffffff20",\n});\n\n'],
    ["sets a fill that carries over to the next frame", '  background(255);\n  circle(5, 5, 5);\n  fill("#ff0000");\n  circle(9, 9, 9);\n', ""],
    ["calls something unknown", "  background(255);\n  circle(wobble(), 5, 5);\n", ""],
    ["only has a background", "  background(255);\n", ""],
  ])("isn't suggested when the sketch %s", (_, draw, top) => {
    expect(about(sketch(draw, { top }), STILL)).toEqual([]);
  });
});

describe("slow calls", () => {
  test("a new canvas every frame is pointed out, even in a helper", () => {
    const code = sketch("  layer();\n", { top: "function layer() {\n  const g = createGraphics(9, 9);\n  image(g, 0, 0);\n}\n\n" });
    expect(about(code, "createGraphics()")).toMatchObject([{ line: 2 }]);
  });

  test("a canvas made once, or in a still sketch, is fine", () => {
    expect(about(sketch("  if (!g) g = createGraphics(9, 9);\n  image(g, time(), 0);\n", { top: "let g;\n\n" }), "createGraphics()")).toEqual([]);
    expect(about(sketch("  layer();\n", { top: "let g;\n\nfunction layer() {\n  if (g) return;\n  g = createGraphics(9, 9);\n}\n\n" }), "createGraphics()")).toEqual([]);
    expect(about(sketch("  image(createGraphics(9, 9), 0, 0);\n", { setup: "  noLoop();\n" }), "createGraphics()")).toEqual([]);
  });

  test("loading pixels in a loop is pointed out only when nothing is drawn in it", () => {
    const loop = (body: string) => sketch(`  for (let y = 0; y < height; y++) {\n    loadPixels();\n    ${body}\n  }\n`);
    expect(about(loop("pixels[y] = floor(noise(y) * 255);"), "loadPixels()")).toMatchObject([{ line: 7 }]);
    expect(about(loop("circle(pixels[y], y, 3);"), "loadPixels()")).toEqual([]);
  });
});

/** Every shape a sketch draws over three frames, with the styles it's drawn in. Knobs take their default, or `P`. */
function painted(code: string, P?: object) {
  const shapes: string[] = [];
  let styles: Record<string, string> = {};
  const saved: Array<typeof styles> = [];
  const env: Record<string, unknown> = { width: 100, height: 100, canvasSize: () => [100, 100], knobs: (o: Record<string, { value?: unknown }>) => P ?? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.value ?? v])) };
  for (const name of [...P5_CONSTANTS, "mouseX"]) env[name] = name;
  for (const name of P5_FUNCTIONS) env[name] ??= () => undefined;
  for (const name of ["circle", "square", "text"]) env[name] = (...args: unknown[]) => void shapes.push(JSON.stringify([name, args, Object.entries(styles).sort()]));
  for (const name of ["fill", "stroke", "strokeWeight", "textSize"]) env[name] = (...args: unknown[]) => void (styles = { ...styles, [name]: JSON.stringify(args) });
  env.noStroke = () => void (styles = { ...styles, stroke: "none" });
  env.noFill = () => void (styles = { ...styles, fill: "none" });
  env.push = () => void saved.push(styles);
  env.pop = () => void (styles = saved.pop()!);
  env.noise = (x: number) => x / 2;
  const { setup, draw } = new Function(...Object.keys(env), `${code}\nreturn { setup, draw };`)(...Object.values(env)) as Record<string, () => void>;
  setup();
  for (let frame = 0; frame < 3; frame++) draw();
  return shapes;
}

describe("code that does the same each time a loop runs", () => {
  const SAME = "each time";
  const top = 'const P = knobs({\n  count: { min: 1, max: 9, value: 4 },\n  dots: { min: 0, max: 9, value: 4 },\n  ink: "#112233",\n});\n\n';
  const loop = (body: string, head = "let i = 0; i < P.count; i++") => `  for (${head}) {\n${body}  }\n`;
  const CIRCLE = "    circle(i, i, 5);\n";

  test("styles move before the loop, in a sketch made of blocks too", () => {
    const code = blockSketch(loop(`    noStroke();\n    fill(P.ink); // dark\n${CIRCLE}`), { top });
    const next = fixed(code, SAME)!;
    expect(about(code, SAME)[0].message).toBe("2 lines in this loop do the same thing each time it runs, so they can go before it.");
    expect(next).toContain(`  noStroke();\n  fill(P.ink); // dark\n  for (let i = 0; i < P.count; i++) {\n${CIRCLE}  }\n`);
    expect(painted(next)).toEqual(painted(code));
    expect(about(next, SAME)).toEqual([]);
  });

  test("a variable moves along with the variables and styles that use it", () => {
    const code = sketch(loop(`    const r = width / 10;\n    const d = max(r, 3) * 2;\n    strokeWeight(d);\n    circle(i * d, i, d);\n`), { top });
    const next = fixed(code, SAME)!;
    expect(next).toContain("  strokeWeight(d);\n  for (");
    expect(painted(next)).toEqual(painted(code));
  });

  test("one line is named in the message", () => {
    expect(about(sketch(loop(`    noStroke();\n${CIRCLE}`), { top }), SAME)[0].message).toBe("`noStroke()` does the same thing each time the loop runs, so it can go before the loop.");
    expect(about(sketch(loop("    const r = width / 10;\n    circle(i, i, r);\n"), { top }), SAME)[0].message).toBe("`r` is the same each time the loop runs, so it can be set before the loop.");
  });

  test("a line in a grid moves out of both loops at once", () => {
    const code = sketch("  for (let y = 0; y < 3; y++) {\n    for (let x = 0; x < 3; x++) {\n      fill(P.ink);\n      circle(x, y, 5);\n    }\n  }\n", { top });
    const next = fixed(code, SAME)!;
    expect(next).toContain("  fill(P.ink);\n  for (let y");
    expect(painted(next)).toEqual(painted(code));
  });

  test("a line that changes with the outer loop only leaves the inner one", () => {
    const code = sketch("  for (let y = 0; y < 3; y++) {\n    for (let x = 0; x < 3; x++) {\n      fill(y * 9);\n      circle(x, y, 5);\n    }\n  }\n");
    const next = fixed(code, SAME)!;
    expect(next).toContain("    fill(y * 9);\n    for (let x");
    expect(painted(next)).toEqual(painted(code));
  });

  test("a style inside push() and pop() moves when nothing later is drawn with it", () => {
    const body = "    push();\n    translate(i, 0);\n    fill(P.ink);\n    circle(0, 0, 5);\n    pop();\n";
    const code = sketch(`  background(255);\n${loop(body)}`, { top });
    expect(painted(fixed(code, SAME)!)).toEqual(painted(code));
    expect(about(sketch(`${loop(body)}  fill(0);\n  square(1, 1, 5);\n`, { top }), SAME)).toHaveLength(1);
    expect(about(sketch(`${loop(body)}  square(1, 1, 5);\n`, { top }), SAME)).toEqual([]);
    expect(about(sketch(`  square(1, 1, 5);\n${loop(body)}`, { top }), SAME)).toEqual([]);
    expect(about(sketch(loop(`${body}    square(i, 1, 5);\n`), { top }), SAME)).toEqual([]);
  });

  test("a loop that might not run keeps a style that would show in what's drawn after it", () => {
    const dots = loop(`    fill(P.ink);\n${CIRCLE}`, "let i = 0; i < P.dots; i++");
    expect(about(sketch(`${dots}  square(1, 1, 5);\n`, { top }), SAME)).toEqual([]);
    const code = sketch(`  fill(0);\n  square(1, 1, 5);\n${dots}`, { top });
    const none = { count: 1, dots: 0, ink: "#112233" };
    expect(painted(fixed(code, SAME)!, none)).toEqual(painted(code, none));
  });

  test("blank lines the move didn't make are kept", () => {
    const code = sketch(loop(`\n\n    translate(i, 0);\n    noStroke();\n${CIRCLE}`), { top });
    expect(fixed(code, SAME)).toContain("i++) {\n\n\n    translate(i, 0);\n    circle");
  });

  test("a comment above the line leaves the move to the person", () => {
    const [found] = about(sketch(loop(`    // no outlines\n    noStroke();\n${CIRCLE}`), { top }), SAME);
    expect(found).toBeDefined();
    expect(found.fix).toBeUndefined();
  });

  test.each([
    ["uses the counter", `    fill(i);\n${CIRCLE}`],
    ["is random", `    fill(random(255));\n${CIRCLE}`],
    ["is random through a variable", "    const r = random(9);\n    circle(i, i, r);\n"],
    ["changes back and forth", `    fill(0);\n${CIRCLE}    fill(255);\n    square(i, i, 2);\n`],
    ["comes after something drawn", `${CIRCLE}    fill(P.ink);\n`],
    ["starts over each time", "    let x = 0;\n    x += i;\n    circle(x, i, 5);\n"],
    ["makes a new list each time", "    const list = [];\n    list.push(i);\n    circle(list.length, i, 5);\n"],
    ["uses something the loop changes", `    fill(shade);\n    shade += 5;\n${CIRCLE}`],
    ["uses something a helper changes", `    fill(shade);\n    darken();\n${CIRCLE}`],
    ["uses a color the loop fades", `    fill(ink);\n    ink.setAlpha(i);\n${CIRCLE}`],
    ["comes after a variable whose value draws something", `    const h = bar(i);\n    fill(P.ink);\n    circle(i, i, h);\n`],
    ["competes with a helper's style", `    fill(P.ink);\n${CIRCLE}    red();\n`],
    ["only happens sometimes", `    if (i > 2) fill(P.ink);\n${CIRCLE}`],
    ["has a name used elsewhere", "    const size = 5;\n    circle(i, i, size);\n  }\n  for (let k = 0; k < 2; k++) {\n    const size = k;\n    square(k, k, size);\n"],
    ["is all the loop does", "    noStroke();\n"],
  ])("a line stays when it %s", (_, body) => {
    const helpers = "let shade = 0;\nlet ink;\n\nfunction darken() {\n  shade += 5;\n}\n\nfunction red() {\n  fill(255, 0, 0);\n}\n\nfunction bar(n) {\n  square(n, n, 5);\n  return n;\n}\n\n";
    expect(about(sketch(loop(body), { top: top + helpers }), SAME)).toEqual([]);
  });

  test("styles stay when a callback or method might draw", () => {
    const code = sketch(loop(`    fill(P.ink);\n    dot.show();\n${CIRCLE}`), { top: `${top}const dot = {\n  show() {\n    circle(1, 1, 1);\n  },\n};\n\n` });
    expect(about(code, SAME)).toEqual([]);
  });
});

describe("leftovers", () => {
  const top = "const P = knobs({\n  size: 5,\n  gap: 3, // space between\n});\n\n";

  test("a backtick in a knob's name doesn't break up the message", () => {
    const code = sketch("  circle(P.size, time(), 5);\n", { top: 'const P = knobs({\n  size: 5,\n  "a`b": 3,\n});\n\n' });
    expect(about(code, "knob")[0].message).toBe("Nothing uses the knob `ab`, so changing it does nothing.");
  });

  test("an unused knob can be removed", () => {
    const next = fixed(sketch("  circle(P.size, time(), 5);\n", { top }), "knob `gap`");
    expect(next).toContain("const P = knobs({\n  size: 5,\n});");
  });

  test.each([
    ["another knob's range", "  circle(P.size, time(), 5);\n", top.replace("size: 5", "size: { min: 0, max: () => P.gap, value: 1 }")],
    ["a name worked out while it runs", "  circle(P[random(names)], time(), 5);\n", top],
    ["the knobs being passed along", "  dots(P);\n", top],
  ])("a knob is in use through %s", (_, draw, knobs) => {
    expect(about(sketch(draw, { top: knobs }), "Nothing uses the knob")).toEqual([]);
  });

  test("an unused variable can be removed, but not one that uses up a random number", () => {
    expect(fixed(sketch("  const a = width / 2;\n  circle(time(), 5, 5);\n"), "variable `a`")).not.toContain("const a");
    expect(about(sketch("  const a = random(5);\n  circle(random(9), 5, 5);\n"), "variable `a`")).toEqual([]);
  });
});

describe("long assignments", () => {
  test("get shorter and keep their order of operations", () => {
    const code = sketch("  let y = 9;\n  y = y - (3 - 1);\n  circle(y, 5, 5);\n");
    const next = fixed(code, "shorter")!;
    expect(about(code, "shorter")[0].short).toBe("y -= 3 - 1");
    expect(next).toContain("y -= 3 - 1;");
    expect(drawn(next)).toEqual(drawn(code));
  });

  test("aren't suggested when the short form has no block", () => {
    const code = (op: string) => blockSketch(`  x = x ${op} 2;\n  circle(x, 5, 5);\n`, { top: "let x;\n\n" });
    expect(about(code("+"), "shorter")).toHaveLength(1);
    expect(about(code("*"), "shorter")).toEqual([]);
  });
});

describe("deprecated functions", () => {
  test("each gets one suggestion, with p5.js's version of every call", () => {
    const code = sketch("  circle(rand(5), rand(9), randInt(2, 8));\n");
    expect(about(code, "deprecated").map((s) => s.message.split(" ")[0])).toEqual(["`rand()`", "`randInt()`"]);
    expect(fixed(code, "`rand()` is deprecated")).toBe(code.replaceAll("rand(", "random("));
    expect(fixed(code, "`randInt()` is deprecated")).toBe(code.replace("randInt(2, 8)", "floor(random(2, 8))"));
  });

  test("a call that random() might not match is left to the person", () => {
    const [found] = about(sketch("  text(pick(word), 0, 0);\n", { top: 'const word = "abc";\n\n' }), "`pick()` is deprecated");
    expect(found.line).toBe(8);
    expect(found.fix).toBeUndefined();
    expect(found.message).toContain("`random([...text])`");
  });

  test("the sketch's own function with one of their names is fine", () => {
    expect(about(`${sketch("  pick(3);\n")}\nfunction pick(n) {\n  circle(n, n, n);\n}\n`, "deprecated")).toEqual([]);
  });
});
