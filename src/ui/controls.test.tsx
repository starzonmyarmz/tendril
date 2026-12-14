import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import { getState } from "../state/store";
import { Dialog, NumberField, Slider } from "./controls";

test("an interrupted slider drag commits where it got to and stops following the pointer", () => {
  const onChange = vi.fn();
  const onCommit = vi.fn();
  render(<Slider label="Size" value={10} min={0} max={100} step={1} onChange={onChange} onCommit={onCommit} />);
  const slider = screen.getByRole("slider", { name: "Size" });
  slider.getBoundingClientRect = () => ({ left: 0, width: 100 }) as DOMRect;
  fireEvent.pointerDown(slider, { clientX: 20 });
  fireEvent.pointerMove(window, { clientX: 30 });
  expect(getState().dragging).toBe(true);

  fireEvent.pointerCancel(window);
  expect(getState().dragging).toBe(false);
  expect(onCommit).toHaveBeenCalledExactlyOnceWith(30);

  onChange.mockClear();
  fireEvent.pointerMove(window, { clientX: 60 });
  expect(onChange).not.toHaveBeenCalled();
});

test("an interrupted number drag commits where it got to", () => {
  const onCommit = vi.fn();
  render(<NumberField label="Size" value={10} min={0} max={100} step={1} onChange={vi.fn()} onCommit={onCommit} />);
  fireEvent.pointerDown(screen.getByRole("button", { name: "Size: 10" }), { clientX: 0 });
  fireEvent.pointerMove(window, { clientX: 24 });
  expect(getState().dragging).toBe(true);
  fireEvent.pointerCancel(window);
  expect(getState().dragging).toBe(false);
  expect(onCommit).toHaveBeenCalledExactlyOnceWith(20);
});

test("pressing a number edits it, unless the press is interrupted", () => {
  render(<NumberField label="Size" value={10} step={1} onChange={vi.fn()} />);
  fireEvent.pointerDown(screen.getByRole("button", { name: "Size: 10" }));
  fireEvent.pointerCancel(window);
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  fireEvent.pointerDown(screen.getByRole("button", { name: "Size: 10" }));
  fireEvent.pointerUp(window);
  expect(screen.getByRole("textbox", { name: "Size" })).toHaveValue("10");
});

test("a number can be typed with only the keyboard, and gets focus back", async () => {
  const onCommit = vi.fn();
  render(<NumberField label="Size" value={10} step={1} onChange={vi.fn()} onCommit={onCommit} />);
  await userEvent.tab();
  await userEvent.keyboard("{Enter}");
  expect(screen.getByRole("textbox", { name: "Size" })).toHaveValue("10");
  await userEvent.clear(screen.getByRole("textbox", { name: "Size" }));
  await userEvent.keyboard("25{Enter}");
  expect(onCommit).toHaveBeenCalledWith(25);
  expect(screen.getByRole("button", { name: "Size: 10" })).toHaveFocus();
});

test.each(["", "  ", "abc"])("typing “%s” keeps the old number", async (typed) => {
  const onChange = vi.fn();
  const onCommit = vi.fn();
  render(<NumberField label="Seed" value={51870} min={0} step={1} onChange={onChange} onCommit={onCommit} />);
  await userEvent.tab();
  await userEvent.keyboard("{Enter}");
  fireEvent.change(screen.getByRole("textbox", { name: "Seed" }), { target: { value: typed } });
  await userEvent.keyboard("{Enter}");
  expect(screen.getByRole("button", { name: "Seed: 51870" })).toBeInTheDocument();
  expect(onChange).not.toHaveBeenCalled();
  expect(onCommit).not.toHaveBeenCalled();
});

test("Escape closes only the top dialog", () => {
  const lower = vi.fn();
  const upper = vi.fn();
  render(
    <>
      <Dialog title="Lower" onClose={lower}>
        <p>Lower</p>
      </Dialog>
      <Dialog title="Upper" onClose={upper}>
        <p>Upper</p>
      </Dialog>
    </>,
  );
  fireEvent.keyDown(window, { key: "Escape" });
  expect(upper).toHaveBeenCalledOnce();
  expect(lower).not.toHaveBeenCalled();
});
