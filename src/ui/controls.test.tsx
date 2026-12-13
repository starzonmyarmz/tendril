import { fireEvent, render, screen } from "@testing-library/react";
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
