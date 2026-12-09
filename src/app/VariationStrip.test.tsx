import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ParamSchema } from "../../runtime/tendril.d.ts";
import type { HistoryEntry, SketchMeta } from "../lib/sketchFormat";
import { getState, registerLiveSender, setState } from "../state/store";
import { VariationStrip } from "./VariationStrip";

vi.mock("../lib/backend", () => ({ backend: { writeSketchFiles: vi.fn(async () => {}) } }));
vi.mock("../sketch/useThumbnail", () => ({ useThumbnail: () => null }));

const live = vi.fn();

const schema: ParamSchema = {
  size: { type: "range", min: 0, max: 100, step: 1, value: 10, label: "Size" },
};

const entries: HistoryEntry[] = [
  { seed: 101, params: { size: 10 }, at: 3 },
  { seed: 102, params: { size: 20 }, at: 2 },
  { seed: 103, params: { size: 30 }, at: 1 },
];

function show(meta: Partial<SketchMeta> = {}, s: ParamSchema = schema) {
  setState({
    current: { id: "sketch", path: "", files: {}, meta: { title: "Sketch", seed: 7, params: { size: 10 }, ...meta } },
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
    expect(screen.getByText("Every seed you try and every preset you load is kept here.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Seed|Mutation|Version) / })).not.toBeInTheDocument();
  });

  test("History counts its entries and clicking one restores it", async () => {
    show({ history: entries });
    await userEvent.click(tab("History · 3"));
    expect(thumbs().map(seedOf)).toEqual([101, 102, 103]);
    await userEvent.click(screen.getByRole("button", { name: "Version 2, seed 102" }));
    expect(getState().current!.meta).toMatchObject({ seed: 102, params: { size: 20 } });
    expect(live).toHaveBeenCalledWith({ type: "setParams", values: { size: 20 } });
  });

  test("shift-clicking two history entries opens a comparison, and it can be closed", async () => {
    show({ history: entries });
    await userEvent.click(tab("History · 3"));
    expect(screen.getByText("Shift-click two versions to compare")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Version 3, seed 101" }), { shiftKey: true });
    expect(screen.getByText("Pick another version to compare")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Version 1, seed 103" }), { shiftKey: true });
    expect(getState().compare).toEqual([entries[0], entries[2]]);
    expect(getState().current!.meta.seed).toBe(7);

    await userEvent.click(screen.getByRole("button", { name: "Close comparison" }));
    expect(getState().compare).toBeNull();
  });

  test("Mutations explains itself when the sketch has no knobs", async () => {
    show({}, {});
    await userEvent.click(tab("Mutations"));
    expect(screen.getByText(/Mutations nudge a sketch’s parameters/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^(Seed|Mutation|Version) / })).not.toBeInTheDocument();
  });

  test("Mutations offers eight variations and adopting one records it in history", async () => {
    show();
    await userEvent.click(tab("Mutations"));
    expect(thumbs().map((t) => t.title)).toEqual(["Mutation 1", "Mutation 2", "Mutation 3", "Mutation 4", "Mutation 5", "Mutation 6", "Mutation 7", "Mutation 8"]);
    for (const t of thumbs()) expect(t).not.toHaveAttribute("aria-pressed");
    expect(screen.getByRole("slider", { name: "Mutation strength" })).toBeInTheDocument();
    await userEvent.click(thumbs()[0]);
    const meta = getState().current!.meta;
    expect(meta.history).toHaveLength(1);
    expect(meta.history![0]).toMatchObject({ seed: meta.seed, params: meta.params });
    expect(thumbs()).toHaveLength(8);
  });
});
