import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { invoke } from "../lib/backend";
import { setState, type AppState } from "../state/store";
import { openInEditor, setPreferredEditor, usePreferredEditor } from "./editors";

const ZED = { id: "zed", name: "Zed" };
const VSCODE = { id: "vscode", name: "VS Code" };

vi.mock("../lib/backend", () => ({
  inTauri: true,
  invoke: vi.fn(async (command: string, args?: { editor: string }) => (command === "list_editors" ? [ZED, VSCODE] : args?.editor)),
  backend: {},
}));

beforeEach(() => {
  setState({ current: { id: "waves" } as AppState["current"] });
});

describe("the preferred editor", () => {
  test("is the first one installed until you choose another", async () => {
    const { result } = renderHook(usePreferredEditor);
    await waitFor(() => expect(result.current).toEqual(ZED));
    act(() => setPreferredEditor("vscode"));
    expect(result.current).toEqual(VSCODE);
    expect(localStorage.getItem("tendril.editor")).toBe("vscode");
  });

  test("falls back when the chosen one isn't installed anymore", async () => {
    setPreferredEditor("gone");
    const { result } = renderHook(usePreferredEditor);
    await waitFor(() => expect(result.current).toEqual(ZED));
  });

  test("stays the same when you open a sketch in a different one", async () => {
    setPreferredEditor("zed");
    await openInEditor(VSCODE);
    expect(invoke).toHaveBeenCalledWith("open_in_editor", { id: "waves", editor: "vscode" });
    expect(localStorage.getItem("tendril.editor")).toBe("zed");
  });
});
