import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { revealSketchFolder } from "../export";
import { revealLabel } from "../export/exporters";
import { backend, type SketchSummary } from "../lib/backend";
import { serializeMeta } from "../lib/sketchFormat";
import { actions, getState, setState } from "../state/store";
import { Sidebar } from "./Sidebar";

const env = vi.hoisted(() => ({ tauri: true }));

vi.mock("../export", () => ({ revealSketchFolder: vi.fn() }));
vi.mock("../lib/backend", () => ({
  get inTauri() {
    return env.tauri;
  },
  backend: { readSketch: vi.fn(), readSketchThumb: vi.fn(async () => null), writeSketchFiles: vi.fn(async () => {}) },
}));

const summary = (id: string, title?: string): SketchSummary => ({
  id,
  path: `/library/${id}`,
  meta: title ? { title } : {},
  modified: 0,
});

function show(library: SketchSummary[], currentId?: string, browsing = false) {
  setState({
    library,
    thumbs: new Map(),
    current: currentId ? { id: currentId, path: "", files: {}, meta: { title: currentId, seed: 1 } } : null,
    browsing,
    dialog: null,
    dialogProps: {},
  });
  return render(<Sidebar />);
}

beforeEach(() => {
  env.tauri = true;
  vi.mocked(backend.readSketch).mockReset();
  vi.mocked(backend.readSketchThumb).mockClear();
});

describe("Sidebar", () => {
  test("lists sketches by title, falling back to the id", () => {
    show([summary("a", "Alpha"), summary("b")]);
    expect(screen.getByRole("button", { name: "Alpha" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "b" })).toBeInTheDocument();
    expect(screen.queryByText(/show up here/)).not.toBeInTheDocument();
  });

  test("says where sketches will appear when the library is empty", () => {
    show([]);
    expect(screen.getByText("Sketches you make or copy from an example show up here.")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeEmptyDOMElement();
  });

  test("clicking a sketch opens it", async () => {
    vi.mocked(backend.readSketch).mockResolvedValue({
      id: "a",
      path: "/library/a",
      files: { "sketch.js": "", "tendril.json": serializeMeta({ title: "Alpha", seed: 3 }) },
    });
    show([summary("a", "Alpha"), summary("b", "Beta")], "b");
    await userEvent.click(screen.getByRole("button", { name: "Alpha" }));
    expect(backend.readSketch).toHaveBeenCalledWith("a");
    await vi.waitFor(() => expect(getState().current?.id).toBe("a"));
  });

  describe("a sketch's menu", () => {
    const items = () => screen.getAllByRole("menuitem").map((i) => i.textContent);
    const openMenu = async (item?: string) => {
      show([summary("a", "Alpha"), summary("b", "Beta")], "a");
      await userEvent.click(screen.getByRole("button", { name: "More for Beta" }));
      if (item) await userEvent.click(screen.getByRole("menuitem", { name: item }));
    };

    test("opens from its button, which also closes it", async () => {
      await openMenu();
      expect(screen.getByRole("menu", { name: "Beta" })).toBeInTheDocument();
      expect(items()).toEqual(["Rename…", "Duplicate", revealLabel(), "Delete…"]);
      await userEvent.click(screen.getByRole("button", { name: "More for Beta" }));
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    });

    test("opens with a right-click, and moves to another sketch with the next", () => {
      show([summary("a", "Alpha"), summary("b", "Beta")]);
      fireEvent.contextMenu(screen.getByRole("button", { name: "Beta" }));
      expect(screen.getByRole("menu", { name: "Beta" })).toBeInTheDocument();
      fireEvent.contextMenu(screen.getByRole("button", { name: "Alpha" }));
      expect(screen.getByRole("menu", { name: "Alpha" })).toBeInTheDocument();
      expect(screen.getAllByRole("menu")).toHaveLength(1);
    });

    test.each([
      ["Rename…", "rename"],
      ["Delete…", "delete-sketch"],
    ])("%s asks about that sketch, not the open one", async (item, dialog) => {
      await openMenu(item);
      expect(getState()).toMatchObject({ dialog, dialogProps: { id: "b", title: "Beta" } });
    });

    test("Duplicate copies that sketch", async () => {
      const duplicate = vi.spyOn(actions, "duplicateSketch").mockResolvedValue();
      await openMenu("Duplicate");
      expect(duplicate).toHaveBeenCalledExactlyOnceWith("b");
      duplicate.mockRestore();
    });

    test("shows that sketch's folder, and leaves the choice out in a browser", async () => {
      await openMenu(revealLabel());
      expect(revealSketchFolder).toHaveBeenCalledExactlyOnceWith("/library/b");
      cleanup();
      env.tauri = false;
      await openMenu();
      expect(items()).toEqual(["Rename…", "Duplicate", "Delete…"]);
    });
  });

  describe("the filter", () => {
    const many = [...Array.from({ length: 9 }, (_, i) => summary(`s${i}`, `Untitled No. ${i + 1}`)), summary("moss", "Moss Garden")];
    const field = () => screen.getByRole("textbox", { name: "Filter your sketches" });
    const listed = () => screen.queryAllByRole("listitem").map((li) => li.textContent);

    test("is there only for a long list", () => {
      show(many.slice(1));
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      cleanup();
      show(many);
      expect(field()).toBeInTheDocument();
    });

    test("keeps titles with every word typed, and Escape clears it", async () => {
      show(many);
      await userEvent.type(field(), "garden mo");
      expect(listed()).toEqual(["Moss Garden"]);
      await userEvent.type(field(), "x");
      expect(listed()).toEqual([]);
      expect(screen.getByText("No sketches match “garden mox”.")).toBeInTheDocument();
      await userEvent.keyboard("{Escape}");
      expect(listed()).toHaveLength(10);
    });

    test("clears when a sketch it hides opens, but not for one it shows", async () => {
      show(many, "s0");
      await userEvent.type(field(), "moss");
      expect(listed()).toEqual(["Moss Garden"]);
      const opened = (id: string) => act(() => setState((s) => ({ current: { ...s.current!, id } })));
      opened("moss");
      expect(field()).toHaveValue("moss");
      opened("s3");
      expect(field()).toHaveValue("");
    });

    test("stops applying when the list gets short enough to lose it", async () => {
      show(many);
      await userEvent.type(field(), "moss");
      act(() => setState({ library: many.slice(1) }));
      expect(listed()).toHaveLength(9);
    });
  });

  test("Examples and lessons switches to browsing", async () => {
    show([summary("a", "Alpha")], "a");
    await userEvent.click(screen.getByRole("button", { name: "Examples and lessons" }));
    expect(getState().browsing).toBe(true);
  });

  test("New sketch creates a blank sketch", async () => {
    const create = vi.spyOn(actions, "createBlankSketch").mockResolvedValue("new");
    show([]);
    await userEvent.click(screen.getByRole("button", { name: "New sketch" }));
    expect(create).toHaveBeenCalledOnce();
    create.mockRestore();
  });

  test("reads each sketch's thumbnail and shows it as decoration", async () => {
    vi.mocked(backend.readSketchThumb).mockResolvedValueOnce("data:image/png;base64,AAAA");
    show([summary("a", "Alpha")]);
    const row = screen.getByRole("listitem");
    await vi.waitFor(() => expect(row.querySelector("img")).toHaveAttribute("src", "data:image/png;base64,AAAA"));
    expect(backend.readSketchThumb).toHaveBeenCalledExactlyOnceWith("a");
    expect(within(row).getByRole("button", { name: "Alpha" })).toBeInTheDocument();
  });
});
