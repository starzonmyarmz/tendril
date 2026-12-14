import { actions, getState, setState } from "../state/store";
import { openSettings } from "../features/settings";
import { usesRandomness } from "../lib/usesRandomness";
import { TEXT_FIELDS } from "../sketch/forwardKeys";
import { openDialogs } from "../ui/controls";
import { MODES } from "./TitleBar";

/** Listens for the app's shortcuts. Returns a function that stops. */
export function listenForShortcuts() {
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
}

/** Fields save when they lose focus, which a shortcut doesn't make them do. */
function leaveField() {
  (document.activeElement as HTMLElement | null)?.blur();
}
