import { describe, expect, test } from "vitest";
import { usesRandomness } from "./usesRandomness";

describe("usesRandomness", () => {
  test.each(["seed() % 360", "fill(`hsl(${rand(0, 360)}, 50%, 50%)`)", "rand(0, 10)", "randInt(5)", "pick(colors)", "if (chance(0.5)) {}", "loopNoise(x, y, 1)", "random()", "randomGaussian ()", "noise(x)", "shuffle(list)"])(
    "finds the seeded call in %s",
    (code) => {
      expect(usesRandomness(`function draw() {\n  ${code};\n}`)).toBe(true);
    },
  );

  test("is false for a sketch with no seeded calls", () => {
    expect(usesRandomness("function draw() {\n  background(244);\n  circle(width / 2, height / 2, 200);\n}")).toBe(false);
  });

  test("ignores Math.random, method calls, longer names and seed setters", () => {
    expect(usesRandomness("x = Math.random();")).toBe(false);
    expect(usesRandomness("list.shuffle(); this.pick(1);")).toBe(false);
    expect(usesRandomness("randomSeed(1); noiseSeed(2); myrand(3);")).toBe(false);
  });

  test("ignores comments and strings", () => {
    expect(usesRandomness("// rand(1)\n/* noise(2) */\ntext('random(3)', 0, 0);")).toBe(false);
  });

  test("is false when there is no code", () => {
    expect(usesRandomness(undefined)).toBe(false);
    expect(usesRandomness("")).toBe(false);
  });
});
