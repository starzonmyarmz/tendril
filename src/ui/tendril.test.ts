import { describe, expect, test } from "vitest";
import committed from "../../src-tauri/icons/icon.svg?raw";
import { iconSvg, SIDE_BRANCHES_AT, tendrilPath } from "./tendril";

describe("tendril", () => {
  test("the committed icon.svg is the fully grown tendril", () => {
    expect(committed).toBe(iconSvg());
  });

  test("nothing has grown at the start", () => {
    expect(tendrilPath(0, 0)).toBe("");
  });

  test("the stem grows before the curl, which joins with fillets once grown", () => {
    const stemOnly = tendrilPath(0.5, 0);
    expect(stemOnly.match(/M/g)).toHaveLength(1);
    expect(tendrilPath(1, 1).match(/M/g)!.length).toBeGreaterThan(2);
    expect(SIDE_BRANCHES_AT).toBeGreaterThan(0.2);
    expect(SIDE_BRANCHES_AT).toBeLessThan(0.5);
  });
});
