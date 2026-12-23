import { useEffect } from "react";
import clsx from "clsx";
import { listen } from "@tauri-apps/api/event";
import { inTauri } from "../lib/backend";
import { actions, getState, isSidebarOpen, lastSketch, savedShowFrameRate, setState, useStore } from "../state/store";
import { ErrorBoundary } from "./ErrorBoundary";
import { TitleBar } from "./TitleBar";
import { Sidebar } from "./Sidebar";
import { Stage } from "./Stage";
import { KnobPanel } from "./KnobPanel";
import { Toasts } from "./Toasts";
import { dialogs } from "./registry";
import { registerCommands } from "./commands";
import { openSettings } from "./openSettings";
import { fromShortcut, listenForShortcuts, SHORTCUTS } from "./shortcuts";
import { BlocksView } from "../blocks/BlocksView";
import { BrowseView } from "./BrowseView";
import { showInCode } from "../blocks/workspace";
import { usesRandomness } from "../lib/usesRandomness";
import { CommandPalette } from "../palette/CommandPalette";
import { hasSeenWelcome, Welcome, WelcomeError } from "../welcome/Welcome";
import "../features";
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
    setState({ showFrameRate: savedShowFrameRate.get() });
    if (!hasSeenWelcome()) setState({ welcomeOpen: true });
    actions.loadLibrary().then((lib) => {
      const last = lastSketch.get();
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
    if (!inTauri) return;
    const off = listen("reload-sketch", actions.reloadSketch);
    return () => void off.then((stop) => stop());
  }, []);

  useEffect(listenForShortcuts, []);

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
    { id: "new-sketch", title: "New sketch", group: "Sketch", ...fromShortcut(SHORTCUTS.newSketch) },
    { id: "toggle-sidebar", title: "Toggle library", group: "View", ...fromShortcut(SHORTCUTS.toggleLibrary) },
    { id: "toggle-panel", title: "Toggle knobs", group: "View", run: actions.togglePanel },
    { id: "focus", title: "Focus mode", group: "View", keywords: "hide fullscreen zen", ...fromShortcut(SHORTCUTS.focus) },
    { id: "gallery", title: "Browse examples and lessons", group: "Learn", keywords: "gallery tutorials", run: () => setState({ browsing: true }) },
    { id: "welcome", title: "Show the welcome screen", group: "Learn", keywords: "intro start onboarding", run: () => setState({ welcomeOpen: true }) },
  ];
  if (s.current && usesRandomness(s.current.files["sketch.js"])) {
    cmds.push({ id: "shuffle", title: "New seed", group: "Sketch", keywords: "random shuffle", ...fromShortcut(SHORTCUTS.newSeed) });
  }
  if (s.current && s.view === "canvas" && !s.browsing) {
    if (actions.canUndo()) cmds.push({ id: "undo", title: "Undo", group: "Sketch", ...fromShortcut(SHORTCUTS.undo) });
    if (actions.canRedo()) cmds.push({ id: "redo", title: "Redo", group: "Sketch", ...fromShortcut(SHORTCUTS.redo) });
  }
  if (s.current) {
    cmds.push(
      { id: "play", title: s.paused ? "Play" : "Pause", group: "Playback", ...fromShortcut(SHORTCUTS.play) },
      { id: "step", title: "Step one frame", group: "Playback", ...fromShortcut(SHORTCUTS.step) },
      { id: "restart", title: "Restart from the beginning", group: "Playback", run: actions.restart },
      { id: "reload", title: "Reload sketch", group: "Playback", keywords: "refresh rerun", ...fromShortcut(SHORTCUTS.reload) },
      { id: "duplicate", title: "Duplicate sketch", group: "Sketch", run: () => void actions.duplicateSketch() },
      { id: "save-history", title: "Save this version to history", group: "Sketch", ...fromShortcut(SHORTCUTS.saveVersion) },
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
      { id: "view-canvas", title: "Play", group: "View", keywords: "canvas tweak", ...fromShortcut(SHORTCUTS.canvas) },
      { id: "view-blocks", title: "Edit blocks", group: "View", keywords: "blocks build", ...fromShortcut(SHORTCUTS.blocks) },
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
