import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { allCommands } from "../app/commands";
import { dialogs } from "../app/registry";
import { getBlocksUi, setBlocksUi } from "../blocks/workspace";
import { invoke } from "../lib/backend";
import { setPreferredEditor } from "../export/editors";
import { getState, setState } from "../state/store";
import { openSettings } from "../app/openSettings";
import "./settings";

const ZED = { id: "zed", name: "Zed" };
const VSCODE = { id: "vscode", name: "VS Code" };
const env = vi.hoisted(() => ({ tauri: true, editors: [] as Array<{ id: string; name: string }> }));

vi.mock("../lib/backend", () => ({
  get inTauri() {
    return env.tauri;
  },
  invoke: vi.fn(async (command: string) => (command === "saved_theme" ? "dark" : null)),
  backend: {},
}));
vi.mock("../export/editors", () => ({
  useEditors: () => env.editors,
  usePreferredEditor: () => env.editors[0],
  setPreferredEditor: vi.fn(),
}));

function showSettings() {
  const Settings = dialogs.settings;
  render(<Settings onClose={() => {}} props={{}} />);
}

beforeEach(() => {
  env.tauri = true;
  env.editors = [];
  setBlocksUi({ showInfo: true });
  setState({ dialog: null, welcomeOpen: false, toasts: [] });
});

describe("settings", () => {
  test("the switch turns block info on and off", async () => {
    showSettings();
    const toggle = screen.getByRole("switch", { name: "Show block info" });
    expect(toggle).toBeChecked();
    await userEvent.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(getBlocksUi().showInfo).toBe(false);
    await userEvent.click(toggle);
    expect(getBlocksUi().showInfo).toBe(true);
  });

  test("the menu picks the code editor", async () => {
    env.editors = [ZED, VSCODE];
    showSettings();
    const menu = screen.getByRole("combobox", { name: "Code editor" });
    expect(menu).toHaveValue("zed");
    await userEvent.selectOptions(menu, "VS Code");
    expect(setPreferredEditor).toHaveBeenCalledWith("vscode");
  });

  test("there's no code editor menu without a choice to make", () => {
    env.editors = [ZED];
    showSettings();
    expect(screen.queryByRole("combobox", { name: "Code editor" })).not.toBeInTheDocument();
  });

  test("the theme starts as the saved one and changes when you pick another", async () => {
    showSettings();
    const dark = screen.getByRole("radio", { name: "Dark" });
    expect(dark).toBeChecked();
    expect(dark).toHaveFocus();
    await userEvent.click(screen.getByRole("radio", { name: "Light" }));
    expect(screen.getByRole("radio", { name: "Light" })).toBeChecked();
    expect(invoke).toHaveBeenLastCalledWith("set_theme", { theme: "light" });
    await userEvent.click(screen.getByRole("radio", { name: "System" }));
    expect(invoke).toHaveBeenLastCalledWith("set_theme", { theme: null });
  });

  test("says when the theme couldn't be saved", async () => {
    vi.mocked(invoke).mockRejectedValueOnce("disk full");
    showSettings();
    await userEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(getState().toasts).toEqual([expect.objectContaining({ message: "Couldn’t save the theme: disk full", tone: "error" })]);
  });

  test("the switch turns automatic update checks on and off", async () => {
    showSettings();
    const toggle = screen.getByRole("switch", { name: "Check for updates automatically" });
    expect(toggle).toBeChecked();
    await userEvent.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(localStorage.getItem("tendril.autoUpdateCheck")).toBe("0");
    await userEvent.click(toggle);
    expect(localStorage.getItem("tendril.autoUpdateCheck")).toBe("1");
  });

  test("the browser only has what works there", () => {
    env.tauri = false;
    showSettings();
    const toggle = screen.getByRole("switch", { name: "Show block info" });
    expect(screen.getAllByRole("switch")).toEqual([toggle]);
    expect(toggle).toHaveFocus();
  });

  test("the command palette opens it", () => {
    void allCommands().find((c) => c.id === "settings")!.run();
    expect(getState().dialog).toBe("settings");
  });

  test("it doesn't replace another dialog or open under the welcome screen", () => {
    setState({ dialog: "update" });
    openSettings();
    expect(getState().dialog).toBe("update");
    setState({ dialog: null, welcomeOpen: true });
    openSettings();
    expect(getState().dialog).toBeNull();
  });
});
