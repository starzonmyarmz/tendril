import { expect, test } from "vitest";
import { sameValue } from "./sameValue";

test.each([
  [1, 1, true],
  [1, "1", false],
  [["#fff", "#000"], ["#fff", "#000"], true],
  [["#fff", "#000"], ["#000", "#fff"], false],
  [{ size: 10 }, { size: 10 }, true],
  [undefined, undefined, true],
  [undefined, null, false],
])("sameValue(%j, %j) is %j", (a, b, same) => {
  expect(sameValue(a, b)).toBe(same);
});
