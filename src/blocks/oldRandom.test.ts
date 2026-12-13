import { expect, test } from "vitest";
import { writeAsRandom } from "./oldRandom";

const KNOBS = 'const P = knobs({ palette: ["#111", "#222"], words: ["one", "two"], size: 4, more: { type: "palette", value: [] } });\n';

test.each([
  ["rand()", "random()"],
  ["rand(width)", "random(width)"],
  ["rand(0, rand(5))", "random(0, random(5))"],
  ["randInt(4)", "floor(random(4))"],
  ["randInt(randInt(2), 8) * 2", "floor(random(floor(random(2)), 8)) * 2"],
  ["randInt(n)", "floor(random(0, n))"],
  ["randInt(-3)", "floor(random(0, -3))"],
  ["pick([1, 2])", "random([1, 2])"],
  ["pick([pick(P.palette), 3])", "random([random(P.palette), 3])"],
  ["pick(P.more)", "random(P.more)"],
])("%s becomes %s", (old, next) => {
  expect(writeAsRandom(`${KNOBS}f(${old});\n`)).toBe(`${KNOBS}f(${next});\n`);
});

test("a variable that only ever holds lists can be picked from", () => {
  expect(writeAsRandom("let inks;\ninks = [1, 2];\npick(inks);\n")).toBe("let inks;\ninks = [1, 2];\nrandom(inks);\n");
});

test.each([
  ["a word's letters", 'const word = "abc";\npick(word);'],
  ["a knob that's one of some words", `${KNOBS}pick(P.words);`],
  ["a value worked out while it runs", "pick(list.filter(Boolean));"],
  ["a variable that isn't always a list", 'let a = [1];\na = "abc";\npick(a);'],
  ["a parameter", "const a = [1];\nfunction f(a) {\n  pick(a);\n}"],
  ["a loop's variable", "let a = [1];\nfor (a of words) pick(a);"],
  ["a caught error", "const a = [1];\ntry {\n  f();\n} catch (a) {\n  pick(a);\n}"],
  ["numbers spread from a list", "randInt(...range);"],
  ["the sketch's own function", "function rand() {}\nrand(1);"],
  ["a sketch with its own floor", "const floor = 3;\nrandInt(2);"],
  ["a method", "list.pick([1]);\nP.rand(2);"],
  ["comments and text", "// rand(1)\ntext('pick([1])', 0, 0);"],
])("leaves %s alone", (_, code) => {
  expect(writeAsRandom(code)).toBe(code);
});

test("can change one function and leave the others", () => {
  expect(writeAsRandom("rand(1) + randInt(2);", "randInt")).toBe("rand(1) + floor(random(2));");
});
