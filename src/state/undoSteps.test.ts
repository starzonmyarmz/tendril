import { beforeEach, describe, expect, test } from "vitest";
import { UndoSteps, type PlayValues } from "./undoSteps";

let seed: number;
let steps: UndoSteps;

function apply(values: PlayValues) {
  if (values.seed === seed) return null;
  const replaced = { seed };
  seed = values.seed!;
  return replaced;
}

function change(next: number, subject: string | null, { held = false, at = 0 } = {}) {
  steps.add({ seed }, subject, held, at);
  seed = next;
}

beforeEach(() => {
  seed = 0;
  steps = new UndoSteps(apply);
});

describe("UndoSteps", () => {
  test("goes back and forward one change at a time", () => {
    change(1, null);
    change(2, null);
    steps.undo();
    expect(seed).toBe(1);
    steps.undo();
    expect(seed).toBe(0);
    steps.undo();
    expect(seed).toBe(0);
    steps.redo();
    steps.redo();
    expect(seed).toBe(2);
    steps.undo();
    expect(seed).toBe(1);
  });

  test("quick changes to the same thing are one step", () => {
    change(1, "seed", { at: 0 });
    change(2, "seed", { at: 900 });
    change(3, "seed", { at: 1800 });
    change(4, "seed", { at: 3000 });
    steps.undo();
    expect(seed).toBe(3);
    steps.undo();
    expect(seed).toBe(0);
  });

  test("quick changes to different things aren't", () => {
    change(1, "a");
    change(2, "b");
    steps.undo();
    expect(seed).toBe(1);
  });

  test("a held step takes changes however slow, until it's let go", () => {
    change(1, "seed", { held: true, at: 0 });
    change(2, "seed", { held: true, at: 9000 });
    steps.seal();
    change(3, "seed", { held: true, at: 9100 });
    steps.undo();
    expect(seed).toBe(2);
    steps.undo();
    expect(seed).toBe(0);
  });

  test("a new change drops what could be redone", () => {
    change(1, null);
    steps.undo();
    expect(steps.canRedo).toBe(true);
    change(5, null);
    expect(steps.canRedo).toBe(false);
  });

  test("skips steps that change nothing", () => {
    change(1, null);
    change(1, null);
    steps.undo();
    expect(seed).toBe(0);
    expect(steps.canUndo).toBe(false);
  });

  test("a change right after an undo is its own step", () => {
    change(1, "seed");
    change(2, "other");
    steps.undo();
    change(3, "seed");
    steps.undo();
    expect(seed).toBe(1);
  });
});
