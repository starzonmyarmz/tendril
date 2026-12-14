import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { revealSketchFolder } from "../export";
import { revealLabel } from "../export/exporters";
import { inTauri, type SketchSummary } from "../lib/backend";
import { actions, setState, useStore } from "../state/store";
import { useOnScreen } from "../sketch/useOnScreen";
import { IconButton } from "../ui/controls";
import { Icon } from "../ui/Icon";
import { Menu, MenuItem } from "../ui/Menu";

const titleOf = (s: SketchSummary) => String(s.meta.title || s.id);

interface OpenMenu {
  sketch: SketchSummary;
  at: { x: number; y: number };
}

export function Sidebar() {
  const library = useStore((s) => s.library);
  const currentId = useStore((s) => s.current?.id);
  const browsing = useStore((s) => s.browsing);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const menuButton = useRef<HTMLElement>(null);

  function toggleMenu(sketch: SketchSummary, button: HTMLElement) {
    menuButton.current = button;
    const box = button.getBoundingClientRect();
    setMenu(menu?.sketch.id === sketch.id ? null : { sketch, at: { x: box.left, y: box.bottom } });
  }

  return (
    <div className="sidebar-inner">
      <div className="sidebar-scroll">
        <button className={clsx("sidebar-browse", browsing && "is-active")} onClick={() => setState({ browsing: true })}>
          <Icon name="gallery" size={16} />
          Examples and lessons
        </button>
        <div className="sidebar-heading eyebrow">
          <span>Your sketches</span>
          <IconButton icon="plus" label="New sketch" onClick={() => actions.createBlankSketch()} />
        </div>
        {library.length === 0 && <p className="sidebar-note">Sketches you make or copy from an example show up here.</p>}
        <ul className="sketch-list">
          {library.map((s) => (
            <li
              key={s.id}
              className="sketch-row"
              onContextMenu={(e) => {
                e.preventDefault();
                menuButton.current = null;
                setMenu({ sketch: s, at: { x: e.clientX, y: e.clientY } });
              }}
            >
              <button
                className={clsx("sketch-item", !browsing && currentId === s.id && "is-active")}
                onClick={() => actions.openSketch(s.id)}
              >
                <SketchThumb id={s.id} />
                <span className="sketch-item-title">{titleOf(s)}</span>
              </button>
              <IconButton
                className="sketch-more"
                icon="more"
                label={`More for ${titleOf(s)}`}
                aria-haspopup="menu"
                aria-expanded={menu?.sketch.id === s.id}
                onClick={(e) => toggleMenu(s, e.currentTarget)}
              />
            </li>
          ))}
        </ul>
      </div>
      {menu && <SketchMenu key={menu.sketch.id} {...menu} button={menuButton} onClose={() => setMenu(null)} />}
    </div>
  );
}

interface SketchMenuProps extends OpenMenu {
  button: React.RefObject<HTMLElement | null>;
  onClose: () => void;
}

function SketchMenu({ sketch, at, button, onClose }: SketchMenuProps) {
  const { id, path } = sketch;
  const title = titleOf(sketch);
  return (
    <Menu label={title} at={at} button={button} onClose={onClose}>
      <MenuItem onSelect={() => actions.openDialog("rename", { id, title })}>Rename…</MenuItem>
      <MenuItem onSelect={() => void actions.duplicateSketch(id)}>Duplicate</MenuItem>
      {inTauri && <MenuItem onSelect={() => void revealSketchFolder(path)}>{revealLabel()}</MenuItem>}
      <MenuItem onSelect={() => actions.openDialog("delete-sketch", { id, title })}>Delete…</MenuItem>
    </Menu>
  );
}

function SketchThumb({ id }: { id: string }) {
  const thumb = useStore((s) => s.thumbs.get(id));
  const [ref, onScreen] = useOnScreen<HTMLSpanElement>();
  useEffect(() => {
    if (onScreen && !thumb) void actions.loadThumb(id);
  }, [onScreen, id, thumb]);
  return (
    <span ref={ref} className="sketch-thumb">
      {thumb && <img src={thumb} alt="" />}
    </span>
  );
}
