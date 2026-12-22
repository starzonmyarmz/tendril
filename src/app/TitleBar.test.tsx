import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { backend } from "../lib/backend";
import { getState, setState } from "../state/store";
import { TitleBar } from "./TitleBar";

vi.mock("../lib/backend", () => ({
  backend: { writeSketchFiles: vi.fn(async () => {}), listSketches: vi.fn(async () => []) },
}));

function show(working = true) {
  setState({
    current: working ? { id: "sketch", path: "", files: {}, meta: { title: "Sketch", seed: 1 } } : null,
    browsing: false,
    view: "canvas",
    sidebarOpen: { canvas: true, blocks: false },
    panelOpen: { canvas: true, blocks: false },
    focusMode: false,
    dialog: null,
    dialogProps: {},
  });
  return render(<TitleBar />);
}

const title = () => screen.getByRole("textbox", { name: "Sketch title" });

beforeEach(() => {
  vi.mocked(backend.writeSketchFiles).mockClear();
});

describe("TitleBar", () => {
  test("only offers the library toggle when no sketch is open", () => {
    show(false);
    expect(screen.getByRole("button", { name: "Hide library" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Sketch title" })).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Mode" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Export" })).not.toBeInTheDocument();
  });

  test("the library toggle shows and hides the sidebar and leaves focus mode", async () => {
    show();
    act(() => setState({ focusMode: true }));
    await userEvent.click(screen.getByRole("button", { name: "Hide library" }));
    expect(getState()).toMatchObject({ sidebarOpen: { canvas: false, blocks: false }, focusMode: false });
    await userEvent.click(screen.getByRole("button", { name: "Show library" }));
    expect(getState().sidebarOpen.canvas).toBe(true);
  });

  test("the knobs toggle acts on the current view's panel", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Hide knobs" }));
    expect(getState().panelOpen).toEqual({ canvas: false, blocks: false });
    await userEvent.click(screen.getByRole("button", { name: "Show knobs" }));
    expect(getState().panelOpen.canvas).toBe(true);
  });

  test("Play and Edit switch the view and mark the current one", async () => {
    show();
    expect(screen.getByRole("button", { name: "Play" })).toHaveAttribute("aria-current", "page");
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(getState().view).toBe("blocks");
    expect(screen.getByRole("button", { name: "Edit" })).toHaveAttribute("aria-current", "page");
  });

  test("Export opens the export dialog", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(getState().dialog).toBe("export");
  });

  test("hides the sketch controls while browsing examples", () => {
    show();
    act(() => setState({ browsing: true }));
    expect(screen.queryByRole("textbox", { name: "Sketch title" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Export" })).not.toBeInTheDocument();
  });

  test("editing the title renames the sketch when it loses focus", async () => {
    show();
    await userEvent.clear(title());
    await userEvent.type(title(), "  Rosette  {Enter}");
    expect(getState().current!.meta.title).toBe("Rosette");
    expect(title()).toHaveValue("Rosette");
    expect(backend.writeSketchFiles).toHaveBeenCalledWith("sketch", { "tendril.json": expect.stringContaining("Rosette") });
  });

  test("confirming a word from an input method keeps the title being edited", async () => {
    show();
    await userEvent.type(title(), " 花");
    fireEvent.keyDown(title(), { key: "Enter", keyCode: 229 });
    expect(title()).toHaveFocus();
    expect(getState().current!.meta.title).toBe("Sketch");
  });

  test("an empty title is put back instead of saved", async () => {
    show();
    await userEvent.clear(title());
    await userEvent.tab();
    expect(title()).toHaveValue("Sketch");
    expect(getState().current!.meta.title).toBe("Sketch");
    expect(backend.writeSketchFiles).not.toHaveBeenCalled();
  });

  test("Escape throws the edit away", async () => {
    show();
    await userEvent.type(title(), " two{Escape}");
    expect(title()).toHaveValue("Sketch");
    expect(title()).not.toHaveFocus();
    expect(getState().current!.meta.title).toBe("Sketch");
  });
});
