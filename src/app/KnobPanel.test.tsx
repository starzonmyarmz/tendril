import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { KnobSchema } from "../../runtime/tendril.d.ts";
import type { SketchMeta } from "../lib/sketchFormat";
import { getState, registerLiveSender, setState } from "../state/store";
import { KnobPanel } from "./KnobPanel";

vi.mock("../lib/backend", () => ({ backend: { writeSketchFiles: vi.fn(async () => {}) } }));

const live = vi.fn();

const schema: KnobSchema = {
  size: { type: "range", min: 0, max: 100, step: 1, value: 10, label: "Size" },
  wavy: { type: "bool", value: false, label: "Wavy" },
  mode: { type: "choice", options: ["dots", "lines"], value: "dots", label: "Mode" },
  colors: { type: "palette", value: ["#111111", "#222222", "#333333"], label: "Colors" },
};

const RANDOM_SKETCH = "function draw() { circle(random(0, width), 50, 20); }";

function show(meta: Partial<SketchMeta> = {}, s: KnobSchema = schema, sketchJs = RANDOM_SKETCH) {
  setState({
    current: { id: "sketch", path: "", files: { "sketch.js": sketchJs }, meta: { title: "Sketch", seed: 7, ...meta } },
    schema: s,
    runtime: { ...getState().runtime, ready: true, width: 800, height: 600 },
    dialog: null,
  });
  return render(<KnobPanel />);
}

const params = () => getState().current!.meta.params;

beforeEach(() => {
  live.mockClear();
  registerLiveSender(live);
});

describe("KnobPanel", () => {
  test("shows saved values over the schema's defaults", () => {
    show({ params: { size: 42 } });
    expect(screen.getByRole("slider", { name: "Size" })).toHaveAttribute("aria-valuenow", "42");
    expect(screen.getByRole("switch", { name: "Wavy" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("radio", { name: "dots" })).toHaveAttribute("aria-checked", "true");
  });

  test("a knob whose range moved past its saved value shows the end of the range", () => {
    show({ params: { size: 300 } }, { size: { type: "range", min: 0, max: 200, step: 1, value: 0, label: "Size", computed: true } });
    expect(screen.getByRole("slider", { name: "Size" })).toHaveAttribute("aria-valuenow", "200");
    expect(params()).toEqual({ size: 300 });
  });

  test("explains how to add knobs when the sketch has none", () => {
    show({}, {});
    expect(screen.getByText(/This sketch has no knobs yet/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset all" })).not.toBeInTheDocument();
  });

  test("arrow keys step a slider and send the value to the sketch", async () => {
    show();
    const slider = screen.getByRole("slider", { name: "Size" });
    slider.focus();
    await userEvent.keyboard("{Shift>}{ArrowRight}{/Shift}");
    expect(params()).toEqual({ size: 20 });
    expect(live).toHaveBeenCalledWith({ type: "setKnobs", values: { size: 20 } });
    await userEvent.keyboard("{End}");
    expect(params()).toEqual({ size: 100 });
  });

  test("typing a number clamps it to the knob's range", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Size: 10" }));
    const input = screen.getByRole("textbox", { name: "Size" });
    await userEvent.clear(input);
    await userEvent.type(input, "250{Enter}");
    expect(params()).toEqual({ size: 100 });
  });

  test("toggles and choices update their knob", async () => {
    show();
    await userEvent.click(screen.getByRole("switch", { name: "Wavy" }));
    await userEvent.click(screen.getByRole("radio", { name: "lines" }));
    expect(params()).toEqual({ wavy: true, mode: "lines" });
  });

  test("Reset all puts every knob back to its default", async () => {
    show({ params: { size: 42, wavy: true } });
    await userEvent.click(screen.getByRole("button", { name: "Reset all" }));
    expect(params()).toEqual({ size: 10, wavy: false, mode: "dots", colors: ["#111111", "#222222", "#333333"] });
  });

  test("a knob's menu can reset it or open the animate dialog", async () => {
    show({ params: { size: 42 } });
    await userEvent.click(screen.getByRole("button", { name: "More for Size" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Reset to default" }));
    expect(params()).toEqual({ size: 10 });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "More for Size" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Animate…" }));
    expect(getState()).toMatchObject({ dialog: "animate", dialogProps: { knob: "size" } });
  });

  test("an animated knob is marked as animated", () => {
    show({ animations: { size: { kind: "oscillate", from: 0, to: 100 } } });
    expect(screen.getByRole("img", { name: "Animated" })).toBeInTheDocument();
  });

  test.each(["More for Size", "Choose a palette"])("pressing %s again closes its menu", async (name) => {
    show();
    const button = screen.getByRole("button", { name });
    await userEvent.click(button);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await userEvent.click(button);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  test("Escape closes a knob's menu", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "More for Size" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  test("choosing a palette keeps the knob's number of colors", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Choose a palette" }));
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem");
    await userEvent.click(items[1]);
    expect(params()!.colors).toHaveLength(3);
  });

  const paletteSketch = (colors: string[]) => `const P = knobs({ colors: ${JSON.stringify(colors)} });`;
  const START = ["#111111", "#222222", "#333333"];

  test("a palette can become the one the code starts with", async () => {
    const picked = ["#333333", "#111111", "#222222"];
    show({ params: { colors: picked } }, schema, paletteSketch(START));
    await userEvent.click(screen.getByRole("button", { name: "More for Colors" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Use as default" }));
    expect(getState().current!.files["sketch.js"]).toBe(paletteSketch(picked));
  });

  test.each([
    ["the palette is already the default", START, paletteSketch(START)],
    ["the code works its colors out", ["#333333", "#111111", "#222222"], "const P = knobs({ colors: COLORS });"],
  ])("Use as default is off when %s", async (_name, colors, code) => {
    show({ params: { colors } }, schema, code);
    await userEvent.click(screen.getByRole("button", { name: "More for Colors" }));
    expect(screen.getByRole("menuitem", { name: "Use as default" })).toBeDisabled();
  });

  const sized = (size: string) => `function setup() { createCanvas(...canvasSize(${size})); }`;

  test("the canvas size menu shows the size in the code and rewrites it", async () => {
    show({}, schema, sized("500, 600"));
    const select = screen.getByRole("combobox", { name: "Canvas size" });
    expect(select).toHaveDisplayValue("Custom · 500 × 600");
    expect(screen.queryByRole("option", { name: /As the sketch sets it/ })).not.toBeInTheDocument();
    await userEvent.selectOptions(select, "Square · 1080 × 1080");
    expect(getState().current!.files["sketch.js"]).toBe(sized("1080, 1080"));
    expect(select).toHaveDisplayValue("Square · 1080 × 1080");
    expect(screen.queryByRole("option", { name: /Custom/ })).not.toBeInTheDocument();
  });

  test("a size saved apart from the code still shows, and the next one picked replaces it", async () => {
    show({ size: [1080, 1920] }, schema, sized("1080, 1080"));
    const select = screen.getByRole("combobox", { name: "Canvas size" });
    expect(select).toHaveDisplayValue("Tall 9:16 · 1080 × 1920");
    await userEvent.selectOptions(select, "Square · 1080 × 1080");
    expect(getState().current!.meta.size).toBeNull();
    expect(getState().current!.files["sketch.js"]).toBe(sized("1080, 1080"));
    expect(select).toHaveDisplayValue("Square · 1080 × 1080");
  });

  test("a size the code works out can be set to a fixed one or left to the sketch", async () => {
    show({}, schema, sized("W, H"));
    const select = screen.getByRole("combobox", { name: "Canvas size" });
    expect(screen.getByRole("option", { name: "As the sketch sets it · 800 × 600" })).toBeInTheDocument();
    await userEvent.selectOptions(select, "Square · 1080 × 1080");
    expect(getState().current!.meta.size).toEqual([1080, 1080]);
    await userEvent.selectOptions(select, "As the sketch sets it · 800 × 600");
    expect(getState().current!.meta.size).toBeNull();
  });

  test("the canvas size comes before the knobs", () => {
    show();
    const size = screen.getByRole("combobox", { name: "Canvas size" });
    const knobs = screen.getByRole("heading", { name: "Knobs" });
    expect(size.compareDocumentPosition(knobs)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  test("shows the seed and shuffle button when the sketch uses randomness", () => {
    show();
    expect(screen.getByRole("button", { name: "Seed: 7" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New seed (R)" })).toBeInTheDocument();
  });

  test("hides the seed and shuffle button when the sketch has no randomness", () => {
    show({}, schema, "function draw() { circle(50, 50, 20); }");
    expect(screen.queryByRole("button", { name: "Seed: 7" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New seed (R)" })).not.toBeInTheDocument();
  });
});
