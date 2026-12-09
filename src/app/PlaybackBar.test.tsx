import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { getState, registerLiveSender, setState } from "../state/store";
import { PlaybackBar } from "./PlaybackBar";

const live = vi.fn();

function show(runtime: Partial<ReturnType<typeof getState>["runtime"]> = {}, paused = false, speed = 1) {
  setState({ runtime: { ...getState().runtime, ready: true, playing: true, time: 0, loopSeconds: 0, ...runtime }, paused, speed });
  return render(<PlaybackBar />);
}

beforeEach(() => {
  live.mockClear();
  registerLiveSender(live);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 100, width: 200 } as DOMRect);
});

afterEach(() => {
  fireEvent.pointerUp(window);
  vi.restoreAllMocks();
});

describe("PlaybackBar", () => {
  test("the play button pauses a running sketch and resumes it", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Pause (Space)" }));
    expect(live).toHaveBeenCalledWith({ type: "pause" });
    expect(getState().paused).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Play (Space)" }));
    expect(live).toHaveBeenLastCalledWith({ type: "play" });
    expect(getState().paused).toBe(false);
  });

  test("offers Play when the sketch is paused or isn't running", () => {
    show({ playing: true }, true);
    expect(screen.getByRole("button", { name: "Play (Space)" })).toBeInTheDocument();
  });

  test("shows elapsed time, with the loop length when the sketch loops", () => {
    const { unmount } = show({ time: 75.5 });
    expect(screen.getByText("1:15.50")).toBeInTheDocument();
    unmount();
    show({ time: 7.5, loopSeconds: 4 });
    expect(screen.getByText("0:03.50")).toBeInTheDocument();
    expect(screen.getByText("/ 0:04.00")).toBeInTheDocument();
  });

  test("the time slider spans at least ten seconds, or the loop", () => {
    const { unmount } = show({ time: 3 });
    expect(screen.getByRole("slider", { name: "Time" })).toHaveAttribute("aria-valuemax", "10");
    expect(screen.getByRole("slider", { name: "Time" })).toHaveAttribute("aria-valuenow", "3");
    unmount();
    show({ time: 12, loopSeconds: 4 });
    expect(screen.getByRole("slider", { name: "Time" })).toHaveAttribute("aria-valuemax", "4");
  });

  test("the speed button cycles through the speeds", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Speed 1×" }));
    expect(getState().speed).toBe(2);
    expect(live).toHaveBeenLastCalledWith({ type: "setSpeed", speed: 2 });
    await userEvent.click(screen.getByRole("button", { name: "Speed 2×" }));
    expect(getState().speed).toBe(0.25);
    expect(screen.getByRole("button", { name: "Speed ¼×" })).toBeInTheDocument();
  });

  test("pressing on the time slider pauses and jumps to that point", async () => {
    show({ time: 0 });
    await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("slider", { name: "Time" }), coords: { clientX: 150 } });
    expect(live).toHaveBeenCalledWith({ type: "pause" });
    expect(live).toHaveBeenCalledWith({ type: "setTime", time: 2.5 });
    expect(getState().runtime.time).toBe(2.5);
  });

  test("scrubbing a looping sketch stays within the current loop", async () => {
    show({ time: 9, loopSeconds: 4 });
    await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("slider", { name: "Time" }), coords: { clientX: 200 } });
    expect(live).toHaveBeenCalledWith({ type: "setTime", time: 10 });
  });

  test("dragging keeps scrubbing until the pointer is released", async () => {
    show();
    await userEvent.pointer({ keys: "[MouseLeft>]", target: screen.getByRole("slider", { name: "Time" }), coords: { clientX: 100 } });
    await userEvent.pointer({ target: document.body, coords: { clientX: 300 } });
    expect(live).toHaveBeenLastCalledWith({ type: "setTime", time: 10 });
    fireEvent.pointerUp(window);
    live.mockClear();
    await userEvent.pointer({ target: document.body, coords: { clientX: 200 } });
    expect(live).not.toHaveBeenCalled();
  });

  test("the time slider can be moved with the keyboard within the current loop", async () => {
    show({ time: 6, loopSeconds: 4 });
    const slider = screen.getByRole("slider", { name: "Time" });
    expect(slider).toHaveAttribute("aria-valuetext", "0:02.00");
    slider.focus();
    const scrubbedTo = () => getState().runtime.time;

    await userEvent.keyboard("{ArrowRight}");
    expect(getState().paused).toBe(true);
    expect(scrubbedTo()).toBeCloseTo(6.1);
    await userEvent.keyboard("{Shift>}{ArrowLeft}{/Shift}");
    expect(scrubbedTo()).toBeCloseTo(5.1);
    await userEvent.keyboard("{Home}");
    expect(scrubbedTo()).toBe(4);
    await userEvent.keyboard("{ArrowLeft}");
    expect(scrubbedTo()).toBe(4);
    await userEvent.keyboard("{End}");
    expect(scrubbedTo()).toBe(8);
  });
});
