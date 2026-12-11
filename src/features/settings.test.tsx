import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { allCommands } from "../app/commands";
import { dialogs } from "../app/registry";
import { getBlocksUi, setBlocksUi } from "../blocks/workspace";
import { getState, setState } from "../state/store";
import { openSettings } from "./settings";

vi.mock("../lib/backend", () => ({ inTauri: false, invoke: vi.fn(), backend: {} }));

beforeEach(() => {
  setBlocksUi({ showInfo: true });
  setState({ dialog: null, welcomeOpen: false });
});

describe("settings", () => {
  test("the switch turns block info on and off", async () => {
    const Settings = dialogs.settings;
    render(<Settings onClose={() => {}} props={{}} />);
    const toggle = screen.getByRole("switch", { name: "Show block info" });
    expect(toggle).toHaveFocus();
    expect(toggle).toBeChecked();
    await userEvent.click(toggle);
    expect(toggle).not.toBeChecked();
    expect(getBlocksUi().showInfo).toBe(false);
    await userEvent.click(toggle);
    expect(getBlocksUi().showInfo).toBe(true);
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
