import { registerDialog } from "../app/registry";
import { modKey, registerCommands } from "../app/commands";
import { setBlocksUi, useBlocksUi } from "../blocks/workspace";
import { actions, getState } from "../state/store";
import { Dialog, Toggle } from "../ui/controls";
import "./settings.css";

export function openSettings() {
  const { dialog, welcomeOpen } = getState();
  if (!dialog && !welcomeOpen) actions.openDialog("settings");
}

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const showInfo = useBlocksUi((u) => u.showInfo);
  return (
    <Dialog title="Settings" onClose={onClose} width={420}>
      <div className="setting">
        <div>
          <p>Show block info</p>
          <p className="setting-hint">Select a block to see what it does and where to learn more.</p>
        </div>
        <Toggle label="Show block info" checked={showInfo} autoFocus onChange={(v) => setBlocksUi({ showInfo: v })} />
      </div>
    </Dialog>
  );
}

registerDialog("settings", SettingsDialog);

registerCommands("settings", () => [
  { id: "settings", title: "Settings", group: "Tendril", shortcut: `${modKey},`, keywords: "preferences options", run: openSettings },
]);
