import { beforeAll, describe, expect, test } from "vitest";
import { allSpecs, getSpec, partsOf, type BlockSpec } from "./engine/spec";
import { INPUT_HINTS, inputHint } from "./inputHints";
import { ensureBlocks } from "./registry";

beforeAll(ensureBlocks);

const NEEDS_HINT = new Set(["variable", "column"]);

/**
 * The inputs and fields a block's slots and menus show, with the `if` block's second branch and a growing
 * block's second input. A block that is only a field, like a variable, is described by its own tooltip.
 */
function named(spec: BlockSpec) {
  const parts = partsOf(spec, { elseIfCount: 1, count: 1 });
  if (parts.length === 1) return [];
  return parts.flatMap((p) => {
    if (p.kind === "value") return [{ name: p.name, needed: true }];
    if (p.kind === "field") return [{ name: p.field.name, needed: NEEDS_HINT.has(p.field.kind) }];
    return [];
  });
}

describe("input hints", () => {
  test("every input, and every variable and column a block names, says what it's for", () => {
    const missing = allSpecs().flatMap((spec) => named(spec).flatMap(({ name, needed }) => (needed && !inputHint(spec, name) ? [`${spec.type}.${name}`] : [])));
    expect(missing).toEqual([]);
  });

  test("each hint names an input or field its block has", () => {
    const stale = Object.entries(INPUT_HINTS).flatMap(([type, hints]) => {
      const spec = getSpec(type);
      const names = new Set(spec ? named(spec).flatMap(({ name }) => [name, name.replace(/\d+$/, "")]) : []);
      return Object.keys(hints).flatMap((name) => (names.has(name) ? [] : [`${type}.${name}`]));
    });
    expect(stale).toEqual([]);
  });

  test("each hint starts with the kind of value and has no closing period", () => {
    for (const hints of Object.values(INPUT_HINTS)) {
      for (const hint of Object.values(hints)) {
        expect(hint).toMatch(/^(Number|Color|Palette|Value|True or false|Variable|Column|Row|Name): [a-z0-9]/);
        expect(hint).not.toMatch(/\.$/);
      }
    }
  });

  test("the conditions of if, and every input of a growing block, share one hint", () => {
    expect(inputHint(getSpec("controls_if")!, "IF2")).toBe(INPUT_HINTS.controls_if.IF);
    expect(inputHint(getSpec("random_pick")!, "AB")).toBe(INPUT_HINTS.random_pick.A);
  });
});
