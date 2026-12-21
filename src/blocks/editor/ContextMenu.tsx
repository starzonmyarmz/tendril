import { isMac, modKey, REDO_SHORTCUT } from "../../app/commands";
import { Menu, MenuItem } from "../../ui/Menu";
import { openLink } from "../../lib/openLink";
import type { Block, Workspace } from "../engine/model";
import { canExtract } from "../extract";
import { LEARN, type LearnSource } from "../learn";
import { CLEAN_UP_SHORTCUT } from "../workspace";
import { SINGLETONS } from "./shared";

export interface MenuState {
  x: number;
  y: number;
  block: Block | null;
}

interface ContextMenuProps {
  menu: MenuState;
  ws: Workspace;
  onClose: () => void;
  onDuplicate: (b: Block) => void;
  onDelete: (b: Block) => void;
  onComment: (b: Block) => void;
  onExtract: (b: Block) => void;
  onCleanUp: () => void;
}

const LINK_LABELS: Record<LearnSource, string> = {
  "p5.js reference": "Open the p5.js reference",
  "tendril.js reference": "Open the tendril.js reference",
  "The Coding Train": "Watch on The Coding Train",
  "The Nature of Code": "Read in The Nature of Code",
};

export function ContextMenu({ menu, ws, onClose, onDuplicate, onDelete, onComment, onExtract, onCleanUp }: ContextMenuProps) {
  const b = menu.block;
  const items: Array<{ label: string; run: () => void; disabled?: boolean; shortcut?: string }> = [];
  if (b) {
    const count = countInside(b);
    items.push({ label: "Duplicate", run: () => onDuplicate(b), disabled: SINGLETONS.has(b.type), shortcut: `${modKey}D` });
    if (canExtract(b)) items.push({ label: "Turn into a variable…", run: () => onExtract(b) });
    items.push({ label: b.comment ? "Edit comment" : "Add comment", run: () => onComment(b) });
    if (b.comment)
      items.push({
        label: "Remove comment",
        run: () =>
          ws.transact(() => {
            b.comment = null;
            ws.changed();
          }),
      });
    items.push({ label: count > 1 ? `Delete ${count} blocks` : "Delete block", run: () => onDelete(b), shortcut: isMac ? "⌫" : "Delete" });
    const link = LEARN[b.type]?.links[0];
    if (link) items.push({ label: LINK_LABELS[link.source], run: () => openLink(link.url) });
  } else {
    items.push({ label: "Undo", run: () => ws.undo(), disabled: !ws.canUndo(), shortcut: `${modKey}Z` });
    items.push({ label: "Redo", run: () => ws.undo(true), disabled: !ws.canRedo(), shortcut: REDO_SHORTCUT });
    items.push({ label: "Clean up blocks", run: onCleanUp, disabled: ws.getTopBlocks().length < 2, shortcut: CLEAN_UP_SHORTCUT });
  }
  return (
    <Menu label={b ? "Block" : "Workspace"} at={menu} onClose={onClose}>
      {items.map((it) => (
        <MenuItem key={it.label} disabled={it.disabled} shortcut={it.shortcut} onSelect={it.run}>
          {it.label}
        </MenuItem>
      ))}
    </Menu>
  );
}

/** `b` and the blocks inside it, which go when it's deleted (the blocks after it stay). */
function countInside(b: Block): number {
  let n = 1;
  for (const slot of b.slots.values()) for (let c = slot.block; c; c = c.next) n += countInside(c);
  return n;
}
