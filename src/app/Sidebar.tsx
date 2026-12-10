import { useEffect } from "react";
import clsx from "clsx";
import { actions, setState, useStore } from "../state/store";
import { useOnScreen } from "../sketch/useOnScreen";
import { IconButton } from "../ui/controls";
import { Icon } from "../ui/Icon";

export function Sidebar() {
  const library = useStore((s) => s.library);
  const currentId = useStore((s) => s.current?.id);
  const browsing = useStore((s) => s.browsing);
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
            <li key={s.id} className="sketch-row">
              <button
                className={clsx("sketch-item", !browsing && currentId === s.id && "is-active")}
                onClick={() => actions.openSketch(s.id)}
              >
                <SketchThumb id={s.id} />
                <span className="sketch-item-title">{String(s.meta.title || s.id)}</span>
              </button>
              <IconButton
                className="sketch-delete"
                icon="trash"
                label={`Delete ${String(s.meta.title || s.id)}`}
                onClick={() => actions.openDialog("delete-sketch", { id: s.id, title: String(s.meta.title || s.id) })}
              />
            </li>
          ))}
        </ul>
      </div>
    </div>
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
