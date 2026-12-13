import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setState, toast } from "../state/store";
import { Dialog } from "../ui/controls";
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
      toast("Saved the HTML file.");
      toast("Couldn’t save: disk full", "error");
    });
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("Saved the HTML file.");
    expect(region).toHaveTextContent("Couldn’t save: disk full");
  });

  test("shows a title or an error exactly as written", () => {
    render(<Toasts />);
    act(() => toast("Deleted “`a` study”"));
    expect(screen.getByRole("status")).toHaveTextContent("Deleted “`a` study”");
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

  test("a message with an action stays long enough to use it, and goes away once used", () => {
    const undo = vi.fn();
    render(<Toasts />);
    act(() => toast("Hidden", "info", { label: "Undo", run: undo }));
    act(() => {
      vi.advanceTimersByTime(7900);
    });
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(undo).toHaveBeenCalledOnce();
    expect(screen.queryByText("Hidden")).not.toBeInTheDocument();
  });

  test("messages move into an open dialog, and back out when it closes", () => {
    const app = (open: boolean) => (
      <>
        {open && (
          <Dialog title="Export" onClose={() => {}}>
            <p>Export</p>
          </Dialog>
        )}
        <Toasts />
      </>
    );
    const { rerender } = render(app(true));
    act(() => toast("Saved"));
    expect(screen.getByRole("dialog", { name: "Export" })).toContainElement(screen.getByText("Saved"));
    rerender(app(false));
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });
});
