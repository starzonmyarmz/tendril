import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { backend, type SketchSummary } from "../lib/backend";
import { serializeMeta } from "../lib/sketchFormat";
import { actions, getState, setState } from "../state/store";
import { Sidebar } from "./Sidebar";

vi.mock("../lib/backend", () => ({
  backend: { readSketch: vi.fn(), writeSketchFiles: vi.fn(async () => {}) },
}));

const summary = (id: string, title?: string, thumb: string | null = null): SketchSummary => ({
  id,
  path: `/library/${id}`,
  meta: title ? { title } : {},
  modified: 0,
  thumb,
});

function show(library: SketchSummary[], currentId?: string, browsing = false) {
  setState({
    library,
    current: currentId ? { id: currentId, path: "", files: {}, meta: { title: currentId, seed: 1 } } : null,
    browsing,
    dialog: null,
    dialogProps: {},
  });
  return render(<Sidebar />);
}

beforeEach(() => {
  vi.mocked(backend.readSketch).mockReset();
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

  test("the delete button asks to delete that sketch", async () => {
    show([summary("a", "Alpha"), summary("b", "Beta")]);
    await userEvent.click(screen.getByRole("button", { name: "Delete Beta" }));
    expect(getState()).toMatchObject({ dialog: "delete-sketch", dialogProps: { id: "b", title: "Beta" } });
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

  test("shows each sketch's thumbnail as decoration", () => {
    show([summary("a", "Alpha", "data:image/png;base64,AAAA")]);
    const row = screen.getByRole("listitem");
    expect(within(row).getByRole("button", { name: "Alpha" })).toBeInTheDocument();
    expect(row.querySelector("img")).toHaveAttribute("src", "data:image/png;base64,AAAA");
  });
});
