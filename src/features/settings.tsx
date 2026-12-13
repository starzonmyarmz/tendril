import type { ReactNode } from "react";
import { registerDialog } from "../app/registry";
import { modKey, registerCommands } from "../app/commands";
import { setBlocksUi, useBlocksUi } from "../blocks/workspace";
import { setPreferredEditor, useEditors, usePreferredEditor } from "../export/editors";
import { inTauri } from "../lib/backend";
import { setTheme, useTheme, type Theme } from "../lib/theme";
import { actions, errorMessage, getState, toast } from "../state/store";
import { Dialog, Segmented, Select, Toggle } from "../ui/controls";
import { setAutoCheck, useAutoCheck } from "./updates";
import "./settings.css";

const THEMES: { value: Theme; label: string }[] = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function pickTheme(theme: Theme) {
  setTheme(theme).catch((e) => toast(`Couldn’t save the theme: ${errorMessage(e)}`, "error"));
}

export function openSettings() {
  const { dialog, welcomeOpen } = getState();
  if (!dialog && !welcomeOpen) actions.openDialog("settings");
}

interface SettingProps {
  label: string;
  hint: string;
  children: ReactNode;
}

function Setting({ label, hint, children }: SettingProps) {
  return (
    <div className="setting">
      <div>
        <p>{label}</p>
        <p className="setting-hint">{hint}</p>
      </div>
      {children}
    </div>
  );
}

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const showInfo = useBlocksUi((u) => u.showInfo);
  const editors = useEditors();
  const editor = usePreferredEditor();
  const autoCheck = useAutoCheck();
  const theme = useTheme();
  return (
    <Dialog title="Settings" onClose={onClose} width={420}>
      <div className="settings">
        {inTauri && (
          <Setting label="Theme" hint="System matches your computer.">
            <Segmented label="Theme" value={theme} options={THEMES} autoFocus onChange={pickTheme} />
          </Setting>
        )}
        <Setting label="Show block info" hint="Select a block to see what it does and where to learn more.">
          <Toggle label="Show block info" checked={showInfo} autoFocus={!inTauri} onChange={(v) => setBlocksUi({ showInfo: v })} />
        </Setting>
        {editors.length > 1 && (
          <Setting label="Code editor" hint="The app that opens a sketch’s folder from the code panel.">
            <Select aria-label="Code editor" value={editor?.id} onChange={(e) => setPreferredEditor(e.target.value)}>
              {editors.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </Select>
          </Setting>
        )}
        {inTauri && (
          <Setting label="Check for updates automatically" hint="Once a day at most, when Tendril opens.">
            <Toggle label="Check for updates automatically" checked={autoCheck} onChange={setAutoCheck} />
          </Setting>
        )}
      </div>
    </Dialog>
  );
}

registerDialog("settings", SettingsDialog);

registerCommands("settings", () => [
  { id: "settings", title: "Settings", group: "Tendril", shortcut: `${modKey},`, keywords: "preferences options theme dark light appearance editor", run: openSettings },
]);
