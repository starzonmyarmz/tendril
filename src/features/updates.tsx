import { useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { registerDialog } from "../app/registry";
import { registerCommands } from "../app/commands";
import { inTauri } from "../lib/backend";
import { createStore } from "../state/createStore";
import { actions, errorMessage, getState, toast } from "../state/store";
import { Button, Dialog } from "../ui/controls";

const LAST_CHECK_KEY = "tendril.lastUpdateCheck";
const DISMISSED_KEY = "tendril.dismissedUpdate";
const AUTO_CHECK_KEY = "tendril.autoUpdateCheck";
const DAY_MS = 24 * 60 * 60 * 1000;

const autoCheck = createStore(localStorage.getItem(AUTO_CHECK_KEY) !== "0");

export const useAutoCheck = () => autoCheck.use();

export function setAutoCheck(on: boolean) {
  localStorage.setItem(AUTO_CHECK_KEY, on ? "1" : "0");
  autoCheck.set(on);
}

export async function checkForUpdates({ quiet }: { quiet: boolean }) {
  if (quiet && (!autoCheck.get() || busy() || Date.now() - Number(localStorage.getItem(LAST_CHECK_KEY)) < DAY_MS)) return;
  let update: Update | null;
  try {
    update = await check();
  } catch (e) {
    if (!quiet) toast(`Couldn’t check for updates: ${errorMessage(e)}`, "error");
    return;
  }
  if (quiet && busy()) return;
  localStorage.setItem(LAST_CHECK_KEY, String(Date.now()));
  if (!update) {
    if (!quiet) toast("Tendril is up to date");
    return;
  }
  if (quiet && localStorage.getItem(DISMISSED_KEY) === update.version) return;
  actions.openDialog("update", { update });
}

function busy() {
  const { dialog, welcomeOpen } = getState();
  return Boolean(dialog || welcomeOpen);
}

interface UpdateDialogProps {
  onClose: () => void;
  props: Record<string, unknown>;
}

function UpdateDialog({ onClose, props }: UpdateDialogProps) {
  const update = props.update as Update;
  const [installing, setInstalling] = useState(false);
  const later = () => {
    localStorage.setItem(DISMISSED_KEY, update.version);
    onClose();
  };
  return (
    <Dialog title="Update available" onClose={installing ? () => {} : later} width={420}>
      <div className="stack">
        <p>
          Tendril {update.version} is ready to install. You have {update.currentVersion}. Tendril restarts when it’s done.
        </p>
        <div className="dialog-actions">
          <Button onClick={later} disabled={installing}>
            Later
          </Button>
          <Button
            variant="primary"
            autoFocus
            disabled={installing}
            onClick={async () => {
              setInstalling(true);
              try {
                await update.downloadAndInstall();
                await relaunch();
              } catch (e) {
                toast(`Couldn’t install the update: ${errorMessage(e)}`, "error");
                setInstalling(false);
              }
            }}
          >
            {installing ? "Installing…" : "Install and restart"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

registerDialog("update", UpdateDialog);

registerCommands("updates", () =>
  inTauri
    ? [
        {
          id: "check-for-updates",
          title: "Check for updates",
          group: "Tendril",
          keywords: "upgrade new version",
          run: () => checkForUpdates({ quiet: false }),
        },
      ]
    : [],
);
