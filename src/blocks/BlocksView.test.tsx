import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { backend } from "../lib/backend";
import { actions, getState, setState } from "../state/store";
import { BlocksView } from "./BlocksView";
import { compileWorkspaceJson } from "./registry";
import { starterWorkspace } from "./programs";
import { blocksFile, codeHash } from "./sync";
import { getActiveWorkspace, getEditorState, setBlocksUi, setEditorState } from "./workspace";

vi.mock("../lib/backend", () => ({ inTauri: false, invoke: vi.fn(), backend: { writeSketchFiles: vi.fn(async () => {}) } }));
vi.mock("../app/Stage", () => ({ Stage: () => null }));
vi.mock("../export", () => ({ revealCurrentSketch: vi.fn() }));
vi.mock("../export/editors", () => ({ useEditors: () => [], openInEditor: vi.fn() }));

const state = starterWorkspace();
const code = compileWorkspaceJson(state);
const blocksJson = blocksFile(state, code);
const sketchJs = () => getState().current!.files["sketch.js"];
const written = () => vi.mocked(backend.writeSketchFiles).mock.calls;

function open(files: Record<string, string> = { "sketch.js": code, "blocks.json": blocksJson }) {
  setState({ current: { id: "sketch", path: "", files, meta: { title: "Sketch", seed: 1 } }, revision: 0 });
  return render(<BlocksView />);
}

beforeEach(() => {
  vi.mocked(backend.writeSketchFiles).mockClear();
  localStorage.clear();
  setBlocksUi({ showCode: false });
  setEditorState({ selectedId: null, openCategory: null, highlightedIds: [], highlightedCategory: null });
});

describe("BlocksView loading", () => {
  test("shows the saved blocks and the toolbox without rewriting the sketch", () => {
    open();
    expect(screen.getByRole("group", { name: "no outline" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Blocks" })).toBeInTheDocument();
    expect(written()).toHaveLength(0);
    expect(getState().revision).toBe(0);
  });

  test("reads blocks from hand-written code and says the file gets rewritten", () => {
    open({ "sketch.js": "function draw() {\n  background(20);\n  circle(10, 10, 50);\n}\n" });
    expect(screen.getByText("Read from sketch.js. Changing a block rewrites the file.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "background" })).toHaveValue("20");
    expect(written()).toHaveLength(0);
  });

  test("reloads the blocks when sketch.js changes from outside", () => {
    open();
    expect(screen.queryByRole("group", { name: "no fill" })).not.toBeInTheDocument();
    const edited = code.replace("noStroke();", "noStroke();\n  noFill();");
    act(() => void actions.updateFiles({ "sketch.js": edited }, { persist: false }));
    expect(screen.getByRole("group", { name: "no fill" })).toBeInTheDocument();
    expect(screen.getByText("Read from sketch.js. Changing a block rewrites the file.")).toBeInTheDocument();
  });

  test("registers its workspace while open and drops it on close", () => {
    const { unmount } = open();
    expect(getActiveWorkspace()).not.toBeNull();
    unmount();
    expect(getActiveWorkspace()).toBeNull();
  });
});

describe("BlocksView saving", () => {
  test("editing a block recompiles sketch.js into the store and saves both files", async () => {
    open();
    const width = screen.getByRole("textbox", { name: "canvas" });
    await userEvent.clear(width);
    await userEvent.type(width, "500{Enter}");
    await vi.waitFor(() => expect(sketchJs()).not.toBe(code));
    expect(sketchJs()).toContain("canvasSize(500");
    expect(JSON.parse(getState().current!.files["blocks.json"]).codeHash).toBe(codeHash(sketchJs()));
    expect(getState().revision).toBe(1);
    expect(written().at(-1)![1]).toEqual({ "sketch.js": sketchJs(), "blocks.json": getState().current!.files["blocks.json"] });
  });

  test("a burst of edits is saved once", async () => {
    open();
    const width = screen.getByRole("textbox", { name: "canvas" });
    await userEvent.clear(width);
    await userEvent.type(width, "500{Enter}");
    const height = screen.getByRole("textbox", { name: "×" });
    await userEvent.clear(height);
    await userEvent.type(height, "600{Enter}");
    await vi.waitFor(() => expect(written()).toHaveLength(1));
    expect(sketchJs()).toMatch(/canvasSize\(500, ?600/);
  });

  test("a change that doesn't alter the code still saves blocks.json without reloading the sketch", async () => {
    open();
    fireEvent.contextMenu(screen.getByRole("group", { name: "draw" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Add comment" }));
    const dialog = screen.getByRole("dialog", { name: "Add comment" });
    await userEvent.type(within(dialog).getByRole("textbox"), "note");
    await userEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    await vi.waitFor(() => expect(written()).toHaveLength(1));
    expect(getState().current!.files["blocks.json"]).not.toBe(blocksJson);
    expect(sketchJs()).toBe(code);
    expect(getState().revision).toBe(0);
  });

  test("closing the view right after an edit still saves it", async () => {
    const { unmount } = open();
    const width = screen.getByRole("textbox", { name: "canvas" });
    await userEvent.clear(width);
    await userEvent.type(width, "500{Enter}");
    expect(written()).toHaveLength(0);
    unmount();
    expect(sketchJs()).toContain("canvasSize(500");
    expect(written()).toHaveLength(1);
  });

  test("selecting a block saves nothing", async () => {
    open();
    await userEvent.click(screen.getByRole("group", { name: "no outline" }));
    await new Promise((r) => setTimeout(r, 600));
    expect(written()).toHaveLength(0);
  });

  test("deleting a block removes its code from sketch.js", async () => {
    open();
    await userEvent.click(screen.getByRole("group", { name: "no outline" }));
    await userEvent.keyboard("{Delete}");
    await vi.waitFor(() => expect(sketchJs()).not.toContain("noStroke()"));
    expect(sketchJs()).toContain("circle(");
  });
});

describe("BlocksView code panel", () => {
  test("Show code toggles the generated code beside the blocks", async () => {
    open();
    expect(screen.queryByRole("region", { name: "Generated code" })).not.toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "Show code" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(toggle);
    expect(screen.getByRole("region", { name: "Generated code" })).toHaveTextContent("noStroke();");
    expect(screen.getByRole("button", { name: "Hide code" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Hide code" }));
    expect(screen.queryByRole("region", { name: "Generated code" })).not.toBeInTheDocument();
  });

  test("the code follows edits to the blocks", async () => {
    setBlocksUi({ showCode: true });
    open();
    const panel = screen.getByRole("region", { name: "Generated code" });
    expect(panel).not.toHaveTextContent("canvasSize(500");
    const width = screen.getByRole("textbox", { name: "canvas" });
    await userEvent.clear(width);
    await userEvent.type(width, "500{Enter}");
    await vi.waitFor(() => expect(panel).toHaveTextContent("canvasSize(500"));
  });

  test("clicking a line of code selects its block", async () => {
    setBlocksUi({ showCode: true });
    open();
    await userEvent.click(within(screen.getByRole("region", { name: "Generated code" })).getByText("noStroke"));
    expect(getEditorState().selectedId).not.toBeNull();
    expect(getActiveWorkspace()!.getBlockById(getEditorState().selectedId!)!.type).toBe("color_no_stroke");
  });
});

describe("BlocksView block info", () => {
  test("selecting a block shows its info card and closing it deselects", async () => {
    open();
    expect(screen.queryByRole("complementary", { name: "Block info" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("group", { name: "no outline" }));
    const card = screen.getByRole("complementary", { name: "Block info" });
    expect(within(card).getByText("Shapes after this have no outline.")).toBeInTheDocument();
    await userEvent.click(within(card).getByRole("button", { name: "Close block info" }));
    expect(screen.queryByRole("complementary", { name: "Block info" })).not.toBeInTheDocument();
    expect(getEditorState().selectedId).toBeNull();
  });
});
