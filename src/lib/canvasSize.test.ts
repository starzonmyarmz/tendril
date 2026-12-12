import { describe, expect, test } from "vitest";
import { shownSize, withSize, writtenSize } from "./canvasSize";
import { codeHash } from "./codeHash";

const setup = (body: string) => `function setup() {\n  ${body}\n}\n`;

describe("writtenSize", () => {
  test.each([
    ["createCanvas(...canvasSize(400, 500));", [400, 500]],
    ["const [w, h] = canvasSize( 400 , 500 );\n  createCanvas(w, h);", [400, 500]],
    ["createCanvas(400, 500);", [400, 500]],
    ["createCanvas(400, 500, WEBGL);", [400, 500]],
    ["// createCanvas(1, 2);\n  createCanvas(400, 500);", [400, 500]],
    ['text("createCanvas(1, 2)", 0, 0);\n  createCanvas(400, 500);', [400, 500]],
    ["text(`createCanvas(1, 2)`, 0, 0);\n  createCanvas(400, 500);", [400, 500]],
  ])("reads the numbers in %s", (body, size) => {
    expect(writtenSize(setup(body))?.size).toEqual(size);
  });

  test.each([
    "createCanvas(...canvasSize(W, H));",
    "createCanvas(...canvasSize());",
    "createCanvas(400);",
    "createCanvas(400.5, 500);",
    "createCanvas(400 * 2, 500);",
    "createCanvas(400, 500 / 2);",
    "createCanvas(windowWidth, windowHeight);",
    "if (tall) createCanvas(400, 800);\n  else createCanvas(800, 400);",
    "createCanvas(400, 500);\n  resizeCanvas(800, 800);",
    "pg.createCanvas(400, 500);",
    "noLoop();",
  ])("has nothing to rewrite in %s", (body) => {
    expect(writtenSize(setup(body))).toBeNull();
  });
});

describe("shownSize", () => {
  test("an override wins only where the code asks for canvasSize()", () => {
    expect(shownSize(writtenSize("createCanvas(...canvasSize(400, 500));"), [1080, 1080])).toEqual([1080, 1080]);
    expect(shownSize(writtenSize("createCanvas(400, 500);"), [1080, 1080])).toEqual([400, 500]);
    expect(shownSize(null, [1080, 1080])).toEqual([1080, 1080]);
  });
});

describe("withSize", () => {
  const resized = (code: string, blocks?: object) => {
    const files = { "sketch.js": code, ...(blocks && { "blocks.json": JSON.stringify(blocks) }) };
    const out = withSize(files, writtenSize(code)!, [1500, 1000]);
    return { code: out["sketch.js"], blocks: out["blocks.json"] && JSON.parse(out["blocks.json"]) };
  };

  test("changes only the numbers", () => {
    expect(resized(setup("createCanvas(400, 500, WEBGL); // 400, 500")).code).toBe(setup("createCanvas(1500, 1000, WEBGL); // 400, 500"));
  });

  const code = setup("createCanvas(...canvasSize(400, 500));");
  const hat = (w: number, h: number) => ({ type: "canvas_setup", x: 7, y: 9, fields: { W: w, H: h, MODE: "still" } });

  test("changes the setup block and keeps the rest of blocks.json", () => {
    const loose = { type: "shape_circle", x: 50, y: 60 };
    const { code: next, blocks } = resized(code, { blocks: { blocks: [hat(400, 500), loose] }, codeHash: codeHash(code) });
    expect(blocks).toEqual({ blocks: { blocks: [hat(1500, 1000), loose] }, codeHash: codeHash(next) });
  });

  test("changes a line of code in a block", () => {
    const line = (text: string) => ({ blocks: { blocks: [{ type: "code_function", inputs: { DO: { block: { type: "code_line", fields: { CODE: text } } } } }] } });
    expect(resized(code, line("createCanvas(...canvasSize(400, 500));")).blocks).toEqual(line("createCanvas(...canvasSize(1500, 1000));"));
  });

  test("leaves a commented-out size alone in the blocks, as in the code", () => {
    const lines = (size: string) => ["// canvasSize(400, 500)", `createCanvas(...canvasSize(${size}));`];
    const blocks = (size: string) => ({ blocks: { blocks: lines(size).map((CODE) => ({ type: "code_line", fields: { CODE } })) } });
    const out = resized(setup(lines("400, 500").join("\n  ")), blocks("400, 500"));
    expect(out).toEqual({ code: setup(lines("1500, 1000").join("\n  ")), blocks: blocks("1500, 1000") });
  });

  test("leaves blocks saved with other code alone", () => {
    expect(resized(code, { blocks: { blocks: [hat(400, 500)] }, codeHash: "old" }).blocks).toBeUndefined();
  });
});
