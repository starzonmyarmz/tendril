import { act, fireEvent, render, screen } from "@testing-library/react";
import { EditorView } from "@codemirror/view";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { describeRows } from "../data/schema";
import { getState } from "../state/store";
import type { CompileResult } from "./generator";
import { CodePanel } from "./CodePanel";

const env = vi.hoisted(() => ({ tauri: false, editors: [] as Array<{ id: string; name: string }> }));

vi.mock("../lib/backend", () => ({
  get inTauri() {
    return env.tauri;
  },
  invoke: vi.fn(),
  backend: {},
}));
vi.mock("../export", () => ({ revealCurrentSketch: vi.fn() }));
vi.mock("../export/editors", () => ({ usePreferredEditor: () => env.editors[0], openInEditor: vi.fn() }));

const { revealCurrentSketch } = await import("../export");
const { openInEditor } = await import("../export/editors");

const code = ["const P = knobs({", "  size: range(1, 9),", "});", "", "function draw() {", "  circle(1, 2, P.size);", "  wobble();", "}", ""].join("\n");

const lineMap: CompileResult["lines"] = {
  knob: [[1, 1]],
  draw: [[4, 7]],
  circle: [[5, 5]],
  wobble: [[6, 6]],
};

function show(props: Partial<Parameters<typeof CodePanel>[0]> = {}) {
  const handlers = { onPickBlock: vi.fn(), onCommit: vi.fn(), onUndo: vi.fn() };
  render(
    <CodePanel
      code={code}
      lineMap={lineMap}
      codeBlockIds={new Set(["wobble"])}
      error={null}
      revealError={false}
      onErrorRevealed={vi.fn()}
      readOnly={false}
      litIds={[]}
      data={null}
      openPanel="code"
      onOpenPanel={vi.fn()}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

const editor = () => EditorView.findFromDOM(screen.getByRole("textbox", { name: "sketch.js" }))!;
const lineEl = (text: string) => screen.getByText((_, el) => !!el?.classList.contains("cm-line") && el.textContent?.trim() === text);

function clickLine(line: number) {
  const view = editor();
  act(() => view.dispatch({ selection: { anchor: view.state.doc.line(line + 1).from }, userEvent: "select.pointer" }));
}

function type(text: string) {
  const view = editor();
  act(() => view.dispatch({ changes: { from: view.state.doc.length, insert: text }, userEvent: "input.type" }));
}

function pressUndo(extra: { shiftKey?: boolean } = {}) {
  const mod = /Mac/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true };
  fireEvent.keyDown(editor().contentDOM, { key: extra.shiftKey ? "Z" : "z", keyCode: 90, ...mod, ...extra });
}

beforeEach(() => {
  env.tauri = false;
  env.editors = [];
  vi.mocked(revealCurrentSketch).mockClear();
  vi.mocked(openInEditor).mockClear();
});

describe("CodePanel", () => {
  test("shows sketch.js in an editor", () => {
    show();
    expect(screen.getByRole("region", { name: "Code" })).toHaveTextContent("circle(1, 2, P.size);");
    expect(editor().state.doc.toString()).toBe(code);
    expect(screen.getByText("sketch.js", { selector: ".mono" })).toBeInTheDocument();
  });

  test("clicking a line picks the innermost block that made it", () => {
    const { onPickBlock } = show();
    clickLine(5);
    expect(onPickBlock).toHaveBeenLastCalledWith("circle");
    clickLine(4);
    expect(onPickBlock).toHaveBeenLastCalledWith("draw");
    clickLine(1);
    expect(onPickBlock).toHaveBeenLastCalledWith("knob");
  });

  test("clicking a line no block made does nothing", () => {
    const { onPickBlock } = show();
    clickLine(0);
    expect(onPickBlock).not.toHaveBeenCalled();
  });

  test("lights the lines of the lit blocks", () => {
    show({ litIds: ["circle"] });
    expect(lineEl("circle(1, 2, P.size);")).toHaveClass("is-lit");
    expect(lineEl("function draw() {")).not.toHaveClass("is-lit");
  });

  test("tints lines that show as code blocks and counts them", () => {
    show();
    expect(lineEl("wobble();")).toHaveClass("is-code-block");
    expect(lineEl("wobble();")).toHaveAttribute("title", "No block matches this, so you edit it as text. It still runs.");
    expect(screen.getByText("1 part has no matching block, so you edit it as text. It still runs.")).toBeInTheDocument();
  });

  test("counts code blocks on separate lines as separate parts", () => {
    show({ codeBlockIds: new Set(["wobble", "knob"]) });
    expect(screen.getByText("2 parts have no matching block, so you edit them as text. They still run.")).toBeInTheDocument();
  });

  test("the bar names an error and the editor shows where it is", () => {
    show({ error: { line: 6, column: 3, from: 70, to: 76, message: "Unexpected token" }, lineMap: {} });
    expect(screen.getByText("Fix 1 error to update the blocks.")).toBeInTheDocument();
    expect(screen.getByText("Line 6: Unexpected token")).toBeInTheDocument();
    expect(document.querySelector(".code-error")).not.toBeNull();
  });

  test("typing is handed over once it pauses, not on each key", async () => {
    const { onCommit } = show();
    type("// a");
    type("b");
    expect(onCommit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onCommit).toHaveBeenCalledOnce());
    expect(onCommit).toHaveBeenCalledWith(`${code}// ab`);
  });

  test("lines stop being lit while typing", () => {
    show({ litIds: ["circle"] });
    type(" ");
    expect(document.querySelector(".is-lit")).toBeNull();
  });

  test("undo hands over unfinished typing first", () => {
    const { onCommit, onUndo } = show();
    type("x");
    pressUndo();
    expect(onCommit).toHaveBeenCalledWith(`${code}x`);
    expect(onUndo).toHaveBeenCalledWith(false);
    expect(onCommit.mock.invocationCallOrder[0]).toBeLessThan(onUndo.mock.invocationCallOrder[0]);
    pressUndo({ shiftKey: true });
    expect(onUndo).toHaveBeenLastCalledWith(true);
  });

  test("puts the cursor on the error once when asked", () => {
    const error = { line: 6, column: 3, from: 70, to: 76, message: "Unexpected token" };
    const onErrorRevealed = vi.fn();
    show({ error, lineMap: {}, revealError: true, onErrorRevealed });
    expect(editor().state.selection.main.head).toBe(70);
    expect(onErrorRevealed).toHaveBeenCalledOnce();
  });

  test("doesn't move the cursor to the error unless asked", () => {
    show({ error: { line: 6, column: 3, from: 70, to: 76, message: "Unexpected token" }, lineMap: {} });
    expect(editor().state.selection.main.head).toBe(0);
  });

  test("is read-only in a lesson", () => {
    show({ readOnly: true, codeBlockIds: new Set() });
    expect(editor().state.readOnly).toBe(true);
    expect(screen.getByText("Read-only during a lesson. Click a line to find its block.")).toBeInTheDocument();
  });

  test("has no folder or editor buttons outside the desktop app", () => {
    env.editors = [{ id: "code", name: "VS Code" }];
    show();
    expect(screen.queryByRole("button", { name: "Open folder" })).not.toBeInTheDocument();
  });

  test("the desktop app can open the folder and the user's editor", async () => {
    env.tauri = true;
    env.editors = [{ id: "code", name: "VS Code" }];
    show();
    await userEvent.click(screen.getByRole("button", { name: "Open folder" }));
    expect(revealCurrentSketch).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: "Open in VS Code" }));
    expect(openInEditor).toHaveBeenCalledWith(env.editors[0]);
  });

  test("closed, the bar only offers to show the code or add data", async () => {
    env.tauri = true;
    env.editors = [{ id: "code", name: "VS Code" }];
    const onOpenPanel = vi.fn();
    show({ openPanel: null, onOpenPanel });
    expect(screen.queryByRole("region", { name: "Code" })).not.toBeInTheDocument();
    expect(screen.queryByText("sketch.js")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open folder" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show code" }));
    expect(onOpenPanel).toHaveBeenCalledExactlyOnceWith("code");
    expect(screen.getByRole("button", { name: "Add data" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show data" })).not.toBeInTheDocument();
  });

  describe("with data", () => {
    const data = describeRows("weather.csv", [{ high: 4 }, { high: 9 }]);

    test("the bar names the file, and swaps the code for its rows", async () => {
      const onOpenPanel = vi.fn();
      show({ data, onOpenPanel });
      expect(screen.getByText("weather.csv")).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Data" })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Show data" }));
      expect(onOpenPanel).toHaveBeenCalledExactlyOnceWith("data");
    });

    test("the open rows can be hidden or changed", async () => {
      const onOpenPanel = vi.fn();
      show({ data, openPanel: "data", onOpenPanel });
      expect(screen.getByRole("region", { name: "Data" })).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Code" })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Change data…" }));
      expect(getState().dialog).toBe("data");
      await userEvent.click(screen.getByRole("button", { name: "Hide data" }));
      expect(onOpenPanel).toHaveBeenCalledExactlyOnceWith(null);
    });
  });

  describe("suggestions", () => {
    const wordy = "let x = 0;\n\nfunction draw() {\n  x = x + 2;\n  circle(x, 2, 3);\n}\n";
    const short = wordy.replace("x = x + 2", "x += 2");
    const openList = () => userEvent.click(screen.getByRole("button", { name: "1 suggestion" }));

    test("are counted in the bar and listed when asked", async () => {
      show({ code: wordy, lineMap: {} });
      expect(screen.queryByRole("list", { name: "Suggestions" })).not.toBeInTheDocument();
      await openList();
      expect(screen.getByRole("list", { name: "Suggestions" })).toHaveTextContent("This can be shorter: x += 2");
    });

    test("hand over the rewritten code", async () => {
      const { onCommit } = show({ code: wordy, lineMap: {} });
      await openList();
      await userEvent.click(screen.getByRole("button", { name: "Shorten" }));
      expect(onCommit).toHaveBeenCalledExactlyOnceWith(short);
    });

    test("never overwrite something typed since", async () => {
      const { onCommit } = show({ code: wordy, lineMap: {} });
      await openList();
      type("// new");
      fireEvent.click(screen.getByRole("button", { name: "Shorten" }));
      expect(onCommit).not.toHaveBeenCalledWith(short);
    });

    test("select the code they're about", async () => {
      show({ code: wordy, lineMap: {} });
      await openList();
      await userEvent.click(screen.getByRole("button", { name: "Line 4" }));
      const { from, to } = editor().state.selection.main;
      expect(editor().state.sliceDoc(from, to)).toBe("x = x + 2");
    });

    test("stay out of lessons, and out of code that has an error or nothing to suggest", () => {
      show({ code: wordy, lineMap: {}, readOnly: true });
      show({ code: wordy, lineMap: {}, error: { line: 1, column: 1, from: 0, to: 1, message: "Unexpected token" } });
      show();
      expect(screen.queryByRole("button", { name: /suggestion/ })).not.toBeInTheDocument();
    });
  });

  test("offers no editor button when none is installed", () => {
    env.tauri = true;
    show();
    expect(screen.getByRole("button", { name: "Open folder" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Open in / })).not.toBeInTheDocument();
  });
});
