import { useSyncExternalStore } from "react";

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
const listeners = new Set<() => void>();
let version = 0;

/** Features register a provider; the command palette lists every command from every provider. */
export function registerCommands(key: string, provider: Provider) {
  providers.set(key, provider);
  version++;
  listeners.forEach((l) => l());
  return () => {
    providers.delete(key);
    version++;
    listeners.forEach((l) => l());
  };
}

export function allCommands(): Command[] {
  return [...providers.values()].flatMap((p) => p());
}

export function useCommandsVersion() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
  );
}

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
export const modKey = isMac ? "⌘" : "Ctrl+";
