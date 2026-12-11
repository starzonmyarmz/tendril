import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { KnobAnimation, KnobSchema } from "../../runtime/tendril.d.ts";
import { dialogs } from "../app/registry";
import type { SketchMeta } from "../lib/sketchFormat";
import { getState, registerLiveSender, setState } from "../state/store";
import { formatNumber } from "../ui/controls";
import { valueAt } from "./animate";

vi.mock("../lib/backend", () => ({ backend: { writeSketchFiles: vi.fn(async () => {}) } }));

const live = vi.fn();
const onClose = vi.fn();

const schema: KnobSchema = {
  size: { type: "range", min: 0, max: 100, step: 1, value: 50, label: "Size" },
  count: { type: "int", min: 0, max: 10, step: 1, value: 5, label: "Count" },
  flag: { type: "int", min: 0, max: 1, step: 1, value: 0, label: "Flag" },
  wavy: { type: "bool", value: false, label: "Wavy" },
};

function show(knob: string, meta: Partial<SketchMeta> = {}, runtime: { loopSeconds?: number } = {}) {
  setState({
    current: { id: "sketch", path: "", files: {}, meta: { title: "Sketch", seed: 7, ...meta } },
    schema,
    runtime: { ...getState().runtime, ready: true, loopSeconds: 0, ...runtime },
    dialog: null,
  });
  const Animate = dialogs.animate;
  return render(<Animate onClose={onClose} props={{ knob }} />);
}

const animation = (key = "size") => getState().current!.meta.animations?.[key];

async function setNumber(label: string, current: string, text: string) {
  await userEvent.click(screen.getByRole("button", { name: `${label}: ${current}` }));
  const input = screen.getByRole("textbox", { name: label });
  await userEvent.clear(input);
  await userEvent.type(input, `${text}{Enter}`);
}

const keyed: KnobAnimation = {
  kind: "keyframes",
  keys: [
    { t: 0, value: 25 },
    { t: 0.5, value: 75 },
  ],
  period: 4,
  easing: "inOut",
  loop: true,
};

beforeEach(() => {
  setState({ paused: false });
  live.mockClear();
  onClose.mockClear();
  registerLiveSender(live);
});

describe("valueAt", () => {
  test("an oscillation starts at its low end, peaks halfway and returns", () => {
    const anim: KnobAnimation = { kind: "oscillate", from: 10, to: 30 };
    expect(valueAt(anim, 0)).toBeCloseTo(10);
    expect(valueAt(anim, 0.5)).toBeCloseTo(30);
    expect(valueAt(anim, 1)).toBeCloseTo(10);
  });

  test("an ease goes there and back unless pingpong is off", () => {
    expect(valueAt({ kind: "ease", from: 0, to: 10, easing: "linear" }, 0.25)).toBeCloseTo(5);
    expect(valueAt({ kind: "ease", from: 0, to: 10, easing: "linear" }, 0.5)).toBeCloseTo(10);
    expect(valueAt({ kind: "ease", from: 0, to: 10, easing: "linear" }, 0.75)).toBeCloseTo(5);
    expect(valueAt({ kind: "ease", from: 0, to: 10, easing: "linear", pingpong: false }, 0.75)).toBeCloseTo(7.5);
  });

  test("keyframes hold before the first key, blend between keys and wrap back round", () => {
    const anim: KnobAnimation = {
      kind: "keyframes",
      keys: [
        { t: 0.5, value: 40 },
        { t: 0.25, value: 0 },
      ],
      easing: "linear",
    };
    expect(valueAt(anim, 0.1)).toBe(0);
    expect(valueAt(anim, 0.375)).toBeCloseTo(20);
    expect(valueAt(anim, 0.875)).toBeCloseTo(20);
    expect(valueAt({ ...anim, loop: false }, 0.9)).toBe(40);
  });
});

describe("AnimateDialog", () => {
  test("only number knobs can be animated", () => {
    show("wavy");
    expect(screen.getByText("Only number knobs can be animated.")).toBeInTheDocument();
    expect(animation("wavy")).toBeUndefined();
  });

  test("starts an oscillation around the knob's current value and tells the sketch", () => {
    show("size", { params: { size: 50 } });
    expect(screen.getByRole("dialog", { name: "Animate Size" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Oscillate" })).toHaveAttribute("aria-checked", "true");
    expect(animation()).toEqual({ kind: "oscillate", from: 25, to: 75, period: 4 });
    expect(live).toHaveBeenCalledWith({ type: "setAnimations", animations: { size: animation() } });
  });

  test("the first period is one loop of the sketch when it has one", () => {
    show("size", {}, { loopSeconds: 6 });
    expect(animation()).toMatchObject({ period: 6 });
  });

  test("the swing stays inside the knob's range", () => {
    show("size", { params: { size: 95 } });
    expect(animation()).toMatchObject({ from: 70, to: 100 });
  });

  test("starting an animation resumes a paused sketch", () => {
    setState({ paused: true });
    show("size");
    expect(live).toHaveBeenCalledWith({ type: "play" });
    expect(getState().paused).toBe(false);
  });

  test("an animation the sketch already has is edited, not replaced", () => {
    show("size", { animations: { size: { kind: "ease", from: 10, to: 90, period: 9, easing: "sine" } } });
    expect(screen.getByRole("radio", { name: "Ease back and forth" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("combobox", { name: "Easing" })).toHaveValue("sine");
    expect(animation()).toEqual({ kind: "ease", from: 10, to: 90, period: 9, easing: "sine" });
  });

  test("editing From, To and the period saves them, clamped to the knob's range", async () => {
    show("size", { params: { size: 50 } });
    await setNumber("From", "25", "10");
    await setNumber("To", "75", "250");
    await setNumber("Period in seconds", "4.0", "0.1");
    expect(animation()).toEqual({ kind: "oscillate", from: 10, to: 100, period: 0.2 });
  });

  test("a whole-number knob with a narrow range still starts with some movement", () => {
    show("flag");
    expect(animation("flag")).toMatchObject({ from: 0, to: 1 });
  });

  test("whole-number knobs only animate between whole numbers", async () => {
    show("count", { params: { count: 5 } });
    expect(animation("count")).toMatchObject({ from: 3, to: 8 });
    await userEvent.click(screen.getByRole("button", { name: /^From:/ }));
    const input = screen.getByRole("textbox", { name: "From" });
    await userEvent.clear(input);
    await userEvent.type(input, "2.6{Enter}");
    expect(animation("count")).toMatchObject({ from: 3 });
  });

  test("offers to match the sketch's loop length until the period does", async () => {
    show("size", { animations: { size: { kind: "oscillate", from: 20, to: 80, period: 2 } } }, { loopSeconds: 8 });
    await userEvent.click(screen.getByRole("button", { name: "Match the loop (8s)" }));
    expect(animation()).toMatchObject({ period: 8 });
    expect(screen.queryByRole("button", { name: /Match the loop/ })).not.toBeInTheDocument();
  });

  test("offers a loop length with decimals on a whole-number knob", async () => {
    show("count", {}, { loopSeconds: 2.25 });
    await setNumber("Period in seconds", formatNumber(2.25, 0.1), "4");
    await userEvent.click(screen.getByRole("button", { name: "Match the loop (2.25s)" }));
    expect(animation("count")).toMatchObject({ period: 2.25 });
  });

  test("switching to ease keeps the range and offers an easing curve and coming back", async () => {
    show("size", { params: { size: 50 } });
    await userEvent.click(screen.getByRole("radio", { name: "Ease back and forth" }));
    expect(animation()).toEqual({ kind: "ease", from: 25, to: 75, period: 4, easing: "inOut", pingpong: true });

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Easing" }), "Smooth");
    await userEvent.click(screen.getByRole("checkbox", { name: "Come back each time" }));
    expect(animation()).toMatchObject({ kind: "ease", easing: "inOutCubic", pingpong: false });
  });

  test("switching to keyframes starts with a key at each end of the swing", async () => {
    show("size", { params: { size: 50 } });
    await userEvent.click(screen.getByRole("radio", { name: "Keyframes" }));
    expect(animation()).toEqual({
      kind: "keyframes",
      keys: [
        { t: 0, value: 25 },
        { t: 0.5, value: 75 },
      ],
      period: 4,
      easing: "inOut",
      loop: true,
    });
    expect(screen.queryByRole("button", { name: /^From:/ })).not.toBeInTheDocument();
    expect(screen.getByText("Key 1")).toBeInTheDocument();
  });

  test("the selected key's position, value and easing can be edited", async () => {
    show("size", { animations: { size: keyed } });
    expect(screen.getByText("Key 1")).toBeInTheDocument();
    await setNumber("Position in percent", "0.0", "20");
    await setNumber("Value", "25", "40");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Easing" }), "Sine");
    const anim = animation();
    expect(anim).toMatchObject({ kind: "keyframes" });
    expect((anim as Extract<KnobAnimation, { kind: "keyframes" }>).keys[0]).toEqual({ t: 0.2, value: 40, easing: "sine" });
  });

  test("a key can be deleted while others remain", async () => {
    show("size", { animations: { size: keyed } });
    await userEvent.click(screen.getByRole("button", { name: "Delete this key" }));
    const keys = (animation() as Extract<KnobAnimation, { kind: "keyframes" }>).keys;
    expect(keys).toEqual([{ t: 0.5, value: 75 }]);
    expect(screen.getByText("Select a key to edit it, or click the timeline to add one.")).toBeInTheDocument();
  });

  test("keys can be chosen, added and deleted from the keyboard", async () => {
    show("size", { animations: { size: keyed } });
    const second = screen.getByRole("button", { name: "Key 2: 75 at 50%" });
    expect(screen.getByRole("button", { name: "Key 1: 25 at 0%" })).toHaveAttribute("aria-pressed", "true");

    act(() => second.focus());
    expect(second).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Key 2")).toBeInTheDocument();

    await userEvent.keyboard("{Delete}");
    expect((animation() as Extract<KnobAnimation, { kind: "keyframes" }>).keys).toEqual([{ t: 0, value: 25 }]);

    await userEvent.click(screen.getByRole("button", { name: "Add a key" }));
    expect((animation() as Extract<KnobAnimation, { kind: "keyframes" }>).keys).toEqual([
      { t: 0, value: 25 },
      { t: 0.5, value: 25 },
    ]);
    expect(screen.getByRole("button", { name: "Key 2: 25 at 50%" })).toHaveAttribute("aria-pressed", "true");
  });

  test("a key pressed with the pointer can then be deleted with Delete", async () => {
    show("size", { animations: { size: keyed } });
    const second = screen.getByRole("button", { name: "Key 2: 75 at 50%" });
    fireEvent.pointerDown(second);
    fireEvent.pointerUp(window);
    expect(second).toHaveFocus();
    await userEvent.keyboard("{Delete}");
    expect((animation() as Extract<KnobAnimation, { kind: "keyframes" }>).keys).toEqual([{ t: 0, value: 25 }]);
  });

  test("a new key goes in the widest gap, including the one before the first key", async () => {
    show("size", { animations: { size: { ...keyed, keys: [{ t: 0.9, value: 25 }] } } });
    await userEvent.click(screen.getByRole("button", { name: "Add a key" }));
    expect((animation() as Extract<KnobAnimation, { kind: "keyframes" }>).keys[1].t).toBeCloseTo(0.45);
  });

  test("switching back from keyframes uses the lowest and highest key values", async () => {
    show("size", {
      animations: {
        size: {
          kind: "keyframes",
          keys: [
            { t: 0, value: 30 },
            { t: 0.5, value: 90 },
          ],
          period: 4,
        },
      },
    });
    await userEvent.click(screen.getByRole("radio", { name: "Oscillate" }));
    expect(animation()).toEqual({ kind: "oscillate", from: 30, to: 90, period: 4 });
  });

  test("Done keeps the animation and closes", async () => {
    show("size");
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(animation()).toBeDefined();
    expect(onClose).toHaveBeenCalled();
  });

  test("Cancel removes an animation that was just started", async () => {
    show("size");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(animation()).toBeUndefined();
    expect(live).toHaveBeenLastCalledWith({ type: "setAnimations", animations: {} });
    expect(onClose).toHaveBeenCalled();
  });

  test("Cancel puts back the animation the sketch had before the edits", async () => {
    const before: KnobAnimation = { kind: "oscillate", from: 20, to: 80, period: 5 };
    show("size", { animations: { size: before } });
    await setNumber("From", "20", "0");
    expect(animation()).toMatchObject({ from: 0 });
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(animation()).toEqual(before);
  });

  test("Stop animating removes the animation, but only when there was one", async () => {
    show("size", { animations: { size: { kind: "oscillate", from: 20, to: 80, period: 5 }, count: { kind: "oscillate", from: 1, to: 2, period: 3 } } });
    await userEvent.click(screen.getByRole("button", { name: "Stop animating" }));
    expect(getState().current!.meta.animations).toEqual({ count: { kind: "oscillate", from: 1, to: 2, period: 3 } });
    expect(onClose).toHaveBeenCalled();
  });

  test("a new animation has no Stop animating button", () => {
    show("size");
    expect(screen.queryByRole("button", { name: "Stop animating" })).not.toBeInTheDocument();
  });
});
