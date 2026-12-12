import { describe, expect, test } from "vitest";
import { codeHash } from "./codeHash";

const code = "function draw() {}\n";

describe("codeHash", () => {
  test("is stable and tells different code apart", () => {
    expect(codeHash(code)).toBe(codeHash(code));
    expect(codeHash(code)).not.toBe(codeHash(code + " "));
  });
});
