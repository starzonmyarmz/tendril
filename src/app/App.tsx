import { useEffect } from "react";
import clsx from "clsx";
import { listen } from "@tauri-apps/api/event";
import { inTauri } from "../lib/backend";
import { actions, getState, isSidebarOpen, setState, useStore } from "../state/store";
import { ErrorBoundary } from "./ErrorBoundary";
import { MODES, TitleBar } from "./TitleBar";
import { Sidebar } from "./Sidebar";
import { Stage } from "./Stage";
import { KnobPanel } from "./KnobPanel";
import { Toasts } from "./Toasts";
import { dialogs } from "./registry";
import { registerCommands, modKey, REDO_SHORTCUT } from "./commands";
import { BlocksView } from "../blocks/BlocksView";
import { BrowseView } from "./BrowseView";
import { showInCode } from "../blocks/workspace";
import { usesRandomness } from "../lib/usesRandomness";
import { CommandPalette } from "../palette/CommandPalette";
import { openDialogs } from "../ui/controls";
import { TEXT_FIELDS } from "../sketch/forwardKeys";
import { hasSeenWelcome, Welcome, WelcomeError } from "../welcome/Welcome";
import "../features";
import { openSettings } from "../features/settings";
import { checkForUpdates } from "../features/updates";

export function App() {
  const view = useStore((s) => s.view);
  const hasSketch = useStore((s) => !!s.current);
  const browsing = useStore((s) => s.browsing);
  const sidebarOpen = useStore(isSidebarOpen);
  const panelOpen = useStore((s) => s.panelOpen[s.view]);
  const focusMode = useStore((s) => s.focusMode);
  const dragging = useStore((s) => s.dragging);
  const dialog = useStore((s) => s.dialog);
  const dialogProps = useStore((s) => s.dialogProps);
  const paletteOpen = useStore((s) => s.paletteOpen);
  const welcomeOpen = useStore((s) => s.welcomeOpen);

  useEffect(() => {
    setState({ showFrameRate: localStorage.getItem("tendril.showFrameRate") === "1" });
    if (!hasSeenWelcome()) setState({ welcomeOpen: true });
    actions.loadLibrary().then((lib) => {
      const last = localStorage.getItem("tendril.lastSketch");
      const pick = lib.find((l) => l.id === last) || lib[0];
      if (pick) actions.openSketch(pick.id);
      else setState({ browsing: true });
    });
  }, []);

  useEffect(() => registerCommands("core", coreCommands), []);

  useEffect(() => {
    if (!inTauri) return;
    const off = listen("show-welcome", () => setState({ welcomeOpen: true, paletteOpen: false }));
    return () => void off.then((stop) => stop());
  }, []);

  useEffect(() => {
    if (!inTauri) return;
    if (import.meta.env.PROD) void checkForUpdates({ quiet: true });
    const off = listen("check-for-updates", () => void checkForUpdates({ quiet: false }));
    return () => void off.then((stop) => stop());
  }, []);

  useEffect(() => {
    if (!inTauri) return;
    const off = listen("show-settings", openSettings);
    return () => void off.then((stop) => stop());
  }, []);

  useEffect(() => {
    // A click leaves focus on a button, where Space should still play or pause. One reached with Tab gets Space itself.
    let clicked: Element | null = null;
    function onPointerDown(e: PointerEvent) {
      clicked = (e.target as Element).closest("button");
    }
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (e.key === "Tab") clicked = null;
      const typing =
        target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
        !!target.closest(".blocks-editor");
      if (getState().welcomeOpen) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (openDialogs.get().length) return;
        setState((s) => ({ paletteOpen: !s.paletteOpen }));
        return;
      }
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!e.repeat) actions.saveVersion();
        return;
      }
      if (mod && e.key.toLowerCase() === "e") {
        e.preventDefault();
        actions.openDialog("export");
        return;
      }
      if (mod && e.key === ",") {
        e.preventDefault();
        setState({ paletteOpen: false });
        openSettings();
        return;
      }
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "n") {
        const { dialog, paletteOpen } = getState();
        if (e.repeat || dialog || paletteOpen) return;
        e.preventDefault();
        leaveField();
        void actions.createBlankSketch();
        return;
      }
      if (mod && e.key === "\\") {
        e.preventDefault();
        actions.toggleSidebar();
        return;
      }
      const mode = mod && !e.shiftKey && !e.altKey && MODES.find((m) => m.key === e.key);
      if (mode) {
        const { current, dialog, paletteOpen } = getState();
        if (!current || dialog || paletteOpen) return;
        e.preventDefault();
        leaveField();
        actions.setView(mode.value);
        return;
      }
      const playing = getState().view === "canvas" && !getState().browsing && !getState().dialog;
      const letter = e.key.toLowerCase();
      if (mod && !e.altKey && (letter === "z" || letter === "y")) {
        if (!playing || getState().paletteOpen || target.closest(TEXT_FIELDS)) return;
        e.preventDefault();
        if (letter === "y" || e.shiftKey) actions.redo();
        else actions.undo();
        return;
      }
      if (typing || mod || e.altKey) return;
      const button = target.closest("button");
      if (e.key === " " && button && button !== clicked) return;
      if (e.key === " " && playing) {
        e.preventDefault();
        actions.togglePlay();
      } else if (e.key === "f" && !getState().dialog) {
        actions.toggleFocus();
      } else if (e.key === "r" && playing && usesRandomness(getState().current?.files["sketch.js"])) {
        actions.shuffleSeed();
      } else if (e.key === "." && playing) {
        actions.step(1);
      } else if (e.key === "Escape" && getState().focusMode) {
        setState({ focusMode: false });
      }
    }
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const Dialog = dialog ? dialogs[dialog] : null;
  const showSidebar = sidebarOpen && !focusMode;
  const showBrowse = browsing || !hasSketch;
  const showPanel = panelOpen && !focusMode && !showBrowse;

  return (
    <>
      <div className={clsx("app", focusMode && "is-focus", dragging && "is-dragging", `view-${view}`)} inert={welcomeOpen}>
        <ErrorBoundary>
          <TitleBar />
          <div className="app-body">
            <aside className={clsx("sidebar", !showSidebar && "is-collapsed")} inert={!showSidebar}>
              <Sidebar />
            </aside>
            <main className="workspace">
              <Workspace browse={showBrowse} />
            </main>
            <aside className={clsx("panel", !showPanel && "is-collapsed")} inert={!showPanel}>
              {hasSketch && <KnobPanel />}
            </aside>
          </div>
          {Dialog && <Dialog onClose={actions.closeDialog} props={dialogProps} />}
          {paletteOpen && <CommandPalette onClose={() => setState({ paletteOpen: false })} />}
          <Toasts />
        </ErrorBoundary>
      </div>
      {welcomeOpen && (
        <ErrorBoundary fallback={(message) => <WelcomeError message={message} />}>
          <Welcome />
        </ErrorBoundary>
      )}
    </>
  );
}

/** Fields save when they lose focus, which a shortcut doesn't make them do. */
function leaveField() {
  (document.activeElement as HTMLElement | null)?.blur();
}

function Workspace({ browse }: { browse: boolean }) {
  const view = useStore((s) => s.view);
  const libraryLoaded = useStore((s) => s.libraryLoaded);
  if (browse) return libraryLoaded ? <BrowseView /> : null;
  if (view === "blocks") return <BlocksView />;
  return <Stage />;
}

function coreCommands() {
  const s = getState();
  const cmds = [
    { id: "new-sketch", title: "New sketch", group: "Sketch", shortcut: `${modKey}N`, run: () => void actions.createBlankSketch() },
    { id: "toggle-sidebar", title: "Toggle library", group: "View", shortcut: `${modKey}\\`, run: actions.toggleSidebar },
    { id: "toggle-panel", title: "Toggle knobs", group: "View", run: actions.togglePanel },
    { id: "focus", title: "Focus mode", group: "View", shortcut: "F", keywords: "hide fullscreen zen", run: actions.toggleFocus },
    { id: "gallery", title: "Browse examples and lessons", group: "Learn", keywords: "gallery tutorials", run: () => setState({ browsing: true }) },
    { id: "welcome", title: "Show the welcome screen", group: "Learn", keywords: "intro start onboarding", run: () => setState({ welcomeOpen: true }) },
  ];
  if (s.current && usesRandomness(s.current.files["sketch.js"])) {
    cmds.push({ id: "shuffle", title: "New seed", group: "Sketch", shortcut: "R", keywords: "random shuffle", run: actions.shuffleSeed });
  }
  if (s.current && s.view === "canvas" && !s.browsing) {
    if (actions.canUndo()) cmds.push({ id: "undo", title: "Undo", group: "Sketch", shortcut: `${modKey}Z`, run: actions.undo });
    if (actions.canRedo()) cmds.push({ id: "redo", title: "Redo", group: "Sketch", shortcut: REDO_SHORTCUT, run: actions.redo });
  }
  if (s.current) {
    cmds.push(
      { id: "play", title: s.paused ? "Play" : "Pause", group: "Playback", shortcut: "Space", run: actions.togglePlay },
      { id: "step", title: "Step one frame", group: "Playback", shortcut: ".", run: () => actions.step(1) },
      { id: "restart", title: "Restart from the beginning", group: "Playback", run: actions.restart },
      { id: "duplicate", title: "Duplicate sketch", group: "Sketch", run: () => void actions.duplicateSketch() },
      { id: "save-history", title: "Save this version to history", group: "Sketch", shortcut: `${modKey}S`, run: actions.saveVersion },
      { id: "rename", title: "Rename sketch", group: "Sketch", run: () => actions.openDialog("rename") },
    );
    cmds.push(
      {
        id: "frame-rate",
        title: s.showFrameRate ? "Hide frame rate" : "Show frame rate",
        group: "View",
        keywords: "fps speed performance",
        run: actions.toggleFrameRate,
      },
      { id: "view-canvas", title: "Play", group: "View", shortcut: `${modKey}1`, keywords: "canvas tweak", run: () => actions.setView("canvas") },
      { id: "view-blocks", title: "Edit blocks", group: "View", shortcut: `${modKey}2`, keywords: "blocks build", run: () => actions.setView("blocks") },
      {
        id: "view-code",
        title: "Show code",
        group: "View",
        keywords: "source javascript",
        run: () => showInCode(null),
      },
    );
  }
  return cmds;
}
