import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditorView } from "@codemirror/view";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { allCommands } from "../app/commands";
import { Toasts } from "../app/Toasts";
import { backend } from "../lib/backend";
import { codeHash } from "../lib/codeHash";
import { actions, getState, setState } from "../state/store";
import { BlocksView } from "./BlocksView";
import { compileWorkspaceJson } from "./registry";
import { EXAMPLE_PROGRAMS } from "./programs";
import { blocksFile } from "./sync";
import "./feature";
import { getActiveWorkspace, getEditorState, setBlocksUi, setEditorState } from "./workspace";

vi.mock("../lib/backend", () => ({ inTauri: false, invoke: vi.fn(), backend: { writeSketchFiles: vi.fn(async () => {}) } }));
vi.mock("../app/Stage", () => ({ Stage: () => null }));
vi.mock("../export", () => ({ revealCurrentSketch: vi.fn() }));
vi.mock("../export/editors", () => ({ usePreferredEditor: () => undefined, openInEditor: vi.fn() }));
const runner = vi.hoisted(() => ({ current: { tutorial: null as { id: string } | null, sketchId: null as string | null } }));
vi.mock("../tutorials/runner", () => ({ useRunner: () => runner.current }));

const state = EXAMPLE_PROGRAMS["block-dot-grid"]();
const code = compileWorkspaceJson(state);
const blocksJson = blocksFile(state, code);
const sketchJs = () => getState().current!.files["sketch.js"];
const written = () => vi.mocked(backend.writeSketchFiles).mock.calls;
const editor = () => EditorView.findFromDOM(screen.getByRole("textbox", { name: "sketch.js" }))!;

function replaceCode(from: string, to: string) {
  const view = editor();
  const at = view.state.doc.toString().indexOf(from);
  act(() => view.dispatch({ changes: { from: at, to: at + from.length, insert: to }, userEvent: "input.type" }));
}

let sketchId: string;

function open(files: Record<string, string> = { "sketch.js": code, "blocks.json": blocksJson }) {
  setState({ current: { id: sketchId, path: "", files, meta: { title: "Sketch", seed: 1 } }, revision: 0 });
  return render(<BlocksView />);
}

beforeEach(() => {
  sketchId = crypto.randomUUID();
  runner.current = { tutorial: null, sketchId: null };
  vi.mocked(backend.writeSketchFiles).mockClear();
  localStorage.clear();
  setBlocksUi({ openPanel: null, showInfo: true });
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

  test("reads blocks from hand-written code", () => {
    open({ "sketch.js": "function draw() {\n  background(20);\n  circle(10, 10, 50);\n}\n" });
    expect(screen.getByRole("textbox", { name: "background" })).toHaveValue("20");
    expect(written()).toHaveLength(0);
  });

  test("reloads the blocks when sketch.js changes from outside", () => {
    open();
    expect(screen.queryByRole("group", { name: "no fill" })).not.toBeInTheDocument();
    const edited = code.replace("noStroke();", "noStroke();\n  noFill();");
    act(() => void actions.updateFiles({ "sketch.js": edited }, { persist: false }));
    expect(screen.getByRole("group", { name: "no fill" })).toBeInTheDocument();
  });

  test("a change to the code leaves the other blocks on the page, and the selection", () => {
    open();
    const circle = screen.getByRole("group", { name: "circle at x y size" });
    act(() => setEditorState({ selectedId: circle.dataset.id! }));
    const edited = code.replace("noStroke();", "noStroke();\n  noFill();");
    act(() => void actions.updateFiles({ "sketch.js": edited }, { persist: false }));
    expect(screen.getByRole("group", { name: "no fill" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "circle at x y size" })).toBe(circle);
    expect(circle).toHaveClass("is-selected");
  });

  test("a change from outside is one undo step, and saves its blocks", async () => {
    open();
    const edited = code.replace("noStroke();", "noStroke();\n  noFill();");
    act(() => void actions.updateFiles({ "sketch.js": edited }, { persist: false }));
    expect(JSON.parse(getState().current!.files["blocks.json"]).codeHash).toBe(codeHash(edited));
    act(() => getActiveWorkspace()!.undo());
    await vi.waitFor(() => expect(sketchJs()).toBe(code));
    expect(screen.queryByRole("group", { name: "no fill" })).not.toBeInTheDocument();
  });

  test("a change from outside to both files loads the saved blocks", () => {
    open();
    const blocks = state.blocks!.blocks!.map((b, i) => ({ ...b, x: 500 + i, y: 700 + i }));
    const edited = code.replace("noStroke();", "noStroke( );");
    act(() => void actions.updateFiles({ "sketch.js": edited, "blocks.json": blocksFile({ ...state, blocks: { ...state.blocks, blocks } }, edited) }, { persist: false }));
    expect(getActiveWorkspace()!.getTopBlocks().map((b) => b.x)).toEqual(blocks.map((b) => b.x));
  });

  test("a canvas size picked outside the blocks changes the setup block, keeps loose blocks and is one undo step", async () => {
    const loose = { type: "shape_circle", id: "loose", x: 900, y: 900 };
    const blocks = { ...state, blocks: { ...state.blocks, blocks: [...state.blocks!.blocks!, loose] } };
    open({ "sketch.js": code, "blocks.json": blocksFile(blocks, code) });
    act(() => actions.setSize([1500, 1000]));
    expect(screen.getByRole("textbox", { name: "canvas" })).toHaveValue("1500");
    expect(screen.getByRole("textbox", { name: "×" })).toHaveValue("1000");
    expect(getActiveWorkspace()!.getBlockById("loose")).toMatchObject({ x: 900, y: 900 });
    expect(sketchJs()).toContain("canvasSize(1500, 1000)");
    act(() => getActiveWorkspace()!.undo());
    await vi.waitFor(() => expect(sketchJs()).toBe(code));
    expect(screen.getByRole("textbox", { name: "canvas" })).toHaveValue("1080");
    expect(getActiveWorkspace()!.getBlockById("loose")).not.toBeNull();
  });

  test("changing the size in the setup block replaces a size saved apart from the code", async () => {
    open();
    act(() => setState({ current: { ...getState().current!, meta: { title: "Sketch", seed: 1, size: [1080, 1920] } } }));
    const width = screen.getByRole("textbox", { name: "canvas" });
    await userEvent.clear(width);
    await userEvent.type(width, "500{Enter}");
    await vi.waitFor(() => expect(sketchJs()).toContain("canvasSize(500"));
    expect(getState().current!.meta.size).toBeNull();
  });

  test("code that doesn't parse pauses the last good blocks", async () => {
    open({ "sketch.js": code.replace("noStroke();", "noStroke(;"), "blocks.json": blocksJson });
    expect(screen.getByRole("status")).toHaveTextContent(/^Line \d+ of the code has an error, so the blocks are paused\./);
    expect(screen.getByRole("group", { name: "no outline" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Block workspace" }).closest("[inert]")).not.toBeNull();
    expect(screen.getByText("Fix 1 error to update the blocks.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show error" }));
    expect(screen.getByRole("region", { name: "Code" })).toBeInTheDocument();
    expect(editor().state.selection.main.head).toBe(code.indexOf("noStroke(") + "noStroke(".length);
    expect(written()).toHaveLength(0);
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
    fireEvent.pointerDown(screen.getByRole("group", { name: "draw" }), { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 200 });
    fireEvent.pointerUp(window, { clientX: 300, clientY: 200 });
    await vi.waitFor(() => expect(written()).toHaveLength(1));
    expect(getState().current!.files["blocks.json"]).not.toBe(blocksJson);
    expect(sketchJs()).toBe(code);
    expect(getState().revision).toBe(0);
  });

  test("a comment on the draw block is written above draw() in the code", async () => {
    open();
    fireEvent.contextMenu(screen.getByRole("group", { name: "draw" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Add comment" }));
    const dialog = screen.getByRole("dialog", { name: "Add comment" });
    await userEvent.type(within(dialog).getByRole("textbox"), "note");
    await userEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    await vi.waitFor(() => expect(written()).toHaveLength(1));
    expect(sketchJs()).toContain("// note\nfunction draw() {");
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

describe("BlocksView reopening", () => {
  test("a sketch opened mid-drag keeps its own blocks when the view closes", () => {
    const { unmount } = open();
    fireEvent.pointerDown(screen.getByRole("group", { name: "no outline" }), { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 200 });
    const other = "function draw() {\n  background(20);\n}\n";
    act(() => setState({ current: { id: crypto.randomUUID(), path: "", files: { "sketch.js": other }, meta: { title: "Other", seed: 1 } } }));
    unmount();
    expect(sketchJs()).toBe(other);
    render(<BlocksView />);
    expect(screen.getByRole("textbox", { name: "background" })).toHaveValue("20");
    expect(screen.queryByRole("group", { name: "no outline" })).not.toBeInTheDocument();
  });

  test("blocks still save after the view closed mid-drag", async () => {
    const { unmount } = open();
    fireEvent.pointerDown(screen.getByRole("group", { name: "no outline" }), { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 200 });
    unmount();
    fireEvent.pointerUp(window, { clientX: 300, clientY: 200 });
    expect(sketchJs()).toBe(code);
    render(<BlocksView />);
    fireEvent.change(screen.getByLabelText("color knob", { selector: "input[type=color]" }), { target: { value: "#112233" } });
    await vi.waitFor(() => expect(sketchJs()).toContain("#112233"));
  });

  const withNoFill = code.replace("noStroke();", "noStroke();\n  noFill();");

  async function deleteNoOutline() {
    await userEvent.click(screen.getByRole("group", { name: "no outline" }));
    await userEvent.keyboard("{Delete}");
  }

  test("undo and redo still work after closing and reopening the view", async () => {
    const { unmount } = open();
    await deleteNoOutline();
    unmount();
    expect(sketchJs()).not.toContain("noStroke()");
    render(<BlocksView />);
    expect(screen.queryByRole("group", { name: "no outline" })).not.toBeInTheDocument();
    act(() => getActiveWorkspace()!.undo());
    expect(screen.getByRole("group", { name: "no outline" })).toBeInTheDocument();
    await vi.waitFor(() => expect(sketchJs()).toBe(code));
    act(() => getActiveWorkspace()!.undo(true));
    await vi.waitFor(() => expect(sketchJs()).not.toContain("noStroke()"));
  });

  test("the undo and redo keys work before anything in the editor has focus", async () => {
    const { unmount } = open();
    await deleteNoOutline();
    unmount();
    render(<BlocksView />);
    expect(document.body).toHaveFocus();
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(sketchJs()).toBe(code);
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    expect(sketchJs()).not.toContain("noStroke()");
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(sketchJs()).toBe(code);
    await userEvent.keyboard("{Control>}y{/Control}");
    expect(sketchJs()).not.toContain("noStroke()");
  });

  test("the undo key leaves the blocks alone while typing in a field or using a dialog", async () => {
    open();
    await deleteNoOutline();
    await userEvent.click(screen.getByRole("textbox", { name: "canvas" }));
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(screen.queryByRole("group", { name: "no outline" })).not.toBeInTheDocument();
    act(() => (document.activeElement as HTMLElement).blur());
    act(() => setState({ dialog: "export" }));
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(screen.queryByRole("group", { name: "no outline" })).not.toBeInTheDocument();
    act(() => setState({ dialog: null }));
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(screen.getByRole("group", { name: "no outline" })).toBeInTheDocument();
  });

  describe("Clean up blocks", () => {
    const places = () => getActiveWorkspace()!.getTopBlocks().map(({ x, y }) => [x, y]);
    const scatter = () => act(() => getActiveWorkspace()!.transact(() => {
      for (const [i, b] of getActiveWorkspace()!.getTopBlocks().entries()) Object.assign(b, { x: 300 - i * 50, y: i * 10 });
      getActiveWorkspace()!.changed();
    }));
    const command = () => allCommands().find((c) => c.id === "blocks-clean-up");

    test("has a shortcut, which undo takes back in one step", async () => {
      open();
      scatter();
      const before = places();
      await userEvent.keyboard("{Control>}l{/Control}");
      expect(places().every(([x]) => x === 0)).toBe(true);
      act(() => getActiveWorkspace()!.undo());
      expect(places()).toEqual(before);
    });

    test("is a command while the blocks are showing", () => {
      expect(command()).toBeUndefined();
      open();
      scatter();
      act(() => void command()!.run());
      expect(places().every(([x]) => x === 0)).toBe(true);
    });

    test("waits for a drag to end, and for an error in the code to be fixed", async () => {
      open();
      scatter();
      const before = places();
      act(() => getActiveWorkspace()!.begin());
      await userEvent.keyboard("{Control>}l{/Control}");
      act(() => getActiveWorkspace()!.end());
      expect(places()).toEqual(before);

      act(() => getActiveWorkspace()!.setSource("function draw( {"));
      await userEvent.keyboard("{Control>}l{/Control}");
      expect(places()).toEqual(before);
      expect(command()).toBeUndefined();
    });
  });

  test("one press in the block workspace undoes one step", async () => {
    open();
    await deleteNoOutline();
    await userEvent.click(screen.getByRole("group", { name: "circle at x y size" }));
    await userEvent.keyboard("{Delete}");
    expect(screen.queryByRole("group", { name: "circle at x y size" })).not.toBeInTheDocument();
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(screen.getByRole("group", { name: "circle at x y size" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "no outline" })).not.toBeInTheDocument();
  });

  test("code changed while the view was closed is one more undo step", async () => {
    const { unmount } = open();
    unmount();
    void actions.updateFiles({ "sketch.js": withNoFill }, { persist: false });
    render(<BlocksView />);
    expect(screen.getByRole("group", { name: "no fill" })).toBeInTheDocument();
    act(() => getActiveWorkspace()!.undo());
    await vi.waitFor(() => expect(sketchJs()).toBe(code));
  });

  test("another sketch starts with nothing to undo, even when its files are the same", async () => {
    open();
    await deleteNoOutline();
    await vi.waitFor(() => expect(sketchJs()).not.toContain("noStroke()"));
    act(() => setState({ current: { ...getState().current!, id: "copy" } }));
    expect(getActiveWorkspace()!.canUndo()).toBe(false);
  });

  test("a sketch opened in Play after editing another starts with nothing to undo", async () => {
    const { unmount } = open();
    await deleteNoOutline();
    unmount();
    setState({ current: { ...getState().current!, id: "other" } });
    render(<BlocksView />);
    expect(getActiveWorkspace()!.canUndo()).toBe(false);
  });

  test("undo gets back from broken code in a sketch that has no blocks.json", async () => {
    setBlocksUi({ openPanel: "code" });
    const { unmount } = open({ "sketch.js": code });
    replaceCode("noStroke();", "noStroke(;");
    await vi.waitFor(() => expect(sketchJs()).toContain("noStroke(;"));
    unmount();
    render(<BlocksView />);
    expect(screen.getByRole("status")).toHaveTextContent("the blocks are paused");
    act(() => getActiveWorkspace()!.undo());
    await vi.waitFor(() => expect(sketchJs()).toBe(code));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("BlocksView code panel", () => {
  test("Show code toggles the code beside the blocks", async () => {
    open();
    expect(screen.queryByRole("region", { name: "Code" })).not.toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "Show code" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(toggle);
    expect(screen.getByRole("region", { name: "Code" })).toHaveTextContent("noStroke();");
    expect(screen.getByRole("button", { name: "Hide code" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Hide code" }));
    expect(screen.queryByRole("region", { name: "Code" })).not.toBeInTheDocument();
  });

  test("the data opens in place of the code, and stays shut in a sketch without any", () => {
    setBlocksUi({ openPanel: "data" });
    const { unmount } = open({ "sketch.js": code, "blocks.json": blocksJson, "data.json": '[{"high":4}]' });
    expect(screen.getByRole("columnheader", { name: /^high/ })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Code" })).not.toBeInTheDocument();
    unmount();

    open();
    expect(screen.queryByRole("region", { name: "Data" })).not.toBeInTheDocument();
    expect(screen.queryByRole("separator", { name: "Resize panel" })).not.toBeInTheDocument();
  });

  test("the code follows edits to the blocks", async () => {
    setBlocksUi({ openPanel: "code" });
    open();
    const panel = screen.getByRole("region", { name: "Code" });
    expect(panel).not.toHaveTextContent("canvasSize(500");
    const width = screen.getByRole("textbox", { name: "canvas" });
    await userEvent.clear(width);
    await userEvent.type(width, "500{Enter}");
    await vi.waitFor(() => expect(panel).toHaveTextContent("canvasSize(500"));
  });

  test("pointing at a block lights its code without redrawing the blocks", () => {
    setBlocksUi({ openPanel: "code" });
    open();
    const panel = screen.getByRole("region", { name: "Code" });
    const draws = vi.spyOn(getActiveWorkspace()!, "getTopBlocks");
    const before = panel.innerHTML;
    fireEvent.pointerOver(screen.getByRole("group", { name: "no outline" }));
    expect(panel.innerHTML).not.toBe(before);
    expect(draws).not.toHaveBeenCalled();
  });

  test("clicking a line of code selects its block", () => {
    setBlocksUi({ openPanel: "code" });
    open();
    const view = editor();
    const at = view.state.doc.toString().indexOf("noStroke");
    act(() => view.dispatch({ selection: { anchor: at }, userEvent: "select.pointer" }));
    expect(getEditorState().selectedId).not.toBeNull();
    expect(getActiveWorkspace()!.getBlockById(getEditorState().selectedId!)!.type).toBe("color_no_stroke");
  });

  test("typed code updates the blocks and the stage once typing pauses", async () => {
    setBlocksUi({ openPanel: "code" });
    open();
    replaceCode("noStroke();", "noStroke();\n  noFill();");
    await vi.waitFor(() => expect(screen.getByRole("group", { name: "no fill" })).toBeInTheDocument());
    expect(sketchJs()).toContain("noFill();");
    expect(getState().revision).toBe(1);
    expect(JSON.parse(getState().current!.files["blocks.json"]).codeHash).toBe(codeHash(sketchJs()));
  });

  test("typed code is saved as written, even when blocks would write it differently", async () => {
    setBlocksUi({ openPanel: "code" });
    open();
    replaceCode("noStroke();", "noStroke( ) ;");
    await vi.waitFor(() => expect(sketchJs()).toContain("noStroke( ) ;"));
    expect(written().at(-1)![1]["sketch.js"]).toContain("noStroke( ) ;");
  });

  test("typed code that doesn't parse is saved, pauses the blocks and keeps the stage running", async () => {
    setBlocksUi({ openPanel: "code" });
    open();
    replaceCode("noStroke();", "noStroke(;");
    await vi.waitFor(() => expect(sketchJs()).toContain("noStroke(;"));
    expect(screen.getByRole("status")).toHaveTextContent("the blocks are paused");
    expect(getState().current!.files["blocks.json"]).toBe(blocksJson);
    expect(getState().revision).toBe(0);
    expect(written().at(-1)![1]).toEqual({ "sketch.js": sketchJs() });
  });

  test("undo steps back through code and block edits together", async () => {
    setBlocksUi({ openPanel: "code" });
    open();
    replaceCode("noStroke();", "noStroke();\n  noFill();");
    await vi.waitFor(() => expect(sketchJs()).toContain("noFill();"));
    replaceCode("noFill();", "noFill(;");
    await vi.waitFor(() => expect(sketchJs()).toContain("noFill(;"));
    act(() => getActiveWorkspace()!.undo());
    await vi.waitFor(() => expect(sketchJs()).toContain("noFill();"));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    act(() => getActiveWorkspace()!.undo());
    await vi.waitFor(() => expect(sketchJs()).toBe(code));
    expect(screen.queryByRole("group", { name: "no fill" })).not.toBeInTheDocument();
    expect(editor().state.doc.toString()).toBe(code);
  });

  test("typed code keeps the blocks where they were", async () => {
    setBlocksUi({ openPanel: "code" });
    open();
    const ws = getActiveWorkspace()!;
    const before = ws.getTopBlocks().map((b) => [b.type, b.x, b.y]);
    replaceCode("noStroke();", "noStroke();\n  noFill();");
    await vi.waitFor(() => expect(screen.getByRole("group", { name: "no fill" })).toBeInTheDocument());
    expect(ws.getTopBlocks().map((b) => [b.type, b.x, b.y])).toEqual(before);
  });

  test("a block edit keeps the rest of the code as it was typed", async () => {
    setBlocksUi({ openPanel: "code" });
    open();
    replaceCode("noStroke();", "noStroke( ) ;");
    await vi.waitFor(() => expect(sketchJs()).toContain("noStroke( ) ;"));
    const width = screen.getByRole("textbox", { name: "canvas" });
    await userEvent.clear(width);
    await userEvent.type(width, "500{Enter}");
    await vi.waitFor(() => expect(sketchJs()).toContain("canvasSize(500"));
    expect(sketchJs()).toContain("noStroke( ) ;");
  });

  test("the code is read-only in a lesson", () => {
    setBlocksUi({ openPanel: "code" });
    runner.current = { tutorial: { id: "t" }, sketchId };
    open();
    expect(editor().state.readOnly).toBe(true);
  });
});

describe("BlocksView block info", () => {
  test("selecting a block shows its info card", async () => {
    open();
    expect(screen.queryByRole("complementary", { name: "Block info" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("group", { name: "no outline" }));
    const card = screen.getByRole("complementary", { name: "Block info" });
    expect(within(card).getByText("Shapes after this have no outline.")).toBeInTheDocument();
  });

  test("Hide these hides the card for every block until it's undone", async () => {
    open();
    render(<Toasts />);
    await userEvent.click(screen.getByRole("group", { name: "no outline" }));
    await userEvent.click(screen.getByRole("button", { name: "Hide these" }));
    expect(getEditorState().selectedId).not.toBeNull();
    expect(localStorage.getItem("tendril.blocks.showInfo")).toBe("0");
    await userEvent.click(screen.getByRole("group", { name: "circle at x y size" }));
    expect(screen.queryByRole("complementary", { name: "Block info" })).not.toBeInTheDocument();
    expect(screen.getByText(/turn it back on in Settings/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("complementary", { name: "Block info" })).toBeInTheDocument();
  });
});
