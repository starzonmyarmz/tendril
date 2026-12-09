import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ParamSchema } from "../../runtime/tendril.d.ts";
import type { SketchMeta } from "../lib/sketchFormat";
import { getState, registerLiveSender, setState } from "../state/store";
import { ParamPanel } from "./ParamPanel";

vi.mock("../lib/backend", () => ({ backend: { writeSketchFiles: vi.fn(async () => {}) } }));

const live = vi.fn();

const schema: ParamSchema = {
  size: { type: "range", min: 0, max: 100, step: 1, value: 10, label: "Size" },
  wavy: { type: "bool", value: false, label: "Wavy" },
  mode: { type: "choice", options: ["dots", "lines"], value: "dots", label: "Mode" },
  colors: { type: "palette", value: ["#111111", "#222222", "#333333"], label: "Colors" },
};

function show(meta: Partial<SketchMeta> = {}, s: ParamSchema = schema) {
  setState({
    current: { id: "sketch", path: "", files: {}, meta: { title: "Sketch", seed: 7, ...meta } },
    schema: s,
    runtime: { ...getState().runtime, ready: true, width: 800, height: 600 },
    dialog: null,
  });
  return render(<ParamPanel />);
}

const params = () => getState().current!.meta.params;

beforeEach(() => {
  live.mockClear();
  registerLiveSender(live);
});

describe("ParamPanel", () => {
  test("shows saved values over the schema's defaults", () => {
    show({ params: { size: 42 } });
    expect(screen.getByRole("slider", { name: "Size" })).toHaveAttribute("aria-valuenow", "42");
    expect(screen.getByRole("switch", { name: "Wavy" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("radio", { name: "dots" })).toHaveAttribute("aria-checked", "true");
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
    expect(live).toHaveBeenCalledWith({ type: "setParams", values: { size: 20 } });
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
    expect(getState()).toMatchObject({ dialog: "animate", dialogProps: { param: "size" } });
  });

  test("an animated knob is marked as animated", () => {
    show({ animations: { size: { kind: "oscillate", from: 0, to: 100 } } });
    expect(screen.getByRole("img", { name: "Animated" })).toBeInTheDocument();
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

  test("presets can be saved and applied from the presets menu", async () => {
    show({ params: { size: 42 } });
    await userEvent.click(screen.getByRole("button", { name: "Presets" }));
    await userEvent.click(screen.getByRole("menuitem", { name: /Save current as preset/ }));
    expect(screen.getByRole("button", { name: "Presets · 1" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("slider", { name: "Size" }));
    await userEvent.keyboard("{Home}");
    await userEvent.click(screen.getByRole("button", { name: "Presets · 1" }));
    await userEvent.click(screen.getByRole("menuitem", { name: /Preset 1/ }));
    expect(params()).toMatchObject({ size: 42 });
  });

  test("the canvas size menu sets a fixed size or goes back to the sketch's own", async () => {
    show();
    const select = screen.getByRole("combobox", { name: "Canvas size" });
    expect(screen.getByRole("option", { name: "As the sketch sets it · 800 × 600" })).toBeInTheDocument();
    await userEvent.selectOptions(select, "Square · 1080 × 1080");
    expect(getState().current!.meta.size).toEqual([1080, 1080]);
    await userEvent.selectOptions(select, "As the sketch sets it · 800 × 600");
    expect(getState().current!.meta.size).toBeNull();
  });
});
