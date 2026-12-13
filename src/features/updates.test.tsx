import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { allCommands } from "../app/commands";
import { dialogs } from "../app/registry";
import { getState, setState } from "../state/store";
import { checkForUpdates, setAutoCheck } from "./updates";

const env = vi.hoisted(() => ({ tauri: true }));

vi.mock("../lib/backend", () => ({
  get inTauri() {
    return env.tauri;
  },
  backend: {},
}));
vi.mock("@tauri-apps/plugin-updater", () => ({ check: vi.fn() }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: vi.fn() }));

const mockedCheck = vi.mocked(check);
const onClose = vi.fn();
const HOUR_MS = 60 * 60 * 1000;

function makeUpdate(version = "0.3.0") {
  return { version, currentVersion: "0.2.0", downloadAndInstall: vi.fn(async () => {}) } as unknown as Update & {
    downloadAndInstall: ReturnType<typeof vi.fn>;
  };
}

function openDialog(update: Update) {
  const UpdateDialog = dialogs.update;
  return render(<UpdateDialog onClose={onClose} props={{ update }} />);
}

beforeEach(() => {
  env.tauri = true;
  localStorage.clear();
  setAutoCheck(true);
  onClose.mockClear();
  mockedCheck.mockReset().mockResolvedValue(null);
  vi.mocked(relaunch).mockReset().mockResolvedValue(undefined);
  setState({ toasts: [], dialog: null, dialogProps: {}, welcomeOpen: false });
});

describe("checking at launch", () => {
  test("offers a new version", async () => {
    const update = makeUpdate();
    mockedCheck.mockResolvedValue(update);
    await checkForUpdates({ quiet: true });
    expect(getState()).toMatchObject({ dialog: "update", dialogProps: { update } });
  });

  test("checks at most once a day", async () => {
    await checkForUpdates({ quiet: true });
    await checkForUpdates({ quiet: true });
    expect(mockedCheck).toHaveBeenCalledOnce();

    localStorage.setItem("tendril.lastUpdateCheck", String(Date.now() - 25 * HOUR_MS));
    await checkForUpdates({ quiet: true });
    expect(mockedCheck).toHaveBeenCalledTimes(2);
  });

  test("doesn't check when that's turned off in Settings", async () => {
    setAutoCheck(false);
    await checkForUpdates({ quiet: true });
    expect(mockedCheck).not.toHaveBeenCalled();
  });

  test("stays silent when up to date, offline, or the version was turned down", async () => {
    await checkForUpdates({ quiet: true });

    localStorage.clear();
    mockedCheck.mockRejectedValueOnce(new Error("offline"));
    await checkForUpdates({ quiet: true });

    localStorage.clear();
    localStorage.setItem("tendril.dismissedUpdate", "0.3.0");
    mockedCheck.mockResolvedValue(makeUpdate("0.3.0"));
    await checkForUpdates({ quiet: true });

    expect(getState()).toMatchObject({ toasts: [], dialog: null });
  });

  test.each([
    ["a dialog", { dialog: "export" }],
    ["the welcome screen", { welcomeOpen: true }],
  ])("waits for the next launch while %s is open", async (_, open) => {
    setState(open);
    mockedCheck.mockResolvedValue(makeUpdate());
    await checkForUpdates({ quiet: true });
    expect(getState()).toMatchObject(open);
    expect(localStorage.getItem("tendril.lastUpdateCheck")).toBeNull();
  });

  test("offers a newer version than the one turned down", async () => {
    localStorage.setItem("tendril.dismissedUpdate", "0.3.0");
    mockedCheck.mockResolvedValue(makeUpdate("0.4.0"));
    await checkForUpdates({ quiet: true });
    expect(getState().dialog).toBe("update");
  });
});

describe("Check for updates command", () => {
  function run() {
    return allCommands().find((c) => c.id === "check-for-updates")!.run();
  }

  test("says when Tendril is up to date", async () => {
    await run();
    expect(getState().toasts.map((t) => t.message)).toEqual(["Tendril is up to date"]);
  });

  test("works with automatic checks turned off", async () => {
    setAutoCheck(false);
    await run();
    expect(mockedCheck).toHaveBeenCalledOnce();
  });

  test("offers a version that was turned down at launch", async () => {
    localStorage.setItem("tendril.lastUpdateCheck", String(Date.now()));
    localStorage.setItem("tendril.dismissedUpdate", "0.3.0");
    mockedCheck.mockResolvedValue(makeUpdate("0.3.0"));
    await run();
    expect(getState().dialog).toBe("update");
  });

  test("reports a failed check", async () => {
    mockedCheck.mockRejectedValue(new Error("offline"));
    await run();
    expect(getState().toasts).toEqual([expect.objectContaining({ message: "Couldn’t check for updates: offline", tone: "error" })]);
  });

  test("isn't offered in the browser", () => {
    env.tauri = false;
    expect(allCommands().find((c) => c.id === "check-for-updates")).toBeUndefined();
  });
});

describe("update dialog", () => {
  test("names both versions", () => {
    openDialog(makeUpdate());
    expect(screen.getByRole("dialog", { name: "Update available" })).toBeInTheDocument();
    expect(screen.getByText("Tendril 0.3.0 is ready to install. You have 0.2.0. Tendril restarts when it’s done.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Install and restart" })).toHaveFocus();
  });

  test("Install and restart installs the update and relaunches", async () => {
    const update = makeUpdate();
    openDialog(update);
    await userEvent.click(screen.getByRole("button", { name: "Install and restart" }));
    expect(update.downloadAndInstall).toHaveBeenCalledOnce();
    expect(relaunch).toHaveBeenCalledOnce();
  });

  test("can't be dismissed while installing", async () => {
    const update = makeUpdate();
    update.downloadAndInstall.mockReturnValue(new Promise(() => {}));
    openDialog(update);
    await userEvent.click(screen.getByRole("button", { name: "Install and restart" }));
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(localStorage.getItem("tendril.dismissedUpdate")).toBeNull();
  });

  test("a failed install reports the error and lets you try again", async () => {
    const update = makeUpdate();
    update.downloadAndInstall.mockRejectedValueOnce(new Error("signature mismatch"));
    openDialog(update);
    await userEvent.click(screen.getByRole("button", { name: "Install and restart" }));
    expect(getState().toasts).toEqual([expect.objectContaining({ message: "Couldn’t install the update: signature mismatch", tone: "error" })]);
    expect(relaunch).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Install and restart" })).toBeEnabled();
  });

  test("Later closes and stops offering this version at launch", async () => {
    openDialog(makeUpdate("0.3.0"));
    await userEvent.click(screen.getByRole("button", { name: "Later" }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(localStorage.getItem("tendril.dismissedUpdate")).toBe("0.3.0");
  });
});
