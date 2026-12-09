import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { HistoryEntry } from "../lib/sketchFormat";
import { getState, registerLiveSender, setState, useStore } from "../state/store";
import { CompareView } from "./CompareView";

vi.mock("../lib/backend", () => ({ backend: { writeSketchFiles: vi.fn(async () => {}) } }));
vi.mock("../sketch/useThumbnail", () => ({ useThumbnail: () => "data:image/png;base64,AAAA" }));

const live = vi.fn();

const a: HistoryEntry = { seed: 11, params: { size: 10, wavy: false, colors: ["#111", "#222"] }, at: 1 };
const b: HistoryEntry = { seed: 22, params: { size: 12.34567, wavy: false, colors: ["#333", "#444"] }, at: 2 };

function Host() {
  return useStore((s) => s.compare) ? <CompareView /> : null;
}

function show(compare: [HistoryEntry, HistoryEntry] = [a, b]) {
  setState({
    current: { id: "sketch", path: "", files: {}, meta: { title: "Sketch", seed: 1, params: { size: 99 } } },
    compare,
  });
  return render(<Host />);
}

beforeEach(() => {
  live.mockClear();
  registerLiveSender(live);
});

describe("CompareView", () => {
  test("shows both versions with their seeds", () => {
    show();
    expect(screen.getByRole("img", { name: "Seed 11" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Seed 22" })).toBeInTheDocument();
    expect(screen.getByText("Comparing two versions of Sketch")).toBeInTheDocument();
  });

  test("lists only the parameters that differ, rounded", () => {
    show();
    expect(screen.getByText(/seed 11/)).toHaveTextContent("seed 11 · size 10 · colors palette");
    expect(screen.getByText(/seed 22/)).toHaveTextContent("seed 22 · size 12.346 · colors palette");
    expect(screen.queryByText(/wavy/)).not.toBeInTheDocument();
  });

  test("shows no differences when only the seed changed", () => {
    show([a, { ...a, seed: 33 }]);
    expect(screen.getByText(/seed 33/)).not.toHaveTextContent("·");
  });

  test("Keep this one restores that version and closes the comparison", async () => {
    show();
    await userEvent.click(screen.getAllByRole("button", { name: "Keep this one" })[1]);
    expect(getState().compare).toBeNull();
    expect(screen.queryByRole("figure")).not.toBeInTheDocument();
    expect(getState().current!.meta).toMatchObject({ seed: 22, params: { size: 12.34567, wavy: false } });
    expect(live).toHaveBeenCalledWith({ type: "setSeed", seed: 22 });
  });
});
