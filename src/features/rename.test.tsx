import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { dialogs } from "../app/registry";
import { backend } from "../lib/backend";
import { getState, setState } from "../state/store";
import "./rename";

vi.mock("../lib/backend", () => ({
  backend: { writeSketchFiles: vi.fn(async () => {}), listSketches: vi.fn(async () => []) },
}));

const onClose = vi.fn();

function open() {
  setState({ current: { id: "sketch", path: "", files: {}, meta: { title: "Sketch", seed: 1 } } });
  const RenameDialog = dialogs.rename;
  return render(<RenameDialog onClose={onClose} props={{}} />);
}

const input = () => screen.getByRole("textbox", { name: "Title" });

beforeEach(() => {
  onClose.mockClear();
  vi.mocked(backend.writeSketchFiles).mockClear();
});

describe("rename dialog", () => {
  test("starts with the current title ready to edit", () => {
    open();
    expect(screen.getByRole("dialog", { name: "Rename sketch" })).toBeInTheDocument();
    expect(input()).toHaveValue("Sketch");
    expect(input()).toHaveFocus();
  });

  test("Rename saves the trimmed title and closes", async () => {
    open();
    await userEvent.clear(input());
    await userEvent.type(input(), "  Rosette  ");
    await userEvent.click(screen.getByRole("button", { name: "Rename" }));
    expect(getState().current!.meta.title).toBe("Rosette");
    expect(backend.writeSketchFiles).toHaveBeenCalledWith("sketch", { "tendril.json": expect.stringContaining("Rosette") });
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("Enter submits", async () => {
    open();
    await userEvent.type(input(), " Two{Enter}");
    expect(getState().current!.meta.title).toBe("Sketch Two");
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("a blank title closes without renaming", async () => {
    open();
    await userEvent.clear(input());
    await userEvent.type(input(), "   {Enter}");
    expect(getState().current!.meta.title).toBe("Sketch");
    expect(backend.writeSketchFiles).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("Cancel and Escape close without renaming", async () => {
    open();
    await userEvent.type(input(), " changed");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(getState().current!.meta.title).toBe("Sketch");
  });
});
