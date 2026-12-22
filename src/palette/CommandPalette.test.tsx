import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { registerCommands, type Command } from "../app/commands";
import { backend, type SketchSummary } from "../lib/backend";
import { serializeMeta } from "../lib/sketchFormat";
import { getState, setState } from "../state/store";
import { CommandPalette } from "./CommandPalette";

vi.mock("../lib/backend", () => ({
  backend: { readSketch: vi.fn(), writeSketchFiles: vi.fn(async () => {}) },
}));
vi.mock("../app/BrowseView", () => ({
  loadExamples: async () => [
    { slug: "spiral", title: "Spiral Galaxy", description: "Arms of dots", techniques: ["noise"] },
    { slug: "grid", title: "Tidy Grid" },
  ],
}));

const run = { newSketch: vi.fn(), export: vi.fn(), play: vi.fn() };

const commands: Command[] = [
  { id: "new", title: "New sketch", group: "Sketch", keywords: "create blank", run: run.newSketch },
  { id: "export", title: "Export image", group: "Export", shortcut: "⌘E", run: run.export },
  { id: "play", title: "Play or pause", group: "Playback", keywords: "toggle", run: run.play },
];

const summary = (id: string, title: string): SketchSummary => ({ id, path: `/library/${id}`, meta: { title }, modified: 0 });

let unregister: () => void;
const onClose = vi.fn();

async function open() {
  render(<CommandPalette onClose={onClose} />);
  await screen.findByRole("option", { name: "Spiral Galaxy" });
}

const search = () => screen.getByRole("combobox", { name: "Search actions, sketches and examples" });
const titles = () => screen.getAllByRole("option").map((o) => o.textContent!.replace("⌘E", ""));
const selected = () => screen.getByRole("option", { selected: true }).textContent;

beforeEach(() => {
  Object.values(run).forEach((f) => f.mockReset());
  onClose.mockClear();
  vi.mocked(backend.readSketch).mockReset();
  unregister = registerCommands("test", () => commands);
  setState({
    library: [summary("a", "Alpha"), summary("current", "Current One")],
    current: { id: "current", path: "", files: {}, meta: { title: "Current One", seed: 1 } },
  });
});

afterEach(() => unregister());

describe("CommandPalette", () => {
  test("is a dialog with the search focused, listing actions, sketches and examples by group", async () => {
    await open();
    expect(screen.getByRole("dialog", { name: "Search actions" })).toBeInTheDocument();
    expect(search()).toHaveFocus();
    expect(screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual(["Sketch", "Playback", "Export", "Your sketches", "Gallery"]);
    expect(within(screen.getByRole("group", { name: "Export" })).getByRole("option")).toHaveTextContent("Export image⌘E");
  });

  test("shows a modifier shortcut as separate keys", async () => {
    await open();
    const option = within(screen.getByRole("option", { name: /Export image/ }));
    expect(option.getByText("⌘")).toBeInTheDocument();
    expect(option.getByText("E")).toBeInTheDocument();
  });

  test("lists other sketches but not the one that's already open", async () => {
    await open();
    const group = within(screen.getByRole("group", { name: "Your sketches" }));
    expect(group.getAllByRole("option").map((o) => o.textContent)).toEqual(["Alpha"]);
  });

  test("typing filters by title, keywords and group", async () => {
    await open();
    await userEvent.type(search(), "blank");
    expect(titles()).toEqual(["New sketch"]);
    await userEvent.clear(search());
    await userEvent.type(search(), "playback");
    expect(titles()).toEqual(["Play or pause"]);
    await userEvent.clear(search());
    await userEvent.type(search(), "noise");
    expect(titles()).toEqual(["Spiral Galaxy"]);
  });

  test("every word has to match, and a close-enough fuzzy title still does", async () => {
    await open();
    await userEvent.type(search(), "new export");
    expect(screen.getByText("Nothing matches “new export”.")).toBeInTheDocument();
    await userEvent.clear(search());
    await userEvent.type(search(), "xprt");
    expect(titles()).toEqual(["Export image"]);
  });

  test("better matches come first", async () => {
    await open();
    await userEvent.type(search(), "ex");
    expect(titles()[0]).toBe("Export image");
  });

  test("shows a message when nothing matches", async () => {
    await open();
    await userEvent.type(search(), "zzzz");
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
    expect(screen.getByText("Nothing matches “zzzz”.")).toBeInTheDocument();
  });

  test("arrow keys move the selection and wrap around", async () => {
    await open();
    expect(selected()).toBe("New sketch");
    await userEvent.keyboard("{ArrowDown}");
    expect(selected()).toBe("Play or pause");
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(selected()).toBe("Tidy Grid");
    await userEvent.keyboard("{ArrowDown}");
    expect(selected()).toBe("New sketch");
    expect(search()).toHaveAttribute("aria-activedescendant", "cmdk-new");
  });

  test("the selection goes back to the first result when the query changes", async () => {
    await open();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    await userEvent.type(search(), "s");
    expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true");
  });

  test("Enter runs the selected command and closes", async () => {
    await open();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(run.export).toHaveBeenCalledOnce();
    expect(run.newSketch).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  test.each([
    ["Chromium", { isComposing: true, keyCode: 229 }],
    ["WebKit", { isComposing: false, keyCode: 229 }],
  ])("the Enter that confirms a word from an input method doesn't run a command, as %s sends it", async (_, sent) => {
    await open();
    fireEvent.keyDown(search(), { key: "Enter", ...sent });
    expect(run.newSketch).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  test("clicking a command runs it and closes", async () => {
    await open();
    await userEvent.click(screen.getByRole("option", { name: "New sketch" }));
    expect(run.newSketch).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("Enter with no results does nothing", async () => {
    await open();
    await userEvent.type(search(), "zzzz{Enter}");
    expect(onClose).not.toHaveBeenCalled();
  });

  test("picking a sketch opens it", async () => {
    vi.mocked(backend.readSketch).mockResolvedValue({
      id: "a",
      path: "/library/a",
      files: { "sketch.js": "", "tendril.json": serializeMeta({ title: "Alpha", seed: 2 }) },
    });
    await open();
    await userEvent.click(screen.getByRole("option", { name: "Alpha" }));
    expect(backend.readSketch).toHaveBeenCalledWith("a");
    await vi.waitFor(() => expect(getState().current?.id).toBe("a"));
  });

  test("a command that fails doesn't break the palette", async () => {
    run.newSketch.mockRejectedValue(new Error("nope"));
    await open();
    await userEvent.click(screen.getByRole("option", { name: "New sketch" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("Escape and pressing outside close without running anything", async () => {
    await open();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(screen.getByRole("dialog", { name: "Search actions" }), { clientX: 10, clientY: 10 });
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(run.newSketch).not.toHaveBeenCalled();
  });

  test("pressing inside the palette doesn't close it", async () => {
    await open();
    fireEvent.pointerDown(screen.getByRole("listbox", { name: "Results" }));
    expect(onClose).not.toHaveBeenCalled();
  });

  test("commands registered while it's open show up, and unregistered ones go", async () => {
    await open();
    let off!: () => void;
    act(() => {
      off = registerCommands("late", () => [{ id: "late", title: "Brand new thing", group: "View", run: vi.fn() }]);
    });
    expect(titles()).toContain("Brand new thing");
    act(() => off());
    expect(titles()).not.toContain("Brand new thing");
  });
});
