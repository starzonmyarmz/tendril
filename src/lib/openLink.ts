import { openUrl } from "@tauri-apps/plugin-opener";
import { inTauri } from "./backend";

/** Opens a website in the system browser (or a new tab outside the desktop app). */
export function openLink(url: string) {
  if (inTauri) void openUrl(url);
  else window.open(url, "_blank", "noopener");
}
