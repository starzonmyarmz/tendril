import { openUrl } from "@tauri-apps/plugin-opener";
import { openReference, referenceName } from "../reference/open";
import { inTauri } from "./backend";

/** Opens a website in the system browser (or a new tab outside the desktop app), and the tendril.js reference in its window. */
export function openLink(url: string) {
  const name = referenceName(url);
  if (name) openReference(name);
  else if (inTauri) void openUrl(url);
  else window.open(url, "_blank", "noopener");
}
