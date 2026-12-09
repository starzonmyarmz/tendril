import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setState, toast } from "../state/store";
import { Toasts } from "./Toasts";

beforeEach(() => {
  vi.useFakeTimers();
  setState({ toasts: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Toasts", () => {
  test("announces each message in a polite live region", () => {
    render(<Toasts />);
    act(() => {
      toast("Saved preset “One”");
      toast("Couldn't save: disk full", "error");
    });
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("Saved preset “One”");
    expect(region).toHaveTextContent("Couldn't save: disk full");
  });

  test("messages go away on their own, errors lingering longer", () => {
    render(<Toasts />);
    act(() => {
      toast("All good");
      toast("Something broke", "error");
    });
    act(() => {
      vi.advanceTimersByTime(3300);
    });
    expect(screen.queryByText("All good")).not.toBeInTheDocument();
    expect(screen.getByText("Something broke")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.queryByText("Something broke")).not.toBeInTheDocument();
  });
});
