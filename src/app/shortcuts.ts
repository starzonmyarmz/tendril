import { actions, getState, setState } from "../state/store";
import { usesRandomness } from "../lib/usesRandomness";
import { TEXT_FIELDS } from "../sketch/forwardKeys";
import { openDialogs } from "../ui/controls";
import { modKey, REDO_SHORTCUT } from "./commands";
import { openSettings } from "./openSettings";

export interface Shortcut {
  /** The key pressed with ⌘ or Ctrl, if that's how it's pressed. */
  mod?: string;
  /** As menus and tooltips show it. */
  label: string;
  matches: (e: KeyboardEvent) => boolean;
  /** Whether it applies right now. When it doesn't, the key is left alone. */
  when?: (e: KeyboardEvent) => boolean;
  /** Without an event when it's picked from a menu. */
  run: (e?: KeyboardEvent) => void;
}

const isMod = (e: KeyboardEvent) => e.metaKey || e.ctrlKey;

type ShortcutOptions = Partial<Shortcut> & Pick<Shortcut, "run">;

/** A key with ⌘ or Ctrl. Unless it's `exact`, Shift and Alt don't matter. */
function withMod(key: string, { exact = false, ...rest }: ShortcutOptions & { exact?: boolean }): Shortcut {
  return {
    mod: key,
    label: modKey + key.toUpperCase(),
    matches: (e) => isMod(e) && e.key.toLowerCase() === key && !(exact && (e.shiftKey || e.altKey)),
    ...rest,
  };
}

/** A key on its own, which only counts outside fields. */
function plain(key: string, rest: ShortcutOptions): Shortcut {
  return { label: key.toUpperCase(), matches: (e) => e.key === key && !isMod(e) && !e.altKey && !isTyping(e.target as HTMLElement), ...rest };
}

const nothingOpen = () => !getState().dialog && !getState().paletteOpen;
const inPlay = () => getState().view === "canvas" && !getState().browsing && !getState().dialog;
const canUndoHere = (e: KeyboardEvent) => inPlay() && !getState().paletteOpen && !(e.target as Element).closest(TEXT_FIELDS);

export const SHORTCUTS = {
  palette: withMod("k", {
    run: () => {
      const { paletteOpen } = getState();
      if (paletteOpen || !openDialogs.get().length) setState({ paletteOpen: !paletteOpen });
    },
  }),
  saveVersion: withMod("s", {
    run: (e) => {
      if (!e?.repeat) actions.saveVersion();
    },
  }),
  export: withMod("e", { run: () => actions.openDialog("export") }),
  settings: withMod(",", {
    run: () => {
      setState({ paletteOpen: false });
      openSettings();
    },
  }),
  newSketch: withMod("n", {
    exact: true,
    when: (e) => !e.repeat && nothingOpen(),
    run: () => {
      leaveField();
      void actions.createBlankSketch();
    },
  }),
  // Kept even with nothing to reload, or the webview on Windows reloads the whole app.
  reload: withMod("r", {
    exact: true,
    run: (e) => {
      if (!e?.repeat) actions.reloadSketch();
    },
  }),
  toggleLibrary: withMod("\\", { run: () => actions.toggleSidebar() }),
  canvas: viewShortcut("1", "canvas"),
  blocks: viewShortcut("2", "blocks"),
  undo: withMod("z", {
    matches: (e) => isMod(e) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "z",
    when: canUndoHere,
    run: () => actions.undo(),
  }),
  redo: withMod("y", {
    label: REDO_SHORTCUT,
    matches: (e) => isMod(e) && !e.altKey && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z")),
    when: canUndoHere,
    run: () => actions.redo(),
  }),
  play: plain(" ", { label: "Space", when: (e) => inPlay() && !isForButton(e), run: () => actions.togglePlay() }),
  focus: plain("f", { when: () => !getState().dialog, run: () => actions.toggleFocus() }),
  newSeed: plain("r", { when: () => inPlay() && usesRandomness(getState().current?.files["sketch.js"]), run: () => actions.shuffleSeed() }),
  step: plain(".", { when: inPlay, run: () => actions.step(1) }),
  leaveFocus: plain("Escape", { when: () => getState().focusMode, run: () => setState({ focusMode: false }) }),
};

/** Every key the app uses with ⌘ or Ctrl. */
export const MOD_KEYS = Object.values(SHORTCUTS).flatMap((s) => s.mod ?? []);

function viewShortcut(key: string, view: "canvas" | "blocks") {
  return withMod(key, {
    exact: true,
    when: () => !!getState().current && nothingOpen(),
    run: () => {
      leaveField();
      actions.setView(view);
    },
  });
}

/** What a command needs to do the same as a shortcut, and show it. */
export function fromShortcut({ label, run }: Shortcut) {
  return { shortcut: label, run: () => run() };
}

function isTyping(target: HTMLElement) {
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || !!target.closest(".blocks-editor");
}

/** Fields save when they lose focus, which a shortcut doesn't make them do. */
function leaveField() {
  (document.activeElement as HTMLElement | null)?.blur();
}

// A click leaves focus on a button, where Space should still play or pause. One reached with Tab gets Space itself.
let clicked: Element | null = null;

function isForButton(e: KeyboardEvent) {
  const button = (e.target as Element).closest("button");
  return !!button && button !== clicked;
}

function onPointerDown(e: PointerEvent) {
  const target = e.target as Element;
  // A dialog gives focus back to the button from before it, so that click still counts.
  if (!target.closest("dialog")) clicked = target.closest("button");
}

function onKey(e: KeyboardEvent) {
  if (e.key === "Tab") clicked = null;
  if (getState().welcomeOpen) return;
  const shortcut = Object.values(SHORTCUTS).find((s) => s.matches(e));
  if (!shortcut || shortcut.when?.(e) === false) return;
  if (isMod(e) || e.key === " ") e.preventDefault();
  shortcut.run(e);
}

/** Listens for the app's shortcuts. Returns a function that stops. */
export function listenForShortcuts() {
  clicked = null;
  window.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("keydown", onKey);
  return () => {
    window.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("keydown", onKey);
  };
}
