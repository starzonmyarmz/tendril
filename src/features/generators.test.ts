import { describe, expect, test, vi } from "vitest";
import type { KnobSchema } from "../../runtime/tendril.d.ts";
import { allCommands } from "../app/commands";
import { getState, setState } from "../state/store";
import "./generators";

vi.mock("../lib/backend", () => ({ backend: {} }));

const paper: KnobSchema = { paper: { type: "color", value: "#ffffff", label: "Paper" } };
const size: KnobSchema = { size: { type: "range", min: 0, max: 10, step: 1, value: 5, label: "Size" } };

function mutateCommands(schema: KnobSchema, sketchJs: string) {
  setState({ current: { id: "sketch", path: "", files: { "sketch.js": sketchJs }, meta: { title: "Sketch", seed: 7 } }, schema });
  return allCommands()
    .map((c) => c.title)
    .filter((t) => /mutate/i.test(t));
}

describe("mutate commands", () => {
  test("are only listed when they can change the sketch", () => {
    expect(mutateCommands(size, "circle(5, 5, 5);")).toEqual(["Mutate", "Wild mutate"]);
    expect(mutateCommands(paper, "circle(random(5), 5, 5);")).toEqual(["Wild mutate"]);
    expect(mutateCommands(paper, "circle(5, 5, 5);")).toEqual([]);
  });

  test("Wild mutate keeps the seed of a sketch without randomness", () => {
    mutateCommands(size, "circle(5, 5, 5);");
    allCommands().find((c) => c.title === "Wild mutate")!.run();
    expect(getState().current!.meta.seed).toBe(7);
    expect(getState().current!.meta.params!.size).not.toBe(5);
  });
});
