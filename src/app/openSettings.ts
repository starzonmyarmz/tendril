import { actions, getState } from "../state/store";

export function openSettings() {
  const { dialog, welcomeOpen } = getState();
  if (!dialog && !welcomeOpen) actions.openDialog("settings");
}
