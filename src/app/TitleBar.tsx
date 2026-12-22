import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { actions, isSidebarOpen, useStore, type View } from "../state/store";
import { IconButton, Button } from "../ui/controls";
import { isComposing } from "../ui/isComposing";
import { isMac } from "./commands";
import { SHORTCUTS } from "./shortcuts";

const MODES: { value: View; label: string }[] = [
  { value: "canvas", label: "Play" },
  { value: "blocks", label: "Edit" },
];

export function TitleBar() {
  const title = useStore((s) => s.current?.meta.title);
  const browsing = useStore((s) => s.browsing);
  const view = useStore((s) => s.view);
  const sidebarOpen = useStore(isSidebarOpen);
  const panelOpen = useStore((s) => s.panelOpen[s.view]);
  const focusMode = useStore((s) => s.focusMode);
  const working = title != null && !browsing;

  return (
    <header className={clsx("titlebar", isMac && "is-mac")} data-tauri-drag-region>
      <div className="titlebar-start" data-tauri-drag-region>
        <IconButton
          icon="sidebar"
          label={sidebarOpen ? "Hide library" : "Show library"}
          active={sidebarOpen && !focusMode}
          onClick={actions.toggleSidebar}
        />
        {working && <SketchTitle title={title} />}
      </div>
      {working && (
        <nav className="mode-switch" aria-label="Mode">
          {MODES.map((m) => (
            <button
              key={m.value}
              className={clsx("mode-tab", view === m.value && "is-active")}
              title={`${m.label} (${SHORTCUTS[m.value].label})`}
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
              label={panelOpen ? "Hide knobs" : "Show knobs"}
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
  const canceled = useRef(false);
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
        if (!canceled.current && next && next !== title) actions.renameSketch(next);
        else setDraft(title);
        canceled.current = false;
      }}
      onKeyDown={(e) => {
        if (isComposing(e.nativeEvent)) return;
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          canceled.current = true;
          e.currentTarget.blur();
        }
      }}
    />
  );
}
