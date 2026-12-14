import { describe, expect, test } from "vitest";
import { usesKeyboard } from "./usesKeyboard";

describe("usesKeyboard", () => {
  test.each([
    "function keyPressed() { x += 1; }",
    "function draw() { if (keyIsPressed) x++; }",
    "function draw() { if (keyIsDown(LEFT_ARROW)) x--; }",
    "const keyTyped = () => {};",
    "window.addEventListener('keydown', move);",
    'document.addEventListener("keyup", stop);',
    "window.onkeydown = move;",
  ])("finds the key handling in %s", (code) => {
    expect(usesKeyboard(code)).toBe(true);
  });

  test.each([
    undefined,
    "",
    "function mousePressed() { x += 1; }",
    "// keyPressed() would go here\n/* keyIsDown(32) */",
    'text("keyPressed", 0, 0);',
    "const keys = Object.keys(P); for (const key of keys) print(key);",
    "state.keyCode = 1;",
  ])("finds none in %s", (code) => {
    expect(usesKeyboard(code)).toBe(false);
  });
});
