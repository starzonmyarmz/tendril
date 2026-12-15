import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { getState, setState } from "../../state/store";
import { Workspace, type Block } from "../engine/model";
import { numberKnob } from "../defs/knobs";
import { hex } from "../defs/shared";
import { block as programBlock, buildWorkspaceJson, EXAMPLE_PROGRAMS } from "../programs";
import { ensureBlocks } from "../registry";
import { addBlockOfType, getEditorState, setEditorState } from "../workspace";
import { testHooks } from "./BlockView";
import { Editor } from "./Editor";

vi.mock("../../lib/backend", () => ({ inTauri: false, invoke: vi.fn(), backend: {} }));

let ws: Workspace;

function load(state: object = EXAMPLE_PROGRAMS["block-dot-grid"]()) {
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
const block = (name: string) => screen.getByRole("group", { name });
const selectBlock = (name: string) => userEvent.click(block(name));
const workspace = () => screen.getByRole("region", { name: "Block workspace" });
const GRID = "grid of columns and rows each cell at size number";
const CIRCLE = "circle at x y size";
const selectedBlock = (): Block | null => ws.getBlockById(getEditorState().selectedId ?? "");

beforeEach(() => {
  ensureBlocks();
  setEditorState({ selectedId: null, openCategory: null, highlightedIds: [], highlightedCategory: null, highlightedPick: null });
});

/** The types of the blocks redrawn while `fn` runs. */
function redrawnBy(fn: () => void) {
  const types: string[] = [];
  testHooks.onDraw = (b) => types.push(b.type);
  act(fn);
  testHooks.onDraw = null;
  return types;
}

describe("Editor redraws", () => {
  const first = (type: string) => ofType(type)[0];

  test("changing a field redraws only its block", () => {
    load();
    expect(redrawnBy(() => ws.transact(() => first("knob_color").setFieldValue("COLOR", "#ff0000")))).toEqual(["knob_color"]);
    expect(screen.getByLabelText("color knob", { selector: "input[type=color]" })).toHaveValue("#ff0000");
  });

  test("selecting a block redraws only it and the one selected before", () => {
    load();
    act(() => setEditorState({ selectedId: first("color_no_stroke").id }));
    expect(redrawnBy(() => setEditorState({ selectedId: first("shape_circle").id })).sort()).toEqual(["color_no_stroke", "shape_circle"]);
    expect(block(CIRCLE)).toHaveClass("is-selected");
    expect(block("no outline")).not.toHaveClass("is-selected");
  });

  test("undoing a change redraws only its block", () => {
    load();
    act(() => ws.transact(() => first("knob_color").setFieldValue("COLOR", "#ff0000")));
    expect(redrawnBy(() => ws.undo())).toEqual(["knob_color"]);
    expect(screen.getByLabelText("color knob", { selector: "input[type=color]" })).toHaveValue("#f4f2ee");
  });

  test("adding a block to a stack draws only the new one", () => {
    load();
    const added = redrawnBy(() => ws.transact(() => ws.attachNext(first("color_no_stroke"), ws.append({ type: "color_no_fill" }))));
    expect(new Set(added)).toEqual(new Set(["color_no_fill"]));
    expect(block("no fill")).toBeInTheDocument();
  });

  test("plugging a block into an input redraws the block around it", () => {
    load();
    act(() => ws.transact(() => ws.attachInput(first("shape_circle"), "SIZE", ws.append({ type: "math_number", fields: { NUM: 77 } }))));
    expect(within(block(CIRCLE)).getByRole("textbox", { name: "size" })).toHaveValue("77");
  });

  test("renaming a knob updates the blocks that list it", () => {
    load();
    act(() => ws.transact(() => ws.append({ type: "knob_get", fields: { NAME: "paper" } })));
    act(() => ws.transact(() => first("knob_color").setFieldValue("NAME", "wall")));
    expect(screen.getAllByRole("option", { name: "wall" })).not.toHaveLength(0);
  });

  test("renaming a variable updates the blocks that use it", () => {
    load();
    act(() => void ws.append({ type: "variables_get", fields: { VAR: "speed" } }));
    act(() => ws.renameVariable("speed", "pace"));
    expect(screen.getAllByRole("option", { name: "pace" })).not.toHaveLength(0);
    expect(screen.queryByRole("option", { name: "speed" })).not.toBeInTheDocument();
  });
});

describe("Editor workspace", () => {
  test("draws every block of the program", () => {
    load();
    expect(block("setup canvas × as")).toBeInTheDocument();
    expect(block("draw")).toBeInTheDocument();
    expect(block("no outline")).toBeInTheDocument();
    expect(block("random between and")).toBeInTheDocument();
  });

  test("lists the toolbox categories", () => {
    load();
    const toolbox = within(screen.getByRole("navigation", { name: "Blocks" }));
    for (const name of ["Canvas", "Shapes", "Color", "Repeat", "Variables", "Code"]) {
      expect(toolbox.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  test("every field is named for the label before it", () => {
    load();
    const circle = within(block(CIRCLE));
    expect(circle.getByRole("combobox", { name: "circle at x" })).toHaveValue("x");
    expect(circle.getByRole("combobox", { name: "y" })).toHaveValue("y");
    expect(screen.getByRole("textbox", { name: "random between" })).toHaveValue("0.3");
    expect(screen.getByRole("textbox", { name: "and" })).toHaveValue("0.95");
    expect(screen.getByRole("textbox", { name: "color knob" })).toHaveValue("paper");
    expect(screen.getByLabelText("color knob", { selector: "input[type=color]" })).toHaveValue("#f4f2ee");
  });

  test("a number field commits on Enter as one undoable change", async () => {
    load();
    const width = screen.getByRole("textbox", { name: "canvas" });
    await userEvent.clear(width);
    await userEvent.type(width, "500{Enter}");
    expect(ofType("canvas_setup")[0].getFieldValue("W")).toBe(500);
    ws.undo();
    expect(ofType("canvas_setup")[0].getFieldValue("W")).toBe(1080);
  });

  test("a number field rejects text and keeps its value", async () => {
    load();
    const width = screen.getByRole("textbox", { name: "canvas" });
    await userEvent.clear(width);
    await userEvent.type(width, "abc{Enter}");
    expect(ofType("canvas_setup")[0].getFieldValue("W")).toBe(1080);
  });

  test("the arrow keys keep a number within its limits", async () => {
    load();
    const width = screen.getByRole("textbox", { name: "canvas" });
    await userEvent.clear(width);
    await userEvent.type(width, "20{Shift>}{ArrowDown}{/Shift}");
    expect(ofType("canvas_setup")[0].getFieldValue("W")).toBe(16);
  });

  test("a text field updates as you type and falls back to a valid knob name", async () => {
    load();
    const name = screen.getByRole("textbox", { name: "color knob" });
    await userEvent.clear(name);
    await userEvent.type(name, "page tint");
    expect(ofType("knob_color")[0].getFieldValue("NAME")).toBe("pageTint");
  });

  test("a dropdown field changes the block's value", async () => {
    load();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "as" }), "an animation");
    expect(ofType("canvas_setup")[0].getFieldValue("MODE")).toBe("animated");
  });

  test("a color field changes the block's value", () => {
    load();
    fireEvent.change(screen.getByLabelText("color knob", { selector: "input[type=color]" }), { target: { value: "#112233" } });
    expect(ofType("knob_color")[0].getFieldValue("COLOR")).toBe("#112233");
  });

  test("a variable dropdown switches to another variable", async () => {
    load();
    const get = ofType("variables_get")[0];
    expect(get.getFieldValue("VAR")).toBe("x");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "circle at x" }), "cell");
    expect(ofType("variables_get").map((b) => b.getFieldValue("VAR"))).toContain("cell");
  });
});

describe("Editor keyboard", () => {
  test("clicking a block selects it and clicking empty canvas clears the selection", async () => {
    load();
    await selectBlock("no outline");
    expect(selectedBlock()?.type).toBe("color_no_stroke");
    await userEvent.click(workspace());
    expect(getEditorState().selectedId).toBeNull();
  });

  test("Delete removes the selected block and closes the gap in its stack", async () => {
    load();
    await selectBlock("no outline");
    await userEvent.keyboard("{Delete}");
    expect(drawStack()).toEqual(["canvas_background", "repeat_grid"]);
    expect(getEditorState().selectedId).toBeNull();
    expect(screen.queryByRole("group", { name: "no outline" })).not.toBeInTheDocument();
  });

  test("Delete on a block with children takes the children too", async () => {
    load();
    await selectBlock(GRID);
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
    await userEvent.type(screen.getByRole("textbox", { name: "color knob" }), "{Backspace}");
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

  test("tabbing to a block selects it and Delete removes it, healing the stack", async () => {
    load();
    block("no outline").focus();
    expect(selectedBlock()?.type).toBe("color_no_stroke");
    await userEvent.keyboard("{Delete}");
    expect(drawStack()).toEqual(["canvas_background", "repeat_grid"]);
  });

  test("Tab moves from one block's fields to the next block and selects it", async () => {
    load();
    screen.getByRole("combobox", { name: "as" }).focus();
    await userEvent.tab();
    expect(block("draw")).toHaveFocus();
    expect(selectedBlock()?.type).toBe("canvas_draw");
  });

  test("the up and down arrows move the selected block, one undo step each, and keep it focused", async () => {
    load();
    await selectBlock("no outline");
    await userEvent.keyboard("{ArrowUp}");
    expect(drawStack()).toEqual(["color_no_stroke", "canvas_background", "repeat_grid"]);
    expect(block("no outline")).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(drawStack()).toEqual(["canvas_background", "repeat_grid"]);
    expect(ofType("repeat_grid")[0].getInputTargetBlock("DO")?.type).toBe("color_no_stroke");
    expect(block("no outline")).toHaveFocus();
    expect(selectedBlock()?.type).toBe("color_no_stroke");
    act(() => ws.undo());
    expect(drawStack()).toEqual(["canvas_background", "color_no_stroke", "repeat_grid"]);
  });

  test("the arrows leave the program alone when the selected block can't move", async () => {
    load();
    const before = ws.save();
    await selectBlock("draw");
    await userEvent.keyboard("{ArrowUp}{ArrowDown}");
    expect(ws.save()).toEqual(before);
    expect(ws.canUndo()).toBe(false);
  });

  test.each([
    ["the arrows don't move", "{ArrowUp}"],
    ["Delete doesn't delete", "{Delete}"],
    ["Backspace doesn't delete", "{Backspace}"],
    ["Ctrl+X doesn't cut", "{Control>}x{/Control}"],
    ["Ctrl+D doesn't duplicate", "{Control>}d{/Control}"],
  ])("%s the selected block from the flyout", async (_name, keys) => {
    load();
    const before = ws.save();
    await selectBlock("no outline");
    await userEvent.click(screen.getByRole("button", { name: "Shapes" }));
    act(() => screen.getByRole("button", { name: CIRCLE }).focus());
    await userEvent.keyboard(keys);
    expect(ws.save()).toEqual(before);
    expect(screen.getByRole("button", { name: CIRCLE })).toHaveFocus();
  });

  test("undo works from the flyout", async () => {
    load();
    const before = ws.save();
    await selectBlock("no outline");
    await userEvent.keyboard("{Delete}");
    await userEvent.click(screen.getByRole("button", { name: "Shapes" }));
    act(() => screen.getByRole("button", { name: CIRCLE }).focus());
    await userEvent.keyboard("{Control>}z{/Control}");
    expect(ws.save()).toEqual(before);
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

  test("Tab goes from the toolbox to the open category's blocks, before the sketch's", async () => {
    load();
    await userEvent.click(screen.getByRole("button", { name: "Shapes" }));
    const shapes = within(screen.getByRole("group", { name: "Shapes" })).getAllByRole("button");
    const toolbox = within(screen.getByRole("navigation", { name: "Blocks" })).getAllByRole("button");
    act(() => toolbox.at(-1)!.focus());
    await userEvent.tab();
    expect(shapes[0]).toHaveFocus();
  });

  test.each([
    ["a block", "Shapes", CIRCLE],
    ["New knob…", "Knobs", "New knob…"],
  ])("Escape on %s in the flyout closes it and goes back to the category", async (_name, category, item) => {
    load();
    const button = screen.getByRole("button", { name: category });
    await userEvent.click(button);
    act(() => screen.getByRole("button", { name: item }).focus());
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("group", { name: category })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  test("a hint points to the categories until one is first opened", async () => {
    localStorage.removeItem("tendril.toolboxOpened");
    const { unmount } = load();
    const hint = "Click a category to see its blocks.";
    expect(screen.getByText(hint)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Shapes" }));
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
    unmount();
    load();
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
  });

  test("an empty block mouth invites a drop on the workspace but not in the flyout", async () => {
    load(buildWorkspaceJson({ mode: "still", draw: [] }));
    expect(within(block("draw")).getByText("Drop blocks here")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Repeat" }));
    const flyoutRepeat = screen.getAllByRole("button", { name: /^repeat/ })[0];
    expect(within(flyoutRepeat).queryByText("Drop blocks here")).not.toBeInTheDocument();
  });

  test("outlines the block a lesson points at, told apart by its fields", async () => {
    load();
    act(() => {
      ws.ensureVariable("n");
      ws.ensureVariable("row");
      ws.changed();
      setEditorState({ highlightedPick: { type: "variables_get", fields: { VAR: "n" } } });
    });
    const outlined = (category: string) =>
      within(screen.getByRole("group", { name: category }))
        .getAllByRole("button")
        .filter((b) => b.classList.contains("is-highlighted"));
    await userEvent.click(screen.getByRole("button", { name: "Variables" }));
    expect(outlined("Variables")).toHaveLength(1);
    expect(within(outlined("Variables")[0]).getByDisplayValue("n")).toBeInTheDocument();
    act(() => setEditorState({ highlightedPick: { type: "shape_circle" } }));
    expect(outlined("Variables")).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Shapes" }));
    expect(outlined("Shapes")).toHaveLength(1);
    expect(outlined("Shapes")[0]).toHaveAccessibleName(CIRCLE);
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
    const item = screen.getByRole("button", { name: "setup canvas × as" });
    expect(within(item).getByRole("textbox", { name: "canvas" })).toBeDisabled();
  });

  test("a hat the program already has is marked as unavailable", async () => {
    load();
    await userEvent.click(screen.getByRole("button", { name: "Canvas" }));
    expect(screen.getByRole("button", { name: "setup canvas × as" })).toHaveAttribute("aria-disabled", "true");
  });

  test("a flyout block can be added with Enter", async () => {
    load({ blocks: { languageVersion: 0, blocks: [] } });
    await userEvent.click(screen.getByRole("button", { name: "Shapes" }));
    screen.getByRole("button", { name: CIRCLE }).focus();
    await userEvent.keyboard("{Enter}");
    expect(ws.getTopBlocks().map((b) => b.type)).toEqual(["shape_circle"]);
    expect(screen.queryByRole("button", { name: CIRCLE })).not.toBeInTheDocument();
    expect(block(CIRCLE)).toHaveFocus();
    expect(selectedBlock()?.type).toBe("shape_circle");
  });

  test("a flyout block can be added with Space and joins the end of the draw stack", async () => {
    load();
    await userEvent.click(screen.getByRole("button", { name: "Color" }));
    screen.getByRole("button", { name: "fill with" }).focus();
    await userEvent.keyboard(" ");
    expect(drawStack().at(-1)).toBe("color_fill");
  });

  test("an unavailable flyout block can be reached but not added", async () => {
    load();
    await userEvent.click(screen.getByRole("button", { name: "Canvas" }));
    const item = screen.getByRole("button", { name: "setup canvas × as" });
    act(() => item.focus());
    expect(item).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(ofType("canvas_setup")).toHaveLength(1);
  });

  test("New variable… in the Variables flyout adds a variable", async () => {
    load();
    await userEvent.click(screen.getByRole("button", { name: "Variables" }));
    await userEvent.click(screen.getByRole("button", { name: "New variable…" }));
    const dialog = screen.getByRole("dialog", { name: "New variable" });
    await userEvent.type(within(dialog).getByRole("textbox", { name: "New variable" }), "speed");
    await userEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    expect(ws.variables).toContain("speed");
  });
});

describe("Editor knobs", () => {
  const knobList = () => {
    const names: string[] = [];
    for (let b = ofType("knob_list")[0]?.getInputTargetBlock("DO") ?? null; b; b = b.getNextBlock()) names.push(`${b.type}:${b.getFieldValue("NAME")}`);
    return names;
  };
  const newKnob = async (name: string) => {
    await userEvent.click(screen.getByRole("button", { name: "New knob…" }));
    const dialog = screen.getByRole("dialog", { name: "New knob" });
    await userEvent.type(within(dialog).getByRole("textbox", { name: "New knob" }), name);
    await userEvent.click(within(dialog).getByRole("button", { name: "OK" }));
  };
  const flyout = () => within(screen.getByRole("button", { name: "New knob…" }).parentElement!);
  const program = () => ({ blocks: { languageVersion: 0, blocks: [{ type: "canvas_draw", x: 0, y: 0, inputs: { DO: { block: { type: "shape_circle" } } } }] } });

  test("New knob… adds the knobs block with a number knob in it, and the flyout lists the knob", async () => {
    load(program());
    await userEvent.click(screen.getByRole("button", { name: "Knobs" }));
    await newKnob("dot size");
    expect(knobList()).toEqual(["knob_number:dotSize"]);
    expect(flyout().getByDisplayValue("dotSize")).toBeInTheDocument();
  });

  test("outlines New knob… until there's a knob for a lesson to point at, whatever its name", async () => {
    load(buildWorkspaceJson({ draw: [programBlock("canvas_background", {}, { COLOR: programBlock("knob_color", { NAME: "paper", COLOR: "#f4f2ee" }) })] }));
    act(() => setEditorState({ highlightedPick: { type: "knob_get", not: { NAME: "paper" } } }));
    await userEvent.click(screen.getByRole("button", { name: "Knobs" }));
    const button = () => screen.getByRole("button", { name: "New knob…" });
    expect(button()).toHaveClass("is-highlighted");
    await newKnob("radius");
    expect(button()).not.toHaveClass("is-highlighted");
    const outlined = flyout().getAllByRole("button").filter((b) => b.classList.contains("is-highlighted"));
    expect(outlined).toHaveLength(1);
    expect(within(outlined[0]).getByDisplayValue("radius")).toBeInTheDocument();
  });

  test("New knob… with a name that's taken adds nothing", async () => {
    load();
    await userEvent.click(screen.getByRole("button", { name: "Knobs" }));
    await newKnob("count");
    expect(knobList().filter((k) => k.endsWith(":count"))).toHaveLength(1);
  });

  test("flyout knobs are named so they don't clash with the sketch's knobs", async () => {
    load();
    await userEvent.click(screen.getByRole("button", { name: "Knobs" }));
    const [name, value, ...others] = flyout().getAllByRole("textbox", { name: "knob" });
    expect(name).toHaveValue("size");
    expect(value).toHaveValue("80");
    expect(others).toEqual([]);
    expect(flyout().getByRole("textbox", { name: "palette knob" })).toHaveValue("palette2");
  });

  test("number knobs added by a command take the same names as the flyout's", () => {
    load(program());
    act(() => {
      for (let i = 0; i < 3; i++) addBlockOfType(ws, "knob_number");
    });
    expect(knobList()).toEqual(["knob_number:count", "knob_number:size", "knob_number:spacing"]);
  });

  test("a knob dragged from the flyout goes into the knobs block, never the draw stack", async () => {
    load(program());
    await userEvent.click(screen.getByRole("button", { name: "Knobs" }));
    const knob = screen.getByRole("button", { name: "color knob" });
    fireEvent.pointerDown(knob, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 1, clientY: 1 });
    fireEvent.pointerUp(window, { clientX: 1, clientY: 1 });
    expect(knobList()).toEqual(["knob_color:ink"]);
    expect(drawStack()).toEqual(["shape_circle"]);
  });

  describe("a palette knob dropped on a block's palette", () => {
    const warm = { type: "knob_palette", fields: { NAME: "warm" } };
    const withKnobs = (first: object) => ({
      blocks: {
        languageVersion: 0,
        blocks: [
          { type: "knob_list", x: 0, y: 0, inputs: { DO: { block: first } } },
          { type: "canvas_draw", x: 0, y: 200, inputs: { DO: { block: { type: "color_fill", inputs: { COLOR: { block: { type: "color_random_from_palette", inputs: { PALETTE: { shadow: { type: "color_palette" } } } } } } } } } },
        ],
      },
    });
    const dropOver = (el: HTMLElement) => {
      fireEvent.pointerDown(el, { button: 0, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(window, { clientX: 0, clientY: 0 });
      fireEvent.pointerUp(window, { clientX: 0, clientY: 0 });
    };
    const palette = () => ofType("color_random_from_palette")[0].getInputTargetBlock("PALETTE")!;

    test("from the flyout, goes into the knobs block and leaves its name there, in one undo step", async () => {
      load(withKnobs({ ...numberKnob("size"), next: { block: warm } }));
      await userEvent.click(screen.getByRole("button", { name: "Knobs" }));
      dropOver(flyout().getByRole("button", { name: "palette knob" }));
      expect(knobList()).toEqual(["knob_number:size", "knob_palette:warm", "knob_palette:palette"]);
      expect([palette().type, palette().getFieldValue("NAME")]).toEqual(["knob_get", "palette"]);
      act(() => ws.undo());
      expect(knobList()).toEqual(["knob_number:size", "knob_palette:warm"]);
      expect(palette().type).toBe("color_palette");
    });

    test.each([
      ["first", { ...warm, next: { block: numberKnob("size") } }],
      ["in the middle", { ...numberKnob("size"), next: { block: { ...warm, next: { block: numberKnob("count") } } } }],
      ["last", { ...numberKnob("size"), next: { block: warm } }],
    ])("from the knobs block, where it was %s, stays in its place", (_where, first) => {
      load(withKnobs(first));
      const before = knobList();
      dropOver(block("palette knob"));
      expect(knobList()).toEqual(before);
      expect([palette().type, palette().getFieldValue("NAME")]).toEqual(["knob_get", "warm"]);
    });
  });

  test("a number knob isn't dropped on a palette or on another knob's numbers", async () => {
    load({ blocks: { languageVersion: 0, blocks: [{ type: "knob_list", x: 0, y: 0, inputs: { DO: { block: numberKnob("size") } } }, { type: "color_random_from_palette", x: 0, y: 200, inputs: { PALETTE: { shadow: { type: "color_palette" } } } }] } });
    await userEvent.click(screen.getByRole("button", { name: "Knobs" }));
    const knob = flyout().getByRole("button", { name: "knob from to" });
    fireEvent.pointerDown(knob, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 0, clientY: 0 });
    fireEvent.pointerUp(window, { clientX: 0, clientY: 0 });
    expect(ofType("knob_get")).toEqual([]);
    expect([...knobList()].sort()).toEqual(["knob_number:count", "knob_number:size"]);
  });

  test("a knob's name dropdown only offers knobs of the same kind", () => {
    const knobs = [
      { type: "knob_number", fields: { NAME: "size" } },
      { type: "knob_palette", fields: { NAME: "warm" } },
      { type: "knob_palette", fields: { NAME: "cool" } },
    ];
    const list = { type: "knob_list", x: 0, y: 0, inputs: { DO: { block: { ...knobs[0], next: { block: { ...knobs[1], next: { block: knobs[2] } } } } } } };
    const draw = {
      type: "canvas_draw",
      x: 0,
      y: 200,
      inputs: { DO: { block: { type: "color_fill", inputs: { COLOR: { block: { type: "color_random_from_palette", inputs: { PALETTE: { block: { type: "knob_get", fields: { NAME: "warm" } } } } } } } } } },
    };
    load({ blocks: { languageVersion: 0, blocks: [list, draw] } });
    const picker = screen.getAllByRole("combobox").find((c) => (c as HTMLSelectElement).value === "warm")!;
    expect(within(picker).getAllByRole("option").map((o) => o.textContent)).toEqual(["warm", "cool"]);
  });

  test.each([
    ["width can be dropped on a knob's number", "Canvas", () => screen.getByDisplayValue("width").closest<HTMLElement>("[role=button]")!, ["canvas_value"]],
    ["a random number can't, since a knob is worked out before the sketch draws", "Randomness", () => screen.getByRole("button", { name: /^random between/ }), []],
  ])("%s", async (_name, category, item, dropped) => {
    load({ blocks: { languageVersion: 0, blocks: [{ type: "knob_list", x: 0, y: 0, inputs: { DO: { block: numberKnob("x") } } }] } });
    await userEvent.click(screen.getByRole("button", { name: category }));
    fireEvent.pointerDown(item(), { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 1, clientY: 1 });
    fireEvent.pointerUp(window, { clientX: 1, clientY: 1 });
    const numbers = ["VALUE", "MIN", "MAX"].map((n) => ofType("knob_number")[0].getInputTargetBlock(n)!);
    expect(numbers.filter((b) => !b.shadow).map((b) => b.type)).toEqual(dropped);
  });

  test.each([
    ["a number knob", numberKnob("shade"), "shade", ["knob_get"]],
    ["a color knob", { type: "knob_color", fields: { NAME: "ink" } }, "ink", ["knob_get"]],
    ["a palette knob, which is many colors,", { type: "knob_palette", fields: { NAME: "warm" } }, "warm", []],
  ])("%s dropped on an outline's color", async (_name, knob, name, dropped) => {
    const list = { type: "knob_list", x: 0, y: 0, inputs: { DO: { block: knob } } };
    const draw = { type: "canvas_draw", x: 0, y: 200, inputs: { DO: { block: { type: "color_stroke", inputs: { COLOR: hex("#1a1917") } } } } };
    load({ blocks: { languageVersion: 0, blocks: [list, draw] } });
    await userEvent.click(screen.getByRole("button", { name: "Knobs" }));
    const item = flyout().getAllByRole("button").find((b) => (within(b).queryByRole("combobox") as HTMLSelectElement | null)?.value === name)!;
    fireEvent.pointerDown(item, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 1, clientY: 1 });
    fireEvent.pointerUp(window, { clientX: 1, clientY: 1 });
    const color = ofType("color_stroke")[0].getInputTargetBlock("COLOR")!;
    expect(color.shadow ? [] : [color.type]).toEqual(dropped);
  });

  test.each([
    ["a switch knob can be dropped on an if", "outline", ["knob_get"]],
    ["a number knob can't", "shade", []],
  ])("%s", async (_name, name, dropped) => {
    const list = { type: "knob_list", x: 0, y: 0, inputs: { DO: { block: { type: "knob_switch", fields: { NAME: "outline" }, next: { block: numberKnob("shade") } } } } };
    const draw = { type: "canvas_draw", x: 0, y: 200, inputs: { DO: { block: { type: "controls_if" } } } };
    load({ blocks: { languageVersion: 0, blocks: [list, draw] } });
    await userEvent.click(screen.getByRole("button", { name: "Knobs" }));
    const item = flyout().getAllByRole("button").find((b) => within(b).queryAllByRole("combobox").some((c) => (c as HTMLSelectElement).value === name))!;
    fireEvent.pointerDown(item, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 1, clientY: 1 });
    fireEvent.pointerUp(window, { clientX: 1, clientY: 1 });
    const condition = ofType("controls_if")[0].getInputTargetBlock("IF0");
    expect(condition ? [condition.type] : []).toEqual(dropped);
  });

  test("a variable can be dropped on an outline's color", async () => {
    const draw = { type: "canvas_draw", x: 0, y: 0, inputs: { DO: { block: { type: "color_stroke", inputs: { COLOR: hex("#1a1917") } } } } };
    load({ blocks: { languageVersion: 0, blocks: [draw] }, variables: [{ name: "tone", id: "tone" }] });
    await userEvent.click(screen.getByRole("button", { name: "Variables" }));
    const item = screen.getAllByDisplayValue("tone").at(-1)!.closest<HTMLElement>("[role=button]")!;
    fireEvent.pointerDown(item, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 1, clientY: 1 });
    fireEvent.pointerUp(window, { clientX: 1, clientY: 1 });
    expect(ofType("color_stroke")[0].getInputTargetBlock("COLOR")?.type).toBe("variables_get");
  });

  test.each([
    ["onto another knob's number", "offset", ["jitter"]],
    ["but not onto its own", "jitter", ["offset"]],
  ])("a knob can be dropped %s", async (_name, dragged, into) => {
    const list = { type: "knob_list", x: 0, y: 0, inputs: { DO: { block: { ...numberKnob("jitter"), next: { block: numberKnob("offset") } } } } };
    load({ blocks: { languageVersion: 0, blocks: [list] } });
    await userEvent.click(screen.getByRole("button", { name: "Knobs" }));
    const item = flyout().getAllByRole("button").find((b) => (within(b).queryByRole("combobox") as HTMLSelectElement | null)?.value === dragged)!;
    fireEvent.pointerDown(item, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 1, clientY: 1 });
    fireEvent.pointerUp(window, { clientX: 1, clientY: 1 });
    expect(ofType("knob_get").map((b) => b.getSurroundParent()?.getFieldValue("NAME"))).toEqual(into);
    const [picker] = screen.getAllByRole("group", { name: "knob from to" }).flatMap((g) => within(g).queryAllByRole("combobox"));
    expect(within(picker).getAllByRole("option").map((o) => o.textContent)).toEqual([dragged]);
  });

  test("a knob's block only snaps into slots that take its kind of value", async () => {
    const list = { type: "knob_list", x: 0, y: 0, inputs: { DO: { block: { type: "knob_color", fields: { NAME: "ink" } } } } };
    const draw = {
      type: "canvas_draw",
      x: 0,
      y: 100,
      inputs: { DO: { block: { type: "shape_circle", next: { block: { type: "color_fill", inputs: { COLOR: { shadow: { type: "color_value" } } } } } } } },
    };
    load({ blocks: { languageVersion: 0, blocks: [list, draw] } });
    await userEvent.click(screen.getByRole("button", { name: "Knobs" }));
    const ink = flyout().getAllByRole("button").find((b) => (within(b).queryByRole("combobox") as HTMLSelectElement | null)?.value === "ink")!;
    fireEvent.pointerDown(ink, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 1, clientY: 1 });
    fireEvent.pointerUp(window, { clientX: 1, clientY: 1 });
    expect(ofType("shape_circle")[0].getInputTargetBlock("X")).toBeNull();
    expect(ofType("color_fill")[0].getInputTargetBlock("COLOR")?.type).toBe("knob_get");
  });
});

describe("Editor context menu", () => {
  test("a block's menu deletes it with its children and says how many go", async () => {
    load();
    fireEvent.contextMenu(block(GRID));
    const del = screen.getByRole("menuitem", { name: /^Delete \d+ blocks$/ });
    await userEvent.click(del);
    expect(ofType("repeat_grid")).toHaveLength(0);
    expect(ofType("shape_circle")).toHaveLength(0);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  test("Add comment attaches a note to the block and Remove comment takes it off", async () => {
    load();
    fireEvent.contextMenu(block("no outline"));
    await userEvent.click(screen.getByRole("menuitem", { name: "Add comment" }));
    const dialog = screen.getByRole("dialog", { name: "Add comment" });
    await userEvent.type(within(dialog).getByRole("textbox"), "keep it clean");
    await userEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    expect(ofType("color_no_stroke")[0].comment).toBe("keep it clean");
    expect(screen.getByRole("button", { name: "Edit comment" })).toBeInTheDocument();
    fireEvent.contextMenu(block("no outline"));
    await userEvent.click(screen.getByRole("menuitem", { name: "Remove comment" }));
    expect(ofType("color_no_stroke")[0].comment).toBeNull();
  });

  test("the comment prompt's text area is labeled with its title", async () => {
    load();
    fireEvent.contextMenu(block("no outline"));
    await userEvent.click(screen.getByRole("menuitem", { name: "Add comment" }));
    expect(screen.getByRole("textbox", { name: "Add comment" })).toHaveFocus();
  });

  test("canceling the comment prompt leaves the block alone", async () => {
    load();
    fireEvent.contextMenu(block("no outline"));
    await userEvent.click(screen.getByRole("menuitem", { name: "Add comment" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(ofType("color_no_stroke")[0].comment).toBeNull();
  });

  test("a block's menu names where its link goes and opens it", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    load();
    fireEvent.contextMenu(block(CIRCLE));
    expect(screen.queryByRole("menuitem", { name: "Help" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "Open the p5.js reference" }));
    expect(open).toHaveBeenCalledWith("https://p5js.org/reference/p5/circle/", "_blank", "noopener");
    open.mockRestore();
  });

  test("the canvas menu offers undo only after a change", async () => {
    load();
    const canvas = workspace();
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
  function dragTo(target: HTMLElement, from: [number, number], to: [number, number], init: object = {}) {
    fireEvent.pointerDown(target, { button: 0, clientX: from[0], clientY: from[1], ...init });
    fireEvent.pointerMove(window, { clientX: to[0], clientY: to[1] });
    fireEvent.pointerUp(window, { clientX: to[0], clientY: to[1] });
  }

  test("dragging a hat moves its stack as one undoable step", async () => {
    load();
    const hat = ofType("canvas_draw")[0];
    const before = { x: hat.x, y: hat.y };
    dragTo(block("draw"), [10, 10], [300, 200]);
    expect(hat.x).not.toBe(before.x);
    expect(hat.y).not.toBe(before.y);
    expect(ofType("repeat_grid")).toHaveLength(1);
    ws.undo();
    const restored = ofType("canvas_draw")[0];
    expect({ x: restored.x, y: restored.y }).toEqual(before);
  });

  test("dragging a block leaves the blocks after it where they were", () => {
    load();
    dragTo(block("no outline"), [10, 10], [300, 200]);
    expect(drawStack()).toEqual(["canvas_background", "repeat_grid"]);
    expect(ofType("color_no_stroke")[0]).toMatchObject({ parent: null, next: null });
    act(() => ws.undo());
    expect(drawStack()).toEqual(["canvas_background", "color_no_stroke", "repeat_grid"]);
  });

  test("dragging with Shift takes the blocks after it too", () => {
    load();
    dragTo(block("no outline"), [10, 10], [300, 200], { shiftKey: true });
    expect(drawStack()).toEqual(["canvas_background"]);
    expect(ofType("color_no_stroke")[0].next?.type).toBe("repeat_grid");
  });

  test("dragging with Option drags a copy, as one undoable step", () => {
    load();
    const original = ofType("color_no_stroke")[0];
    const before = ws.save();
    dragTo(block("no outline"), [10, 10], [300, 200], { altKey: true });
    expect(drawStack()).toEqual(["canvas_background", "color_no_stroke", "repeat_grid"]);
    expect(ofType("color_no_stroke")).toHaveLength(2);
    expect(selectedBlock()).toMatchObject({ type: "color_no_stroke", parent: null, next: null });
    expect(selectedBlock()).not.toBe(original);
    act(() => ws.undo());
    expect(ws.save()).toEqual(before);
  });

  test("dragging with Option and Shift copies the blocks after it too", () => {
    load();
    dragTo(block("no outline"), [10, 10], [300, 200], { altKey: true, shiftKey: true });
    expect(drawStack()).toEqual(["canvas_background", "color_no_stroke", "repeat_grid"]);
    expect(selectedBlock()?.next?.type).toBe("repeat_grid");
    expect(ofType("shape_circle")).toHaveLength(2);
  });

  test("dragging a value with Option leaves the original in its input", () => {
    load();
    const random = ofType("random_between")[0];
    const { parent } = random;
    dragTo(block("random between and"), [10, 10], [300, 200], { altKey: true });
    expect(random.parent).toBe(parent);
    expect(ofType("random_between")).toHaveLength(2);
  });

  test("dragging knobs with Option gives the copies names of their own", () => {
    const list = { type: "knob_list", x: 0, y: 0, inputs: { DO: { block: { type: "knob_number", fields: { NAME: "size" }, next: { block: { type: "knob_color", fields: { NAME: "ink" } } } } } } };
    load({ blocks: { languageVersion: 0, blocks: [list] } });
    dragTo(block("knob from to"), [10, 10], [300, 200], { altKey: true, shiftKey: true });
    const names = (type: string) => ofType(type).map((b) => b.getFieldValue("NAME"));
    expect(names("knob_number").sort()).toEqual(["size", "size2"]);
    expect(names("knob_color").sort()).toEqual(["ink", "ink2"]);
  });

  describe("a number in “pick one of”", () => {
    const picked = () => ofType("random_pick")[0].inputParts().map((p) => ofType("random_pick")[0].getInputTargetBlock(p.name)?.getFieldValue("NUM"));
    const forty = () => screen.getByDisplayValue("40").closest<HTMLElement>("[role=group]")!;
    beforeEach(() => {
      load({ blocks: { languageVersion: 0, blocks: [programBlock("random_pick", {}, { A: 0, B: 90, C: 40 })] } });
    });

    test("can be dragged out, as one undoable step", () => {
      dragTo(forty(), [10, 10], [300, 200]);
      expect(picked()).toEqual([0, 90, undefined]);
      expect(ws.getTopBlocks().map((b) => b.type)).toEqual(["random_pick", "math_number"]);
      act(() => ws.undo());
      expect(picked()).toEqual([0, 90, 40, undefined]);
      expect(ws.getTopBlocks()).toHaveLength(1);
    });

    test("can be deleted with the keyboard", async () => {
      act(() => forty().focus());
      await userEvent.keyboard("{Delete}");
      expect(picked()).toEqual([0, 90, undefined]);
      expect(ws.getTopBlocks()).toHaveLength(1);
    });
  });

  test("dragging a hat with Option moves it, since there can only be one", () => {
    load();
    const { x } = ofType("canvas_draw")[0];
    dragTo(block("draw"), [10, 10], [300, 200], { altKey: true });
    expect(ofType("canvas_draw")).toHaveLength(1);
    expect(ofType("canvas_draw")[0].x).not.toBe(x);
  });

  test("dragging a copy to the toolbox keeps the original", () => {
    load();
    const before = ws.save();
    dragTo(block("no outline"), [10, 10], [-20, 10], { altKey: true });
    expect(ws.save()).toEqual(before);
  });

  test("canceling a drag with Option adds nothing", () => {
    load();
    const before = ws.save();
    cancelDragTo(block("no outline"), [10, 10], [300, 200], { altKey: true });
    expect(ws.save()).toEqual(before);
    expect(getEditorState().selectedId).toBeNull();
  });

  test("dragging the first block off a loose stack leaves the rest in its place", () => {
    load({ blocks: { languageVersion: 0, blocks: [{ type: "color_no_stroke", x: 40, y: 60, next: { block: { type: "color_no_fill" } } }] } });
    dragTo(block("no outline"), [10, 10], [300, 300]);
    expect(ofType("color_no_fill")[0]).toMatchObject({ parent: null, x: 40, y: 60 });
    expect(ws.getTopBlocks()).toHaveLength(2);
  });

  test("dragging a block to the toolbox keeps the blocks after it", () => {
    load();
    dragTo(block("no outline"), [10, 10], [-20, 10]);
    expect(drawStack()).toEqual(["canvas_background", "repeat_grid"]);
  });

  test("a press that barely moves selects without dragging", async () => {
    load();
    const hat = ofType("canvas_draw")[0];
    const before = { x: hat.x, y: hat.y };
    dragTo(block("draw"), [10, 10], [11, 11]);
    expect({ x: hat.x, y: hat.y }).toEqual(before);
    expect(selectedBlock()).toBe(hat);
  });

  test("dragging a block out over the toolbox deletes it", async () => {
    load();
    dragTo(block(CIRCLE), [10, 10], [-20, 10]);
    expect(ofType("shape_circle")).toHaveLength(0);
    expect(ofType("repeat_grid")).toHaveLength(1);
    expect(getEditorState().selectedId).toBeNull();
  });

  function cancelDragTo(target: HTMLElement, from: [number, number], to: [number, number], init: object = {}) {
    fireEvent.pointerDown(target, { button: 0, clientX: from[0], clientY: from[1], ...init });
    fireEvent.pointerMove(window, { clientX: to[0], clientY: to[1] });
    fireEvent.pointerCancel(window);
  }

  test("a canceled drag over the toolbox puts the block back", () => {
    load();
    const before = ws.save();
    cancelDragTo(block(CIRCLE), [10, 10], [-20, 10]);
    expect(ws.save()).toEqual(before);
    expect(block(CIRCLE)).toBeInTheDocument();
    expect(ws.canUndo()).toBe(false);
  });

  test.each([
    ["mid-drag", [300, 200]],
    ["before a press becomes a drag", [11, 11]],
  ])("closing the editor %s leaves the blocks as they were", (_name, [clientX, clientY]) => {
    const { unmount } = load();
    const before = ws.save();
    const changed = vi.fn();
    fireEvent.pointerDown(block("no outline"), { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX, clientY });
    unmount();
    fireEvent.pointerMove(window, { clientX: 400, clientY: 300 });
    fireEvent.pointerUp(window, { clientX: 400, clientY: 300 });
    expect(ws.save()).toEqual(before);
    expect(ws.canUndo()).toBe(false);
    ws.addChangeListener(changed);
    ws.transact(() => ofType("knob_color")[0].setFieldValue("COLOR", "#ff0000"));
    expect(changed).toHaveBeenCalled();
    expect(ws.canUndo()).toBe(true);
  });

  test.each([
    ["with nothing else to undo", false],
    ["after an earlier change", true],
  ])("undoing mid-drag and then closing the editor %s only takes back the drag", (_name, edited) => {
    const { unmount } = load();
    if (edited) act(() => ws.transact(() => ofType("knob_color")[0].setFieldValue("COLOR", "#ff0000")));
    const before = ws.save();
    fireEvent.pointerDown(block("no outline"), { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 200 });
    fireEvent.keyDown(workspace(), { key: "z", ctrlKey: true });
    unmount();
    expect(ws.save()).toEqual(before);
    expect(ws.canUndo()).toBe(edited);
    const changed = vi.fn();
    ws.addChangeListener(changed);
    ws.transact(() => ofType("knob_color")[0].setFieldValue("COLOR", "#00ff00"));
    expect(changed).toHaveBeenCalled();
  });

  test("undo waits until the block is let go", () => {
    load();
    const before = ws.save();
    fireEvent.pointerDown(block("no outline"), { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 200 });
    fireEvent.keyDown(workspace(), { key: "z", ctrlKey: true });
    fireEvent.pointerUp(window, { clientX: 320, clientY: 220 });
    expect(drawStack()).toEqual(["canvas_background", "repeat_grid"]);
    act(() => ws.undo());
    expect(ws.save()).toEqual(before);
    expect(ws.canUndo()).toBe(false);
  });

  test("a second press during a drag doesn't start another", () => {
    load();
    const before = ws.save();
    fireEvent.pointerDown(block("no outline"), { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 200, pointerId: 1 });
    fireEvent.pointerDown(block("draw"), { button: 0, clientX: 10, clientY: 10, pointerId: 2 });
    fireEvent.pointerMove(window, { clientX: 320, clientY: 220, pointerId: 2 });
    fireEvent.pointerUp(window, { clientX: 320, clientY: 220, pointerId: 2 });
    expect(drawStack()).toEqual(["canvas_background", "repeat_grid"]);
    act(() => ws.undo());
    expect(ws.save()).toEqual(before);
    const changed = vi.fn();
    ws.addChangeListener(changed);
    act(() => ws.transact(() => ofType("knob_color")[0].setFieldValue("COLOR", "#ff0000")));
    expect(changed).toHaveBeenCalled();
  });

  test("a canceled drag puts a stack back where it started", () => {
    load();
    const stack = () => block("draw").closest<HTMLElement>("[data-stack]")!;
    const before = stack().style.transform;
    cancelDragTo(block("draw"), [10, 10], [300, 200]);
    expect(stack().style.transform).toBe(before);
    fireEvent.pointerMove(window, { clientX: 500, clientY: 500 });
    expect(stack().style.transform).toBe(before);
  });

  test("a canceled drag from the flyout adds nothing", async () => {
    load({ blocks: { languageVersion: 0, blocks: [] } });
    await userEvent.click(screen.getByRole("button", { name: "Shapes" }));
    cancelDragTo(screen.getByRole("button", { name: CIRCLE }), [10, 10], [200, 120]);
    expect(ws.getTopBlocks()).toHaveLength(0);
    expect(getEditorState().selectedId).toBeNull();
  });

  test("dragging a block from the flyout onto an empty canvas adds it", async () => {
    load({ blocks: { languageVersion: 0, blocks: [] } });
    await userEvent.click(screen.getByRole("button", { name: "Shapes" }));
    const flyoutBlock = screen.getByRole("button", { name: CIRCLE });
    dragTo(flyoutBlock, [10, 10], [200, 120]);
    expect(ws.getTopBlocks().map((b) => b.type)).toEqual(["shape_circle"]);
    expect(getEditorState().openCategory).toBeNull();
    ws.undo();
    expect(ws.getTopBlocks()).toHaveLength(0);
  });

  describe("a column onto a scale block", () => {
    const rows = [{ high: -0.4, rain: 3 }, { high: 35, rain: 0 }];
    const field = { type: "data_field", fields: { FIELD: "high" }, inputs: { ROW: { block: { type: "variables_get", fields: { VAR: { name: "row" } } } } } };
    const column = () => screen.getAllByRole("group", { name: "of" })[0];
    const from = () => ["A", "B"].map((name) => ofType("data_map")[0].getInputTargetBlock(name)!.getFieldValue("NUM"));

    beforeEach(() => {
      setState({ current: { id: "sketch", path: "", files: { "data.json": JSON.stringify(rows) }, meta: { title: "Sketch", seed: 1 } } });
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
        if (this.getAttribute("data-value")?.endsWith(":V")) return new DOMRect(400, 100, 40, 26);
        return this.matches("[data-stack]") ? new DOMRect(100, 400, 100, 30) : new DOMRect(0, 0, 0, 0);
      });
      const circle = programBlock("shape_circle", {}, { X: programBlock("data_map", {}, { V: 50, A: 0, B: 100, C: 0, D: 1080 }), Y: 0, SIZE: 9 });
      const loop = programBlock("data_each_row_numbered", { ROW: "row", I: "n" }, { DO: [circle] });
      load({ blocks: { languageVersion: 0, blocks: [loop, { ...field, x: 100, y: 400 }] } });
      return () => {
        vi.restoreAllMocks();
        setState({ current: null });
      };
    });

    test("fills in the range it scales from, as one undo step, and shows an example", () => {
      expect(screen.getByText("50 → 540")).toBeInTheDocument();
      dragTo(column(), [5, 5], [405, 105]);
      expect(ofType("data_map")[0].getInputTargetBlock("V")?.type).toBe("data_field");
      expect(from()).toEqual([-0.4, 35]);
      expect(screen.getByText("-0.4 → 0")).toBeInTheDocument();
      act(() => ws.undo());
      expect(from()).toEqual([0, 100]);
    });

    test("choosing another column fills in its range", async () => {
      dragTo(column(), [5, 5], [405, 105]);
      await userEvent.selectOptions(screen.getByRole("combobox", { name: "column" }), "rain");
      expect(from()).toEqual([0, 3]);
      expect(screen.getByText("3 → 1,080")).toBeInTheDocument();
    });
  });

  describe("dropping near another block", () => {
    const boxes: Record<string, [number, number, number, number]> = {
      canvas_draw: [400, 100, 200, 120],
      mouth: [410, 160, 180, 40],
      color_no_stroke: [100, 100, 200, 30],
      color_no_fill: [100, 400, 200, 30],
    };

    beforeEach(() => {
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
        const drawn = this.matches("[data-stack]") ? this.firstElementChild! : this;
        const type = ws.getBlockById(drawn.getAttribute("data-drag") ?? "")?.type;
        return new DOMRect(...(boxes[drawn.matches("[data-stmt]") ? "mouth" : (type ?? "")] ?? [0, 0, 0, 0]));
      });
      const loose = [{ type: "canvas_draw", x: 400, y: 100 }, { type: "color_no_stroke", x: 100, y: 100 }, { type: "color_no_fill", x: 100, y: 400 }];
      load({ blocks: { languageVersion: 0, blocks: loose } });
      return () => vi.restoreAllMocks();
    });

    const dropAt = (x: number, y: number) => dragTo(block("no fill"), [110, 410], [x + 10, y + 10]);

    test("below it adds the block after it", () => {
      dropAt(104, 135);
      expect(ofType("color_no_stroke")[0].next?.type).toBe("color_no_fill");
      expect(ws.getTopBlocks()).toHaveLength(2);
    });

    test("above it puts the block before it, where the stack was", () => {
      const { x, y } = ofType("color_no_stroke")[0];
      dropAt(104, 97);
      expect(ofType("color_no_fill")[0]).toMatchObject({ parent: null, x, y });
      expect(ofType("color_no_fill")[0].next?.type).toBe("color_no_stroke");
    });

    test("in its mouth puts the block inside it", () => {
      dropAt(412, 163);
      expect(drawStack()).toEqual(["color_no_fill"]);
    });

    test("leaves out a block that a load took away mid-drag", () => {
      fireEvent.pointerDown(block("no fill"), { button: 0, clientX: 110, clientY: 410 });
      fireEvent.pointerMove(window, { clientX: 114, clientY: 145 });
      const state = ws.save();
      state.blocks!.blocks = state.blocks!.blocks!.filter((b) => b.type !== "color_no_fill");
      act(() => ws.load(state));
      const before = ws.save();
      fireEvent.pointerUp(window, { clientX: 114, clientY: 145 });
      expect(ws.save()).toEqual(before);
    });

    test("leaves the block alone when its target was taken away mid-drag", () => {
      fireEvent.pointerDown(block("no fill"), { button: 0, clientX: 110, clientY: 410 });
      fireEvent.pointerMove(window, { clientX: 114, clientY: 145 });
      const state = ws.save();
      state.blocks!.blocks = state.blocks!.blocks!.filter((b) => b.type !== "color_no_stroke");
      act(() => ws.load(state));
      fireEvent.pointerUp(window, { clientX: 114, clientY: 145 });
      expect(ofType("color_no_fill")).toHaveLength(1);
      expect(ofType("color_no_stroke")).toHaveLength(0);
    });

    test("out of reach leaves the block loose", () => {
      dropAt(104, 300);
      expect(ws.getTopBlocks()).toHaveLength(3);
    });
  });

  test("scrolling mid-drag keeps the block under the pointer", () => {
    load();
    const stack = () => block("no outline").closest<HTMLElement>("[data-stack]")!.style.transform;
    fireEvent.pointerDown(block("no outline"), { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 200 });
    const [x, y] = stack().match(/-?\d+/g)!.map(Number);
    fireEvent.wheel(workspace(), { deltaX: 0, deltaY: 40 });
    expect(stack()).toBe(`translate(${x}px, ${y + 40}px)`);
    fireEvent.pointerUp(window, { clientX: 300, clientY: 200 });
  });
});

describe("Editor canvas", () => {
  const loadBlocks = (...blocks: object[]) => load({ blocks: { languageVersion: 0, blocks } });
  const zoom = () => Number(workspace().style.getPropertyValue("--zoom"));
  const offset = () => ["--grid-x", "--grid-y"].map((p) => workspace().style.getPropertyValue(p));

  test("the wheel pans", () => {
    loadBlocks({ type: "color_no_stroke", x: 0, y: 0 });
    expect(offset()).toEqual(["24px", "24px"]);
    fireEvent.wheel(workspace(), { deltaX: 10, deltaY: -30 });
    expect(offset()).toEqual(["14px", "54px"]);
    expect(zoom()).toBe(1);
  });

  test("the wheel with Ctrl zooms around the pointer, within limits", () => {
    loadBlocks({ type: "color_no_stroke", x: 0, y: 0 });
    const wheel = (deltaY: number) => fireEvent(workspace(), Object.assign(new WheelEvent("wheel", { deltaY }), { ctrlKey: true, clientX: 24, clientY: 124 }));
    wheel(-20);
    expect(zoom()).toBe(1.22);
    expect(offset()).toEqual(["24px", "2px"]);
    wheel(-1000);
    expect(zoom()).toBe(2);
    wheel(1000);
    expect(zoom()).toBe(0.35);
  });

  test("a pinch zooms from where it started", () => {
    loadBlocks({ type: "color_no_stroke", x: 0, y: 0 });
    const gesture = (type: string, scale: number) => fireEvent(workspace(), Object.assign(new Event(type), { scale, clientX: 24, clientY: 24 }));
    gesture("gesturestart", 1);
    gesture("gesturechange", 1.2);
    gesture("gesturechange", 1.5);
    expect(zoom()).toBe(1.5);
    expect(offset()).toEqual(["24px", "24px"]);
  });

  test("Clean up blocks lines the stacks up in a column, as one undoable step", async () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(50);
    loadBlocks({ type: "color_no_stroke", x: 70, y: 10 }, { type: "color_no_fill", x: 300, y: 20 });
    fireEvent.contextMenu(workspace());
    await userEvent.click(screen.getByRole("menuitem", { name: "Clean up blocks" }));
    const places = () => ws.getTopBlocks().map(({ x, y }) => [x, y]);
    expect(places()).toEqual([[0, 0], [0, 82]]);
    act(() => ws.undo());
    expect(places()).toEqual([[70, 10], [300, 20]]);
    vi.restoreAllMocks();
  });

  test("pasting with nothing selected puts the block near the top left of what's visible", async () => {
    loadBlocks({ type: "color_no_stroke", x: 0, y: 0 });
    await selectBlock("no outline");
    await userEvent.keyboard("{Control>}c{/Control}{Escape}");
    fireEvent.wheel(workspace(), { deltaX: 100, deltaY: 200 });
    await userEvent.keyboard("{Control>}v{/Control}");
    expect(selectedBlock()).toMatchObject({ type: "color_no_stroke", x: 124, y: 224 });
  });
});

describe("Editor data columns", () => {
  const attach = (rows: object[] | null) =>
    setState({ current: { id: "sketch", path: "", files: rows ? { "data.json": JSON.stringify(rows) } : {}, meta: { title: "Sketch", seed: 1 } } });
  const program = (field: string) =>
    buildWorkspaceJson({ mode: "still", draw: [programBlock("shape_circle", {}, { X: programBlock("data_field", { FIELD: field }, { ROW: programBlock("variables_get", { VAR: "row" }) }) })] });

  afterEach(() => setState({ current: null, dialog: null }));

  test("offers the data's columns, and reads the one chosen", async () => {
    attach([{ high: 4, low: 1 }]);
    load(program("high"));
    const column = screen.getByRole("combobox", { name: "column" });
    expect(within(column).getAllByRole("option").map((o) => o.textContent)).toEqual(["high", "low"]);
    expect(column).toBeValid();
    await userEvent.selectOptions(column, "low");
    expect(ofType("data_field")[0].getFieldValue("FIELD")).toBe("low");
  });

  test("says when the column isn't in the data, until the data has it", () => {
    attach([{ high: 4 }]);
    load(program("hihg"));
    const column = screen.getByRole("combobox", { name: "column" });
    expect(column).toHaveDisplayValue("hihg (not in the data)");
    expect(column).toBeInvalid();
    act(() => attach([{ hihg: 4 }]));
    expect(column).toHaveDisplayValue("hihg");
    expect(column).toBeValid();
  });

  test("asks for a column when its name was cleared", () => {
    attach([{ high: 4 }]);
    load(program(""));
    const column = screen.getByRole("combobox", { name: "column" });
    expect(column).toHaveDisplayValue("Choose a column");
    expect(column).toBeInvalid();
  });

  test("without data, the name is typed", () => {
    attach(null);
    load(program("value"));
    expect(screen.getByRole("textbox", { name: "column" })).toHaveValue("value");
  });

  test("the Data flyout offers to add a data source until the sketch has one", async () => {
    attach(null);
    load();
    await userEvent.click(screen.getByRole("button", { name: "Data" }));
    await userEvent.click(screen.getByRole("button", { name: "Add data source…" }));
    expect(getState().dialog).toBe("data");
    act(() => attach([{ high: 4 }]));
    expect(screen.queryByRole("button", { name: "Add data source…" })).not.toBeInTheDocument();
  });

  test("a data block from the toolbox starts on a column of the data", async () => {
    attach([{ city: "Oslo", visits: 3 }]);
    load();
    await userEvent.click(screen.getByRole("button", { name: "Data" }));
    const [field] = within(screen.getByRole("group", { name: "Data" })).getAllByRole("button", { name: "of" });
    field.focus();
    await userEvent.keyboard("{Enter}");
    expect(ofType("data_field")[0].getFieldValue("FIELD")).toBe("visits");
  });
});
