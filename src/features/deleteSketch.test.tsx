import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { allCommands } from "../app/commands";
import { dialogs } from "../app/registry";
import { backend } from "../lib/backend";
import { getState, setState } from "../state/store";
import "./deleteSketch";

vi.mock("../lib/backend", () => ({
  backend: { deleteSketch: vi.fn(), listSketches: vi.fn(), readSketch: vi.fn(), writeSketchFiles: vi.fn(async () => {}) },
}));

const mocked = vi.mocked(backend);
const onClose = vi.fn();

function open() {
  const DeleteDialog = dialogs["delete-sketch"];
  return render(<DeleteDialog onClose={onClose} props={{ id: "sketch", title: "Rosette" }} />);
}

beforeEach(() => {
  onClose.mockClear();
  mocked.deleteSketch.mockReset().mockResolvedValue(undefined);
  mocked.listSketches.mockReset().mockResolvedValue([]);
  setState({ toasts: [], current: { id: "sketch", path: "", files: {}, meta: { title: "Rosette", seed: 1 } }, dialog: null, dialogProps: {} });
});

describe("delete sketch dialog", () => {
  test("names the sketch, says where it goes, and Return doesn't delete it", async () => {
    open();
    expect(screen.getByRole("dialog", { name: "Delete sketch" })).toBeInTheDocument();
    expect(screen.getByText("“Rosette” and its folder will move to the Trash.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(mocked.deleteSketch).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("Move to Trash removes the sketch, confirms with a toast and closes", async () => {
    open();
    await userEvent.click(screen.getByRole("button", { name: "Move to Trash" }));
    expect(mocked.deleteSketch).toHaveBeenCalledWith("sketch");
    expect(getState().current).toBeNull();
    expect(getState().toasts.map((t) => t.message)).toEqual(["Moved “Rosette” to the Trash"]);
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("a failed delete reports the error and leaves the dialog open to try again", async () => {
    mocked.deleteSketch.mockRejectedValueOnce(new Error("permission denied"));
    open();
    await userEvent.click(screen.getByRole("button", { name: "Move to Trash" }));
    expect(getState().toasts).toEqual([expect.objectContaining({ message: "Couldn’t delete: permission denied", tone: "error" })]);
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Move to Trash" })).toBeEnabled();
    expect(getState().current).not.toBeNull();
  });

  test("Cancel closes without deleting", async () => {
    open();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(mocked.deleteSketch).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("Delete sketch… command", () => {
  test("opens the dialog for the current sketch", async () => {
    const cmd = allCommands().find((c) => c.id === "delete-sketch")!;
    expect(cmd).toMatchObject({ title: "Delete sketch…", group: "Sketch" });
    await cmd.run();
    expect(getState()).toMatchObject({ dialog: "delete-sketch", dialogProps: { id: "sketch", title: "Rosette" } });
  });

  test("isn't offered when no sketch is open", () => {
    setState({ current: null });
    expect(allCommands().find((c) => c.id === "delete-sketch")).toBeUndefined();
  });
});
