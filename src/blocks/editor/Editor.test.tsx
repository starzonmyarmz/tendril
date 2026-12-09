import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { Workspace, type Block } from "../engine/model";
import { starterWorkspace } from "../programs";
import { ensureBlocks } from "../registry";
import { getEditorState, setEditorState } from "../workspace";
import { Editor } from "./Editor";

vi.mock("../../lib/backend", () => ({ inTauri: false, invoke: vi.fn(), backend: {} }));

let ws: Workspace;

function load(state: object = starterWorkspace()) {
  ws = new Workspace();
  ws.load(state as never);
  ws.clearUndo();
  return render(<Editor ws={ws} />);
}

const ofType = (type: string) => ws.getAllBlocks().filter((b) => b.type === type);
const drawStack = () => {
  const types: string[] = [];
  for (let b = ofType("canvas_draw")[0].getInputTargetBlock("DO"); b; b = b.getNextBlock()) types.push(b.type);
  return types;
};
const selectBlock = (text: string) => userEvent.click(screen.getByText(text));
const selectedBlock = (): Block | null => ws.getBlockById(getEditorState().selectedId ?? "");

beforeEach(() => {
  ensureBlocks();
  setEditorState({ selectedId: null, openCategory: null, highlightedIds: [], highlightedCategory: null });
});

describe("Editor workspace", () => {
  test("draws every block of the program", () => {
    load();
    expect(screen.getByText("at start")).toBeInTheDocument();
    expect(screen.getByText("draw")).toBeInTheDocument();
    expect(screen.getByText("no outline")).toBeInTheDocument();
    expect(screen.getByText("random between")).toBeInTheDocument();
  });

  test("lists the toolbox categories", () => {
    load();
    const toolbox = within(screen.getByRole("navigation", { name: "Blocks" }));
    for (const name of ["Canvas", "Shapes", "Color", "Repeat", "Variables", "Code"]) {
      expect(toolbox.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  test("a number field commits on Enter as one undoable change", async () => {
    load();
    const width = screen.getAllByDisplayValue("1080")[0];
    await userEvent.clear(width);
    await userEvent.type(width, "500{Enter}");
    expect(ofType("canvas_setup")[0].getFieldValue("W")).toBe(500);
    ws.undo();
    expect(ofType("canvas_setup")[0].getFieldValue("W")).toBe(1080);
  });

  test("a number field rejects text and keeps its value", async () => {
    load();
    const width = screen.getAllByDisplayValue("1080")[0];
    await userEvent.clear(width);
    await userEvent.type(width, "abc{Enter}");
    expect(ofType("canvas_setup")[0].getFieldValue("W")).toBe(1080);
  });

  test("a text field updates as you type and falls back to a valid knob name", async () => {
    load();
    const name = screen.getByDisplayValue("paper");
    await userEvent.clear(name);
    await userEvent.type(name, "page tint");
    expect(ofType("knob_color")[0].getFieldValue("NAME")).toBe("pageTint");
  });

  test("a dropdown field changes the block's value", async () => {
    load();
    await userEvent.selectOptions(screen.getByDisplayValue("a still image"), "an animation");
    expect(ofType("canvas_setup")[0].getFieldValue("MODE")).toBe("animated");
  });

  test("a color field changes the block's value", () => {
    load();
    fireEvent.change(screen.getByTitle("#f4f2ee"), { target: { value: "#112233" } });
    expect(ofType("knob_color")[0].getFieldValue("COLOR")).toBe("#112233");
  });

  test("a variable dropdown switches to another variable", async () => {
    load();
    const get = ofType("variables_get")[0];
    const select = screen.getAllByDisplayValue(String(get.getFieldValue("VAR")))[0];
    await userEvent.selectOptions(select, "cell");
    expect(ofType("variables_get").map((b) => b.getFieldValue("VAR"))).toContain("cell");
  });
});

describe("Editor keyboard", () => {
  test("clicking a block selects it and clicking empty canvas clears the selection", async () => {
    const { container } = load();
    await selectBlock("no outline");
    expect(selectedBlock()?.type).toBe("color_no_stroke");
    await userEvent.click(container.querySelector(".blocks-canvas-area")!);
    expect(getEditorState().selectedId).toBeNull();
  });

  test("Delete removes the selected block and closes the gap in its stack", async () => {
    load();
    await selectBlock("no outline");
    await userEvent.keyboard("{Delete}");
    expect(drawStack()).toEqual(["canvas_background", "repeat_grid"]);
    expect(getEditorState().selectedId).toBeNull();
    expect(screen.queryByText("no outline")).not.toBeInTheDocument();
  });

  test("Delete on a block with children takes the children too", async () => {
    load();
    await selectBlock("grid of");
    await userEvent.keyboard("{Backspace}");
    expect(drawStack()).toEqual(["canvas_background", "color_no_stroke"]);
    expect(ofType("shape_circle")).toHaveLength(0);
  });

  test("undo and redo shortcuts step through changes", async () => {
    load();
    await selectBlock("no outline");
    await userEvent.keyboard("{Delete}");
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(drawStack()).toContain("color_no_stroke");
    await userEvent.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    expect(drawStack()).not.toContain("color_no_stroke");
    await userEvent.keyboard("{Control>}z{/Control}");
    await userEvent.keyboard("{Control>}y{/Control}");
    expect(drawStack()).not.toContain("color_no_stroke");
  });

  test("shortcuts typed into a field don't edit the workspace", async () => {
    load();
    await userEvent.type(screen.getByDisplayValue("paper"), "{Backspace}");
    expect(ofType("knob_color")).toHaveLength(1);
  });

  test("Ctrl+D duplicates the selected block next to it and selects the copy", async () => {
    load();
    await selectBlock("no outline");
    await userEvent.keyboard("{Control>}d{/Control}");
    expect(ofType("color_no_stroke")).toHaveLength(2);
    expect(selectedBlock()?.type).toBe("color_no_stroke");
    expect(selectedBlock()?.id).not.toBe(ofType("color_no_stroke")[0].id);
  });

  test("copy, cut and paste move a block through the clipboard", async () => {
    load();
    await selectBlock("no outline");
    await userEvent.keyboard("{Control>}x{/Control}");
    expect(ofType("color_no_stroke")).toHaveLength(0);
    await userEvent.keyboard("{Control>}v{/Control}");
    expect(ofType("color_no_stroke")).toHaveLength(1);
    expect(ofType("color_no_stroke")[0].getParent()).toBeNull();
  });

  test("the canvas hats can't be duplicated", async () => {
    load();
    await selectBlock("draw");
    await userEvent.keyboard("{Control>}d{/Control}");
    expect(ofType("canvas_draw")).toHaveLength(1);
  });

  test("Escape clears the selection and closes the flyout", async () => {
    load();
    await userEvent.click(screen.getByRole("button", { name: "Shapes" }));
    await selectBlock("no outline");
    expect(getEditorState().selectedId).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(getEditorState().selectedId).toBeNull();
  });
});

describe("Editor toolbox", () => {
  test("a category button opens its flyout and a second click closes it", async () => {
    load();
    const shapes = screen.getByRole("button", { name: "Shapes" });
    expect(shapes).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(shapes);
    expect(shapes).toHaveAttribute("aria-pressed", "true");
    expect(getEditorState().openCategory).toBe("shapes");
    await userEvent.click(shapes);
    expect(shapes).toHaveAttribute("aria-pressed", "false");
  });

  test("only one flyout is open at a time", async () => {
    load();
    await userEvent.click(screen.getByRole("button", { name: "Shapes" }));
    await userEvent.click(screen.getByRole("button", { name: "Color" }));
    expect(screen.getByRole("button", { name: "Shapes" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Color" })).toHaveAttribute("aria-pressed", "true");
  });

  test("flyout blocks are read-only", async () => {
    load();
    await userEvent.click(screen.getByRole("button", { name: "Canvas" }));
    const flyoutBlocks = screen.getAllByTitle("Runs once before drawing: sets the canvas size and whether it's a still image or an animation.");
    expect(within(flyoutBlocks.at(-1)!).getAllByDisplayValue("1080")[0]).toBeDisabled();
  });

  test("a hat the program already has is marked as unavailable", async () => {
    load();
    await userEvent.click(screen.getByRole("button", { name: "Canvas" }));
    expect(screen.getAllByTitle("There can only be one of these.").length).toBeGreaterThan(0);
  });

  test("New variable… in the Variables flyout adds a variable", async () => {
    load();
    await userEvent.click(screen.getByRole("button", { name: "Variables" }));
    await userEvent.click(screen.getByRole("button", { name: "New variable…" }));
    const dialog = screen.getByRole("dialog", { name: "New variable" });
    await userEvent.type(within(dialog).getByRole("textbox"), "speed");
    await userEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    expect(ws.variables).toContain("speed");
  });
});

describe("Editor context menu", () => {
  test("a block's menu deletes it with its children and says how many go", async () => {
    load();
    fireEvent.contextMenu(screen.getByText("grid of"));
    const del = screen.getByRole("menuitem", { name: /^Delete \d+ blocks$/ });
    await userEvent.click(del);
    expect(ofType("repeat_grid")).toHaveLength(0);
    expect(ofType("shape_circle")).toHaveLength(0);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  test("Add comment attaches a note to the block and Remove comment takes it off", async () => {
    load();
    fireEvent.contextMenu(screen.getByText("no outline"));
    await userEvent.click(screen.getByRole("menuitem", { name: "Add comment" }));
    const dialog = screen.getByRole("dialog", { name: "Add comment" });
    await userEvent.type(within(dialog).getByRole("textbox"), "keep it clean");
    await userEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    expect(ofType("color_no_stroke")[0].comment).toBe("keep it clean");
    expect(screen.getByRole("button", { name: "Edit comment" })).toBeInTheDocument();
    fireEvent.contextMenu(screen.getByText("no outline"));
    await userEvent.click(screen.getByRole("menuitem", { name: "Remove comment" }));
    expect(ofType("color_no_stroke")[0].comment).toBeNull();
  });

  test("cancelling the comment prompt leaves the block alone", async () => {
    load();
    fireEvent.contextMenu(screen.getByText("no outline"));
    await userEvent.click(screen.getByRole("menuitem", { name: "Add comment" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(ofType("color_no_stroke")[0].comment).toBeNull();
  });

  test("the canvas menu offers undo only after a change", async () => {
    const { container } = load();
    const canvas = container.querySelector(".blocks-canvas-area")!;
    fireEvent.contextMenu(canvas);
    expect(screen.getByRole("menuitem", { name: "Undo" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    await selectBlock("no outline");
    await userEvent.keyboard("{Delete}");
    fireEvent.contextMenu(canvas);
    await userEvent.click(screen.getByRole("menuitem", { name: "Undo" }));
    expect(drawStack()).toContain("color_no_stroke");
  });
});

describe("Editor dragging", () => {
  function dragTo(target: HTMLElement, from: [number, number], to: [number, number]) {
    fireEvent.pointerDown(target, { button: 0, clientX: from[0], clientY: from[1] });
    fireEvent.pointerMove(window, { clientX: to[0], clientY: to[1] });
    fireEvent.pointerUp(window, { clientX: to[0], clientY: to[1] });
  }

  test("dragging a hat moves its stack as one undoable step", async () => {
    load();
    const hat = ofType("canvas_draw")[0];
    const before = { x: hat.x, y: hat.y };
    dragTo(screen.getByText("draw"), [10, 10], [300, 200]);
    expect(hat.x).not.toBe(before.x);
    expect(hat.y).not.toBe(before.y);
    expect(ofType("repeat_grid")).toHaveLength(1);
    ws.undo();
    const restored = ofType("canvas_draw")[0];
    expect({ x: restored.x, y: restored.y }).toEqual(before);
  });

  test("a press that barely moves selects without dragging", async () => {
    load();
    const hat = ofType("canvas_draw")[0];
    const before = { x: hat.x, y: hat.y };
    dragTo(screen.getByText("draw"), [10, 10], [11, 11]);
    expect({ x: hat.x, y: hat.y }).toEqual(before);
    expect(selectedBlock()).toBe(hat);
  });

  test("dragging a block out over the toolbox deletes it", async () => {
    load();
    dragTo(screen.getByText("circle at x"), [10, 10], [-20, 10]);
    expect(ofType("shape_circle")).toHaveLength(0);
    expect(ofType("repeat_grid")).toHaveLength(1);
    expect(getEditorState().selectedId).toBeNull();
  });

  test("dragging a block from the flyout onto an empty canvas adds it", async () => {
    load({ blocks: { languageVersion: 0, blocks: [] } });
    await userEvent.click(screen.getByRole("button", { name: "Shapes" }));
    const flyoutBlock = screen.getAllByText("circle at x")[0];
    dragTo(flyoutBlock, [10, 10], [200, 120]);
    expect(ws.getTopBlocks().map((b) => b.type)).toEqual(["shape_circle"]);
    expect(getEditorState().openCategory).toBeNull();
    ws.undo();
    expect(ws.getTopBlocks()).toHaveLength(0);
  });
});
