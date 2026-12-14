import { createStore } from "../state/createStore";

export interface Command {
  id: string;
  title: string;
  group: string;
  keywords?: string;
  shortcut?: string;
  run: () => void | Promise<void>;
}

type Provider = () => Command[];

const providers = new Map<string, Provider>();
const version = createStore(0);

/** Features register a provider; the command palette lists every command from every provider. */
export function registerCommands(key: string, provider: Provider) {
  providers.set(key, provider);
  version.set(version.get() + 1);
  return () => {
    providers.delete(key);
    version.set(version.get() + 1);
  };
}

export function allCommands(): Command[] {
  return [...providers.values()].flatMap((p) => p());
}

export function useCommandsVersion() {
  return version.use();
}

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
export const modKey = isMac ? "⌘" : "Ctrl+";
export const REDO_SHORTCUT = isMac ? "⇧⌘Z" : "Ctrl+Y";
