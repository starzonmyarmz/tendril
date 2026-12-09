import type { ComponentType } from "react";

/**
 * Feature modules plug UI into the shell here instead of editing App.tsx.
 * Dialogs open with actions.openDialog(name, props).
 */
export const dialogs: Record<string, ComponentType<{ onClose: () => void; props: Record<string, unknown> }>> = {};

export function registerDialog(name: string, component: (typeof dialogs)[string]) {
  dialogs[name] = component;
}
