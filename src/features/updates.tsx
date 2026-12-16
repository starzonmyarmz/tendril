import { useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { registerDialog } from "../app/registry";
import { registerCommands } from "../app/commands";
import { inTauri } from "../lib/backend";
import { flag, saved, savedStore, text } from "../lib/saved";
import { actions, errorMessage, getState, toast } from "../state/store";
import { Button, Dialog } from "../ui/controls";

const lastCheck = saved("tendril.lastUpdateCheck", "", text);
const dismissed = saved<string | null>("tendril.dismissedUpdate", null, text);
const autoCheck = savedStore("tendril.autoUpdateCheck", true, flag);
const DAY_MS = 24 * 60 * 60 * 1000;

export const useAutoCheck = () => autoCheck.use();

export function setAutoCheck(on: boolean) {
  autoCheck.set(on);
}

export async function checkForUpdates({ quiet }: { quiet: boolean }) {
  if (quiet && (!autoCheck.get() || busy() || Date.now() - Number(lastCheck.get()) < DAY_MS)) return;
  let update: Update | null;
  try {
    update = await check();
  } catch (e) {
    if (!quiet) toast(`Couldn’t check for updates: ${errorMessage(e)}`, "error");
    return;
  }
  if (quiet && busy()) return;
  lastCheck.set(String(Date.now()));
  if (!update) {
    if (!quiet) toast("Tendril is up to date");
    return;
  }
  if (quiet && dismissed.get() === update.version) return;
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
    dismissed.set(update.version);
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
