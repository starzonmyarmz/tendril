import type { RefObject } from "react";
import { Menu, MenuItem } from "../ui/Menu";
import { PALETTES } from "./palettes";

interface PaletteStripProps {
  colors: string[];
}

/** A palette's colors side by side. */
export function PaletteStrip({ colors }: PaletteStripProps) {
  return (
    <span className="palette-preview">
      {colors.map((c, i) => (
        <span key={i} style={{ background: c }} />
      ))}
    </span>
  );
}

interface PaletteMenuProps {
  button: RefObject<HTMLElement | null>;
  at?: { x: number; y: number };
  onPick: (colors: string[]) => void;
  onClose: () => void;
}

export function PaletteMenu({ button, at, onPick, onClose }: PaletteMenuProps) {
  return (
    <Menu label="Palettes" className="palette-menu" button={button} at={at} onClose={onClose}>
      {PALETTES.map((p) => (
        <MenuItem key={p.name} onSelect={() => onPick(p.colors)}>
          <PaletteStrip colors={p.colors} />
          {p.name}
        </MenuItem>
      ))}
    </Menu>
  );
}
