import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { Stage } from "../app/Stage";
import { getState, setState } from "../state/store";

vi.mock("../lib/backend", () => ({ backend: { writeSketchFiles: vi.fn(async () => {}) } }));
vi.mock("../app/VariationStrip", () => ({ VariationStrip: () => null }));

function sketchIsReady(width: unknown, height: unknown) {
  const frameId = /"frameId":"([^"]+)"/.exec(screen.getByTitle("Sketch").getAttribute("srcdoc")!)![1];
  act(() => {
    window.dispatchEvent(new MessageEvent("message", { data: { source: "tendril-sketch", type: "ready", frameId, width, height } }));
  });
}

beforeEach(() => {
  setState((s) => ({
    current: { id: "sketch", path: "", files: { "sketch.js": "" }, meta: { title: "Sketch", seed: 1 } },
    compare: null,
    runtime: { ...s.runtime, width: 0, height: 0, ready: false },
  }));
});

describe("the size a sketch reports", () => {
  test("is kept when it's made of numbers", () => {
    render(<Stage />);
    sketchIsReady(1080, 1350);
    expect(getState().runtime).toMatchObject({ ready: true, width: 1080, height: 1350 });
  });

  test.each([
    ["an object", { paper: "#f4f2ee" }],
    ["a color", "#f4f2ee"],
    ["not a number", NaN],
    ["endless", Infinity],
  ])("doesn't take the app down when its height is %s", (_, height) => {
    render(<Stage />);
    sketchIsReady(1080, height);
    expect(screen.getByRole("region", { name: "Canvas" })).toBeInTheDocument();
    expect(getState().runtime).toMatchObject({ ready: true, width: 1080, height: 0 });
  });
});
