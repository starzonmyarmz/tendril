import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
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
vi.mock("../export/editors", () => ({ useEditors: () => env.editors, openInEditor: vi.fn() }));

const { revealCurrentSketch } = await import("../export");
const { openInEditor } = await import("../export/editors");

const code = ["const P = params({", "  size: range(1, 9),", "});", "", "function draw() {", "  circle(1, 2, P.size);", "}", ""].join("\n");

const result: CompileResult = {
  code,
  knobs: ["size"],
  animated: false,
  lines: {
    knob: [[1, 1]],
    draw: [[4, 6]],
    circle: [[5, 5]],
  },
};

function show(props: Partial<Parameters<typeof CodePanel>[0]> = {}) {
  const onPickBlock = vi.fn();
  render(<CodePanel result={result} litIds={[]} onPickBlock={onPickBlock} {...props} />);
  return onPickBlock;
}

beforeEach(() => {
  env.tauri = false;
  env.editors = [];
  vi.mocked(revealCurrentSketch).mockClear();
  vi.mocked(openInEditor).mockClear();
  Element.prototype.scrollIntoView = vi.fn();
});

describe("CodePanel", () => {
  test("shows the generated code", () => {
    show();
    const panel = screen.getByRole("region", { name: "Generated code" });
    expect(panel).toHaveTextContent("function draw() {");
    expect(panel).toHaveTextContent("circle(1, 2, P.size);");
    expect(screen.getByText("sketch.js")).toBeInTheDocument();
  });

  test("clicking a line picks the innermost block that made it", async () => {
    const onPickBlock = show();
    await userEvent.click(screen.getByText("circle"));
    expect(onPickBlock).toHaveBeenLastCalledWith("circle");
    await userEvent.click(screen.getByText("draw"));
    expect(onPickBlock).toHaveBeenLastCalledWith("draw");
    await userEvent.click(screen.getByText("range"));
    expect(onPickBlock).toHaveBeenLastCalledWith("knob");
  });

  test("clicking a line no block made does nothing", async () => {
    const onPickBlock = show();
    await userEvent.click(screen.getByText("const"));
    expect(onPickBlock).not.toHaveBeenCalled();
  });

  test("scrolls the first line of a lit block into view", () => {
    show({ litIds: ["draw"] });
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledOnce();
  });

  test("doesn't scroll when nothing is lit", () => {
    show();
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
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

  test("offers no editor button when none is installed", () => {
    env.tauri = true;
    show();
    expect(screen.getByRole("button", { name: "Open folder" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Open in / })).not.toBeInTheDocument();
  });
});
