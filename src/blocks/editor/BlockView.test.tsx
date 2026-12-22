import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useSyncExternalStore } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { getState, setState } from "../../state/store";
import { paletteColors } from "../defs/shared";
import { Workspace, type Block, type BlockState } from "../engine/model";
import { INPUT_HINTS } from "../inputHints";
import { LEARN } from "../learn";
import { block } from "../programs";
import { ensureBlocks } from "../registry";
import { BlockCtx, type BlockContext } from "./BlockCtx";
import { BlockView } from "./BlockView";

let ws: Workspace;
const promptName = vi.fn();
const editComment = vi.fn();

function Harness({ top, ctx }: { top: Block; ctx: BlockContext }) {
  useSyncExternalStore((l) => ws.onRender(l), () => ws.version);
  return (
    <BlockCtx.Provider value={ctx}>
      <BlockView block={top} />
    </BlockCtx.Provider>
  );
}

function show(state: BlockState, opts: Partial<BlockContext> = {}) {
  ws = new Workspace();
  const top = ws.append(state);
  const ctx: BlockContext = { ws, readOnly: false, promptName, editComment, ...opts };
  render(<Harness top={top} ctx={ctx} />);
  return top;
}

beforeEach(() => {
  ensureBlocks();
  promptName.mockReset();
  editComment.mockReset();
});

describe("BlockView labels", () => {
  test.each([
    ["canvas_setup", "×", "canvas"],
    ["math_modulo", "÷", "remainder of"],
  ])("%s marks %s as a math symbol, but not its words", (type, symbol, words) => {
    show(block(type));
    expect(screen.getByText(symbol)).toHaveClass("is-symbol");
    expect(screen.getByText(words)).not.toHaveClass("is-symbol");
  });
});

describe("BlockView hints", () => {
  test("a slot's default value says what the slot is for, and a block dropped in keeps its own hint", () => {
    show(block("shape_circle", {}, { X: 10, Y: block("canvas_value", { WHICH: "cy" }) }));
    expect(screen.getByRole("textbox", { name: "circle at x" }).closest("[title]")).toHaveAttribute("title", INPUT_HINTS.shape_circle.X);
    expect(screen.getByRole("combobox", { name: "y" }).closest("[title]")).toHaveAttribute("title", LEARN.canvas_value.hint);
  });

  test("an empty slot and a variable say what they're for", () => {
    show(block("repeat_times", { VAR: "i" }));
    expect(screen.getByRole("combobox", { name: /counting with/ })).toHaveAttribute("title", INPUT_HINTS.repeat_times.VAR);
    expect(document.querySelector(".blk-slot.is-empty")).toHaveAttribute("title", INPUT_HINTS.repeat_times.TIMES);
  });
});

describe("BlockView number field", () => {
  const field = () => screen.getByRole("textbox");
  const showNumber = (n: number) => show(block("math_number", { NUM: n }));

  test("the up and down arrows change the number by 1, or 10 with Shift", async () => {
    const top = showNumber(24);
    await userEvent.type(field(), "{ArrowUp}{ArrowUp}{ArrowDown}");
    expect(top.getFieldValue("NUM")).toBe(25);
    await userEvent.type(field(), "{Shift>}{ArrowDown}{ArrowDown}{/Shift}");
    expect(top.getFieldValue("NUM")).toBe(5);
    expect(field()).toHaveValue("5");
  });

  test("a decimal steps by its last place, even across a whole number", async () => {
    const top = showNumber(0.9);
    await userEvent.type(field(), "{ArrowUp}");
    expect(top.getFieldValue("NUM")).toBe(1);
    await userEvent.type(field(), "{ArrowUp}", { skipClick: true });
    expect(top.getFieldValue("NUM")).toBe(1.1);
  });

  test("typing a whole number over a decimal steps by 1 again", async () => {
    const top = showNumber(0.5);
    await userEvent.type(field(), "{ArrowUp}");
    await userEvent.clear(field());
    await userEvent.type(field(), "3{ArrowUp}");
    expect(top.getFieldValue("NUM")).toBe(4);
  });

  test("arrows step from what's typed, and leave text that isn't a number alone", async () => {
    const top = showNumber(3);
    await userEvent.clear(field());
    await userEvent.type(field(), "50{ArrowUp}");
    expect(top.getFieldValue("NUM")).toBe(51);
    await userEvent.type(field(), "abc{ArrowUp}");
    expect(top.getFieldValue("NUM")).toBe(51);
  });

  test("holding an arrow is one undo step", async () => {
    showNumber(3);
    ws.clearUndo();
    await userEvent.type(field(), "{ArrowUp}{ArrowUp}{ArrowUp}");
    act(() => ws.undo());
    expect(field()).toHaveValue("3");
  });
});

describe("BlockView if block", () => {
  test("+ else if and + else grow the block, and the minus button shrinks it again", async () => {
    show(block("controls_if"));
    expect(screen.queryByText("else if")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "+ else if" }));
    expect(screen.getByText("else if")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "+ else" }));
    expect(screen.getByText("else")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ else" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove last branch" }));
    expect(screen.queryByText("else")).not.toBeInTheDocument();
    expect(screen.getByText("else if")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove last branch" }));
    expect(screen.queryByText("else if")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove last branch" })).not.toBeInTheDocument();
  });

  test("each branch change is one undo step", async () => {
    const top = show(block("controls_if"));
    ws.clearUndo();
    await userEvent.click(screen.getByRole("button", { name: "+ else if" }));
    expect(top.extra.elseIfCount).toBe(1);
    ws.undo();
    expect(ws.getTopBlocks()[0].extra.elseIfCount ?? 0).toBe(0);
  });

  test("read-only blocks (the flyout's) hide the branch buttons", () => {
    show(block("controls_if"), { readOnly: true });
    expect(screen.queryByRole("button", { name: "+ else if" })).not.toBeInTheDocument();
  });
});

describe("BlockView fields", () => {
  test("a checkbox field toggles between TRUE and FALSE", async () => {
    const top = show(block("shape_custom"));
    const box = screen.getByRole("checkbox");
    expect(box).toBeChecked();
    await userEvent.click(box);
    expect(top.getFieldValue("CLOSED")).toBe("FALSE");
    expect(box).not.toBeChecked();
  });

  test("read-only blocks can't be edited", () => {
    show(block("shape_custom"), { readOnly: true });
    expect(screen.getByRole("checkbox")).toBeDisabled();
  });

  test("a number field keeps what you typed until you leave it, and Escape discards it", async () => {
    const top = show(block("math_number", { NUM: 5 }));
    const input = screen.getByRole("textbox");
    await userEvent.clear(input);
    await userEvent.type(input, "12");
    expect(top.getFieldValue("NUM")).toBe(5);
    await userEvent.tab();
    expect(top.getFieldValue("NUM")).toBe(12);
    await userEvent.clear(input);
    await userEvent.type(input, "99{Escape}");
    expect(input).toHaveValue("12");
    expect(top.getFieldValue("NUM")).toBe(12);
  });

  test("confirming a word from an input method keeps a text field being edited", async () => {
    show(block("knob_color", { NAME: "ink" }));
    const input = screen.getByRole("textbox", { name: "color knob" });
    await userEvent.click(input);
    fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
    expect(input).toHaveFocus();
  });

  test("a text field the validator rejects doesn't change the block", async () => {
    const top = show(block("knob_color", { NAME: "ink" }));
    const input = screen.getByRole("textbox", { name: "color knob" });
    await userEvent.clear(input);
    await userEvent.type(input, "!!!");
    expect(top.getFieldValue("NAME")).toBe("ink");
    await userEvent.tab();
    expect(input).toHaveValue("ink");
  });

  test("a text field shows a change made elsewhere, unless it's being typed in", async () => {
    const top = show(block("knob_color", { NAME: "ink" }));
    const input = screen.getByRole("textbox", { name: "color knob" });
    const rename = (name: string) => act(() => ws.transact(() => top.setFieldValue("NAME", name)));
    rename("paper");
    expect(input).toHaveValue("paper");
    await userEvent.type(input, "!");
    rename("tint");
    expect(input).toHaveValue("paper!");
    await userEvent.tab();
    expect(input).toHaveValue("tint");
  });
});

describe("BlockView variable field", () => {
  const set = () => block("variables_set", { VAR: "a" }, { VALUE: 1 });

  test("lists the workspace's variables", () => {
    show(set());
    act(() => {
      ws.ensureVariable("b");
      ws.changed();
    });
    const select = screen.getByRole("combobox");
    expect(screen.getByRole("option", { name: "b" })).toBeInTheDocument();
    expect(select).toHaveValue("a");
  });

  test("New variable… asks for a name and uses it", async () => {
    const top = show(set());
    promptName.mockResolvedValue(" speed ");
    await userEvent.selectOptions(screen.getByRole("combobox"), "New variable…");
    expect(promptName).toHaveBeenCalledWith("New variable", "");
    await vi.waitFor(() => expect(top.getFieldValue("VAR")).toBe("speed"));
    expect(ws.variables).toContain("speed");
  });

  test("canceling the name prompt keeps the current variable", async () => {
    const top = show(set());
    promptName.mockResolvedValue(null);
    await userEvent.selectOptions(screen.getByRole("combobox"), "New variable…");
    await vi.waitFor(() => expect(promptName).toHaveBeenCalled());
    expect(top.getFieldValue("VAR")).toBe("a");
  });

  test("a blank name for a new variable keeps the current one", async () => {
    const top = show(set());
    promptName.mockResolvedValue("   ");
    await userEvent.selectOptions(screen.getByRole("combobox"), "New variable…");
    expect(promptName).toHaveBeenCalled();
    await act(async () => {});
    expect(top.getFieldValue("VAR")).toBe("a");
    expect(ws.variables).toEqual(["a"]);
  });

  test("Rename variable… renames it everywhere", async () => {
    const top = show(set());
    const other = ws.append(block("variables_get", { VAR: "a" }));
    promptName.mockResolvedValue("total");
    await userEvent.selectOptions(screen.getAllByRole("combobox")[0], "Rename variable…");
    expect(promptName).toHaveBeenCalledWith("Rename “a”", "a");
    await vi.waitFor(() => expect(top.getFieldValue("VAR")).toBe("total"));
    expect(other.getFieldValue("VAR")).toBe("total");
  });
});

describe("BlockView palette knob", () => {
  const CITRUS = ["#264653", "#2a9d8f", "#e9c46a", "#f4a261", "#e76f51"];
  const RISO = ["#ff48b0", "#0078bf", "#ffe800", "#00a95c", "#f4f2ee"];
  const knob = block("knob_palette", { NAME: "palette", ...Object.fromEntries(CITRUS.map((c, i) => [`C${i + 1}`, c])) });
  const pick = async (name: string) => {
    await userEvent.click(screen.getByRole("button", { name: "Choose a palette" }));
    await userEvent.click(screen.getByRole("menuitem", { name }));
  };

  beforeEach(() => {
    setState({
      current: { id: "sketch", path: "", files: {}, meta: { title: "Sketch", seed: 1, params: { palette: RISO } } },
      schema: { palette: { type: "palette", value: CITRUS, label: "Palette" } },
    });
  });

  test("is picked as a whole, in one undo step", async () => {
    const top = show(knob);
    ws.clearUndo();
    expect(screen.queryByLabelText("palette knob", { selector: "input[type=color]" })).not.toBeInTheDocument();
    await pick("Riso");
    expect(paletteColors(top)).toEqual(RISO);
    ws.undo();
    expect(ws.getAllBlocks().map(paletteColors)).toEqual([CITRUS]);
  });

  test("picking the block's own colors still brings them back in the panel", async () => {
    show(knob);
    await pick("Citrus");
    expect(getState().current!.meta.params).toEqual({ palette: CITRUS });
  });

  test("undoing a pick before it's saved leaves the panel as it was", async () => {
    show(knob);
    await pick("Harbor");
    ws.undo();
    expect(getState().current!.meta.params).toEqual({ palette: RISO });
  });

  test("can't be picked in the flyout", () => {
    show(knob, { readOnly: true });
    expect(screen.getByRole("button", { name: "Choose a palette" })).toBeDisabled();
  });
});

describe("BlockView palette", () => {
  const HARBOR = ["#1d3557", "#457b9d", "#a8dadc", "#e63946", "#f1faee"];
  const RISO = ["#ff48b0", "#0078bf", "#ffe800", "#00a95c", "#f4f2ee"];
  const random = { type: "color_random_from_palette", inputs: { PALETTE: { shadow: { type: "color_palette" } } } };
  const palette = () => ws.getAllBlocks().find((b) => b.type === "color_random_from_palette")!.slots.get("PALETTE")!.shadow!;

  test("is picked as a whole, in one undo step", async () => {
    show(random);
    ws.clearUndo();
    expect(screen.queryByLabelText("palette", { selector: "input[type=color]" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Choose a palette" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Riso" }));
    expect(paletteColors(palette())).toEqual(RISO);
    ws.undo();
    expect(paletteColors(palette())).toEqual(HARBOR);
  });

  test("can't be picked in the flyout", () => {
    show(random, { readOnly: true });
    expect(screen.getByRole("button", { name: "Choose a palette" })).toBeDisabled();
  });
});

describe("BlockView comments", () => {
  test("a commented block shows a button that edits the comment", async () => {
    const top = show(block("color_no_stroke"));
    expect(screen.queryByRole("button", { name: "Edit comment" })).not.toBeInTheDocument();
    act(() =>
      ws.transact(() => {
        top.comment = "hello";
        ws.changed();
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Edit comment" }));
    expect(editComment).toHaveBeenCalledWith(top);
  });
});

describe("BlockView nesting", () => {
  test("shows blocks plugged into inputs and statement mouths", () => {
    show(block("repeat_grid", {}, { COLS: 3, ROWS: 4, DO: [block("color_no_stroke")] }));
    expect(screen.getByRole("group", { name: "no outline" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "grid of" })).toHaveValue("3");
    expect(screen.getByRole("textbox", { name: "columns and" })).toHaveValue("4");
  });

  test("a lone number takes its name from the slot it sits in", () => {
    show(block("shape_circle", {}, { X: 10, Y: 20, SIZE: 30 }));
    expect(screen.getByRole("group", { name: "circle at x y size" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "circle at x" })).toHaveValue("10");
    expect(screen.getByRole("textbox", { name: "y" })).toHaveValue("20");
    expect(screen.getByRole("textbox", { name: "size" })).toHaveValue("30");
  });

  test("a number block on its own can be focused and is named for what it holds", () => {
    show(block("math_number", { NUM: 5 }));
    expect(screen.getByRole("group", { name: "number" })).toHaveAttribute("tabindex", "0");
  });

  test("a number block placed in a slot is named after the slot", () => {
    show(block("shape_circle", {}, { X: 10, Y: 20, SIZE: block("math_number", { NUM: 30 }) }));
    expect(screen.getByRole("group", { name: "size" })).toHaveAttribute("tabindex", "0");
  });

  test("a number shadow is just its field, with no group of its own", () => {
    show(block("shape_circle", {}, { X: 10, Y: 20, SIZE: 30 }));
    expect(screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual(["circle at x y size"]);
  });
});
