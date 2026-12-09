import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { actions, setState, useStore, type View } from "../state/store";
import { IconButton, Button } from "../ui/controls";
import { isMac } from "./commands";

const MODES: { value: View; label: string }[] = [
  { value: "canvas", label: "Play" },
  { value: "blocks", label: "Edit" },
];

export function TitleBar() {
  const current = useStore((s) => s.current);
  const browsing = useStore((s) => s.browsing);
  const view = useStore((s) => s.view);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const panelOpen = useStore((s) => s.panelOpen[s.view]);
  const focusMode = useStore((s) => s.focusMode);
  const working = !!current && !browsing;

  return (
    <header className={clsx("titlebar", isMac && "is-mac")} data-tauri-drag-region>
      <div className="titlebar-start" data-tauri-drag-region>
        <IconButton
          icon="sidebar"
          label={sidebarOpen ? "Hide library" : "Show library"}
          active={sidebarOpen && !focusMode}
          onClick={() => setState({ sidebarOpen: !sidebarOpen, focusMode: false })}
        />
        {working && <SketchTitle title={current.meta.title} />}
      </div>
      {working && (
        <nav className="mode-switch" aria-label="Mode">
          {MODES.map((m) => (
            <button
              key={m.value}
              className={clsx("mode-tab", view === m.value && "is-active")}
              aria-current={view === m.value ? "page" : undefined}
              onClick={() => actions.setView(m.value)}
            >
              {m.label}
            </button>
          ))}
        </nav>
      )}
      <div className="titlebar-end" data-tauri-drag-region>
        {working && (
          <>
            <Button icon="export" onClick={() => actions.openDialog("export")}>
              Export
            </Button>
            <IconButton
              icon="panel"
              label={panelOpen ? "Hide parameters" : "Show parameters"}
              active={panelOpen && !focusMode}
              onClick={actions.togglePanel}
            />
          </>
        )}
      </div>
    </header>
  );
}

function SketchTitle({ title }: { title: string }) {
  const [draft, setDraft] = useState(title);
  const cancelled = useRef(false);
  useEffect(() => setDraft(title), [title]);
  return (
    <input
      className="sketch-title"
      aria-label="Sketch title"
      value={draft}
      size={Math.max(8, draft.length)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const next = draft.trim();
        if (!cancelled.current && next && next !== title) actions.renameSketch(next);
        else setDraft(title);
        cancelled.current = false;
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
    />
  );
}
