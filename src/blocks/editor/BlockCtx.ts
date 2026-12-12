import { createContext, useContext, useSyncExternalStore } from "react";
import type { Block, Workspace } from "../engine/model";

/** Shared by every block, so a new value redraws them all. */
export interface BlockContext {
  ws: Workspace;
  /** Fields can't be edited (flyout blocks). */
  readOnly: boolean;
  promptName(title: string, initial: string): Promise<string | null>;
  editComment(block: Block): void;
}

export const BlockCtx = createContext<BlockContext | null>(null);

export function useBlockCtx() {
  const ctx = useContext(BlockCtx);
  if (!ctx) throw new Error("BlockView needs a BlockCtx provider");
  return ctx;
}

/** Redraws the calling component when a change to `ws` gives `key` a new value. */
export function useRedrawOn(ws: Workspace, key: () => string) {
  useSyncExternalStore(ws.onRender, key);
}
