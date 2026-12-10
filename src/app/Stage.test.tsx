import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { HistoryEntry } from "../lib/sketchFormat";
import { getState, setState } from "../state/store";
import { Stage } from "./Stage";

vi.mock("../sketch/LiveFrame", () => ({ LiveFrame: () => null }));
vi.mock("./CompareView", () => ({ CompareView: () => null }));
vi.mock("./VariationStrip", () => ({ VariationStrip: () => null }));

const entry: HistoryEntry = { seed: 1, params: {}, at: 1 };

function resizeSketch(width: number, height: number) {
  act(() => setState((s) => ({ runtime: { ...s.runtime, width, height } })));
}

beforeEach(() => {
  setState((s) => ({
    current: { id: "sketch", path: "", files: {}, meta: { title: "Sketch", seed: 1 } },
    compare: null,
    focusMode: false,
    runtime: { ...s.runtime, width: 1080, height: 1080, ready: false },
  }));
});

describe("Stage", () => {
  test("eases the mat to a new aspect ratio, then stops easing", () => {
    render(<Stage />);
    resizeSketch(1080, 1350);
    const mat = screen.getByRole("figure");
    expect(mat).toHaveClass("is-reshaping");

    fireEvent.transitionEnd(mat);
    expect(mat).not.toHaveClass("is-reshaping");
  });

  test("doesn't ease the mat for a ratio change made while comparing", () => {
    render(<Stage />);
    act(() => setState({ compare: [entry, entry] }));
    resizeSketch(1080, 1350);
    act(() => setState({ compare: null }));

    expect(getState().runtime.height).toBe(1350);
    expect(screen.getByRole("figure")).not.toHaveClass("is-reshaping");
  });
});
