import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useOnScreen } from "./useOnScreen";

let report: (isIntersecting: boolean) => void;
const disconnect = vi.fn();

beforeEach(() => {
  disconnect.mockClear();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        report = (isIntersecting) => act(() => callback([{ isIntersecting }]));
      }
      observe() {}
      disconnect = disconnect;
    },
  );
});

afterEach(() => void vi.unstubAllGlobals());

function Probe() {
  const [ref, onScreen] = useOnScreen<HTMLParagraphElement>();
  return <p ref={ref}>{onScreen ? "on screen" : "off screen"}</p>;
}

test("says whether an element is on screen, until it's gone", () => {
  const { unmount } = render(<Probe />);
  expect(screen.getByText("off screen")).toBeInTheDocument();
  report(true);
  expect(screen.getByText("on screen")).toBeInTheDocument();
  report(false);
  expect(screen.getByText("off screen")).toBeInTheDocument();
  unmount();
  expect(disconnect).toHaveBeenCalledOnce();
});
