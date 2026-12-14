import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { KnobSchema } from "../../runtime/tendril.d.ts";
import type { HistoryEntry, SketchMeta } from "../lib/sketchFormat";
import { actions, getState, registerLiveSender, setState } from "../state/store";
import { VariationStrip } from "./VariationStrip";

vi.mock("../lib/backend", () => ({ backend: { writeSketchFiles: vi.fn(async () => {}) } }));
vi.mock("../sketch/useThumbnail", () => ({ useThumbnail: () => null }));

const live = vi.fn();

const schema: KnobSchema = {
  size: { type: "range", min: 0, max: 100, step: 1, value: 10, label: "Size" },
};

const colorOnly: KnobSchema = {
  paper: { type: "color", value: "#f4f2ee", label: "Paper" },
};

const entries: HistoryEntry[] = [
  { seed: 101, params: { size: 10 }, at: 3 },
  { seed: 102, params: { size: 20 }, at: 2 },
  { seed: 103, params: { size: 30 }, at: 1 },
];

const RANDOM_SKETCH = "function draw() { circle(random(0, width), 50, 20); }";

function show(meta: Partial<SketchMeta> = {}, s: KnobSchema = schema, sketchJs = RANDOM_SKETCH) {
  setState({
    current: { id: "sketch", path: "", files: { "sketch.js": sketchJs }, meta: { title: "Sketch", seed: 7, params: { size: 10 }, ...meta } },
    schema: s,
    runtime: { ...getState().runtime, ready: true },
    compare: null,
  });
  return render(<VariationStrip />);
}

const tab = (name: string) => screen.getByRole("radio", { name });
const thumbs = (name = /^(Seed|Mutation|Version) /) => screen.getAllByRole("button", { name });
const seedOf = (el: HTMLElement) => Number(/seed (\d+)/i.exec(el.getAttribute("title")!)![1]);

beforeEach(() => {
  live.mockClear();
  registerLiveSender(live);
});

describe("VariationStrip", () => {
  test("starts on eight candidate seeds and picking one sets the sketch's seed", async () => {
    show();
    expect(tab("Seeds")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("The same sketch with different random numbers.")).toBeInTheDocument();
    expect(thumbs()).toHaveLength(8);
    const pick = thumbs()[3];
    await userEvent.click(pick);
    expect(getState().current!.meta.seed).toBe(seedOf(pick));
    expect(pick).toHaveAttribute("aria-pressed", "true");
    expect(live).toHaveBeenCalledWith({ type: "setSeed", seed: seedOf(pick) });
    expect(getState().current!.meta.history![0].seed).toBe(seedOf(pick));
  });

  test("Show different seeds draws a fresh batch", async () => {
    show();
    const before = thumbs().map((t) => t.getAttribute("title"));
    await userEvent.click(screen.getByRole("button", { name: "Show different seeds" }));
    expect(thumbs().map((t) => t.getAttribute("title"))).not.toEqual(before);
  });

  test("History is empty until something is tried", async () => {
    show();
    await userEvent.click(tab("History"));
    expect(screen.getByText("Every seed and knob setting you try is kept here.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Seed|Mutation|Version) / })).not.toBeInTheDocument();
  });

  test("History counts its entries and clicking one restores it", async () => {
    show({ history: entries });
    await userEvent.click(tab("History (3)"));
    expect(thumbs().map(seedOf)).toEqual([101, 102, 103]);
    await userEvent.click(screen.getByRole("button", { name: "Version 2, seed 102" }));
    expect(getState().current!.meta).toMatchObject({ seed: 102, params: { size: 20 } });
    expect(live).toHaveBeenCalledWith({ type: "setKnobs", values: { size: 20 } });
  });

  test("History marks the version the sketch is showing", async () => {
    show({ history: entries });
    await userEvent.click(tab("History (3)"));
    const marked = () => thumbs().filter((t) => t.getAttribute("aria-current") === "true").map(seedOf);
    expect(marked()).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Version 2, seed 102" }));
    expect(marked()).toEqual([102]);
    act(() => actions.setKnob("size", 21));
    expect(marked()).toEqual([]);
  });

  test("a version from before a knob was added still counts as showing", async () => {
    show({ seed: 102, params: { size: 20, count: 3 }, history: entries });
    await userEvent.click(tab("History (3)"));
    expect(screen.getByRole("button", { name: "Version 2, seed 102" })).toHaveAttribute("aria-current", "true");
  });

  test("shift-clicking two history entries opens a comparison, and it can be closed", async () => {
    show({ history: entries });
    await userEvent.click(tab("History (3)"));
    expect(screen.getByText("Seeds and knob settings you’ve tried. Shift-click two to compare.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Version 3, seed 101" }), { shiftKey: true });
    expect(screen.getByText("Pick another version to compare.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Version 1, seed 103" }), { shiftKey: true });
    expect(getState().compare).toEqual([entries[0], entries[2]]);
    expect(getState().current!.meta.seed).toBe(7);

    await userEvent.click(screen.getByRole("button", { name: "Close comparison" }));
    expect(getState().compare).toBeNull();
  });

  test.each([
    ["no knobs", {}],
    ["only color knobs", colorOnly],
  ])("there is no Mutations tab with %s", (_, s) => {
    show({}, s);
    expect(tab("Seeds")).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("radio", { name: "Mutations" })).not.toBeInTheDocument();
  });

  test("the strip goes back to Seeds when the last knob Mutations can change is removed", async () => {
    show();
    await userEvent.click(tab("Mutations"));
    act(() => setState({ schema: colorOnly }));
    expect(tab("Seeds")).toHaveAttribute("aria-checked", "true");
    expect(thumbs(/^Seed /)).toHaveLength(8);
  });

  test("Mutations offers eight variations and adopting one records it in history", async () => {
    show();
    await userEvent.click(tab("Mutations"));
    expect(thumbs().map((t) => t.title)).toEqual(["Mutation 1", "Mutation 2", "Mutation 3", "Mutation 4", "Mutation 5", "Mutation 6", "Mutation 7", "Mutation 8"]);
    for (const t of thumbs()) expect(t).not.toHaveAttribute("aria-pressed");
    expect(screen.getByRole("slider", { name: "Mutation strength" })).toBeInTheDocument();
    expect(screen.getByText("Random changes to your knobs.")).toBeInTheDocument();
    await userEvent.click(thumbs()[0]);
    const meta = getState().current!.meta;
    expect(meta.history).toHaveLength(1);
    expect(meta.history![0]).toMatchObject({ seed: meta.seed, params: meta.params });
    expect(thumbs()).toHaveLength(8);
  });

  test("without randomness the Seeds tab is gone and Mutations is the first tab", () => {
    show({}, schema, "function draw() { circle(50, 50, 20); }");
    expect(screen.queryByRole("radio", { name: "Seeds" })).not.toBeInTheDocument();
    expect(tab("Mutations")).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("button", { name: "Show different seeds" })).not.toBeInTheDocument();
  });

  test("without randomness, mutations keep the seed", async () => {
    show({}, schema, "function draw() { circle(50, 50, 20); }");
    for (let i = 0; i < 8; i++) await userEvent.click(thumbs()[i]);
    expect(getState().current!.meta.history!.map((h) => h.seed)).toEqual(getState().current!.meta.history!.map(() => 7));
  });

  test("without randomness or knobs the strip is only History, under a heading instead of a lone tab", () => {
    show({ history: entries.slice(0, 1) }, {}, "function draw() { circle(50, 50, 20); }");
    expect(screen.getByRole("heading", { name: "History (1)" })).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.getByText("Seeds and knob settings you’ve tried.")).toBeInTheDocument();
    expect(thumbs(/^Version /)).toHaveLength(1);
  });

  test.each([
    ["knobs", {}],
    ["knobs to mutate", colorOnly],
  ])("without randomness, %s or history there is no strip", (_, s) => {
    show({}, s, "function draw() { circle(50, 50, 20); }");
    expect(screen.queryByRole("radiogroup", { name: "Variations" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^History/ })).not.toBeInTheDocument();
  });
});
