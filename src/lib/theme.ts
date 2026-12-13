import { createStore } from "../state/createStore";
import { inTauri, invoke } from "./backend";

export type Theme = "system" | "light" | "dark";

const theme = createStore<Theme>("system");

if (inTauri) {
  invoke<Theme | null>("saved_theme")
    .then((saved) => theme.set(saved ?? "system"))
    .catch(() => undefined);
}

export const useTheme = () => theme.use();

/** Changes every window, title bars included, through the native theme that `prefers-color-scheme` follows. */
export async function setTheme(next: Theme) {
  theme.set(next);
  await invoke("set_theme", { theme: next === "system" ? null : next });
}
