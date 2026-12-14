import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PaletteMenu, PaletteStrip } from "../../app/PaletteMenu";
import { actions, getState } from "../../state/store";
import { Icon } from "../../ui/Icon";
import { paletteColors, paletteSwatches } from "../defs/shared";
import type { Block } from "../engine/model";
import { useBlockCtx } from "./BlockCtx";

const MENU_GAP = 4;

interface PaletteFieldProps {
  block: Block;
}

/** A palette block's colors, picked as a whole. Single colors are changed in the knob panel, with a palette knob. */
export function PaletteField({ block }: PaletteFieldProps) {
  const { ws, readOnly } = useBlockCtx();
  const button = useRef<HTMLButtonElement>(null);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);

  const toggle = () => {
    const box = button.current!.getBoundingClientRect();
    setMenuAt(menuAt ? null : { x: box.left, y: box.bottom + MENU_GAP });
  };

  const pick = (colors: string[]) => {
    ws.transact(() => paletteSwatches.forEach((f, i) => block.setFieldValue(f.name, colors[i])));
    if (block.type !== "knob_palette") return;
    const knob = String(block.getFieldValue("NAME"));
    const running = getState().schema[knob];
    const alreadyDefault = running?.type === "palette" && running.value.join() === colors.join();
    if (block.isEnabled() && alreadyDefault) actions.setKnobs({ [knob]: colors }, { record: true, undoable: false });
  };

  return (
    <>
      <button ref={button} type="button" className="fld-palette" aria-label="Choose a palette" disabled={readOnly} onClick={toggle}>
        <PaletteStrip colors={paletteColors(block)} />
        <Icon name="chevronDown" size={14} />
      </button>
      {/* The blocks are zoomed and clipped, so the menu can't sit among them. */}
      {menuAt && createPortal(<PaletteMenu button={button} at={menuAt} onPick={pick} onClose={() => setMenuAt(null)} />, document.body)}
    </>
  );
}
