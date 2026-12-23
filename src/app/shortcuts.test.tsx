import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { actions, getState, setState } from "../state/store";
import { openDialogs } from "../ui/controls";
import { listenForShortcuts } from "./shortcuts";

vi.mock("../lib/backend", () => ({ inTauri: false, backend: {} }));

const WATCHED = [
  "saveVersion",
  "openDialog",
  "createBlankSketch",
  "toggleSidebar",
  "setView",
  "undo",
  "redo",
  "togglePlay",
  "toggleFocus",
  "shuffleSeed",
  "step",
  "reloadSketch",
] as const;

let called: string[];
let stop: () => void;

beforeEach(() => {
  called = [];
  for (const name of WATCHED) {
    vi.spyOn(actions, name).mockImplementation(((...args: unknown[]) => void called.push([name, ...args.filter((a) => typeof a === "string")].join(" "))) as never);
  }
  openWith("circle(random(9), 5, 5)");
  setState({ view: "canvas", browsing: false, dialog: null, paletteOpen: false, welcomeOpen: false, focusMode: false });
  render(
    <>
      <input aria-label="Title" />
      <input aria-label="Color" type="color" />
      <button>Hide knobs</button>
    </>,
  );
  stop = listenForShortcuts();
});

afterEach(() => {
  stop();
  openDialogs.set([]);
  vi.restoreAllMocks();
});

function openWith(sketchJs: string) {
  setState({ current: { id: "sketch", path: "", files: { "sketch.js": sketchJs }, meta: { title: "Sketch", seed: 1 } } });
}

/** Presses keys written like "mod+shift+z". Gives what it did, with "kept" when the browser doesn't get the key too. */
function press(keys: string, target: Element = document.body, init: KeyboardEventInit = {}) {
  called.length = 0;
  const parts = keys.split("+");
  const event = new KeyboardEvent("keydown", {
    key: parts.at(-1),
    ctrlKey: parts.includes("mod"),
    shiftKey: parts.includes("shift"),
    altKey: parts.includes("alt"),
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return [...called, ...(event.defaultPrevented ? ["kept"] : [])];
}

const title = () => screen.getByRole("textbox", { name: "Title" });
const button = () => screen.getByRole("button", { name: "Hide knobs" });

test.each([
  ["mod+s", ["saveVersion", "kept"]],
  ["mod+shift+S", ["saveVersion", "kept"]],
  ["mod+e", ["openDialog export", "kept"]],
  ["mod+,", ["openDialog settings", "kept"]],
  ["mod+n", ["createBlankSketch", "kept"]],
  ["mod+shift+N", []],
  ["mod+alt+n", []],
  ["mod+\\", ["toggleSidebar", "kept"]],
  ["mod+1", ["setView canvas", "kept"]],
  ["mod+2", ["setView blocks", "kept"]],
  ["mod+shift+2", []],
  ["mod+z", ["undo", "kept"]],
  ["mod+shift+Z", ["redo", "kept"]],
  ["mod+y", ["redo", "kept"]],
  ["mod+alt+z", []],
  [" ", ["togglePlay", "kept"]],
  ["alt+ ", []],
  ["f", ["toggleFocus"]],
  ["mod+f", []],
  ["r", ["shuffleSeed"]],
  ["mod+r", ["reloadSketch", "kept"]],
  ["mod+shift+R", []],
  [".", ["step"]],
  ["q", []],
])("%s does %j", (keys, does) => {
  expect(press(keys)).toEqual(does);
});

test("⌘ works like Ctrl", () => {
  expect(press("s", document.body, { metaKey: true })).toEqual(["saveVersion", "kept"]);
});

test("a held key saves, reloads or makes a sketch once", () => {
  expect(press("mod+r", document.body, { repeat: true })).toEqual(["kept"]);
  expect(press("mod+s", document.body, { repeat: true })).toEqual(["kept"]);
  expect(press("mod+n", document.body, { repeat: true })).toEqual([]);
});

test("the palette opens and closes, but not over a dialog", () => {
  expect(press("mod+k")).toEqual(["kept"]);
  expect(getState().paletteOpen).toBe(true);
  openDialogs.set([document.createElement("dialog")]);
  press("mod+k");
  expect(getState().paletteOpen).toBe(false);
  openDialogs.set([document.createElement("dialog")]);
  expect(press("mod+k")).toEqual(["kept"]);
  expect(getState().paletteOpen).toBe(false);
});

test("Settings takes the place of the palette", () => {
  setState({ paletteOpen: true });
  press("mod+,");
  expect(getState().paletteOpen).toBe(false);
});

test("Escape leaves focus mode", () => {
  setState({ focusMode: true });
  press("Escape");
  expect(getState().focusMode).toBe(false);
});

const PLAIN = [" ", "f", "r", "."];

describe("when they apply", () => {
  test("none do behind the welcome screen", () => {
    setState({ welcomeOpen: true });
    for (const keys of ["mod+k", "mod+s", "mod+n", "mod+z", ...PLAIN]) expect(press(keys)).toEqual([]);
  });

  test("a dialog keeps its keys", () => {
    setState({ dialog: "rename" });
    for (const keys of ["mod+n", "mod+1", "mod+z", ...PLAIN]) expect(press(keys)).toEqual([]);
    expect(press("mod+s")).toEqual(["saveVersion", "kept"]);
  });

  test("the palette keeps undo, new sketch and the modes", () => {
    setState({ paletteOpen: true });
    for (const keys of ["mod+n", "mod+1", "mod+z"]) expect(press(keys)).toEqual([]);
  });

  test("Edit and the gallery leave out what's for Play", () => {
    for (const state of [{ view: "blocks" as const }, { view: "canvas" as const, browsing: true }]) {
      setState(state);
      for (const keys of ["mod+z", " ", "r", "."]) expect(press(keys)).toEqual([]);
      expect(press("f")).toEqual(["toggleFocus"]);
    }
  });

  test("the modes need a sketch", () => {
    setState({ current: null });
    expect(press("mod+1")).toEqual([]);
    expect(press("mod+n")).toEqual(["createBlankSketch", "kept"]);
  });

  test("New seed needs a sketch that uses randomness", () => {
    openWith("circle(5, 5, 5)");
    expect(press("r")).toEqual([]);
  });
});

describe("in a field", () => {
  test("plain keys and undo are the field's own", () => {
    for (const keys of ["mod+z", ...PLAIN]) expect(press(keys, title())).toEqual([]);
    expect(press("mod+s", title())).toEqual(["saveVersion", "kept"]);
  });

  test("undo still works in one without an undo of its own", () => {
    expect(press("mod+z", screen.getByLabelText("Color"))).toEqual(["undo", "kept"]);
  });

  test.each(["mod+n", "mod+2"])("%s leaves the field first, so it saves", (keys) => {
    title().focus();
    press(keys, title());
    expect(title()).not.toHaveFocus();
  });
});

test("Space is for the button that has the focus, unless a click put it there", () => {
  expect(press(" ", button())).toEqual([]);
  button().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  expect(press(" ", button())).toEqual(["togglePlay", "kept"]);
  press("Tab", button());
  expect(press(" ", button())).toEqual([]);
});

test("a click in a dialog doesn't change that, because the button gets focus back", () => {
  const { container } = render(<dialog open>Restart from the beginning</dialog>);
  button().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  container.querySelector("dialog")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  expect(press(" ", button())).toEqual(["togglePlay", "kept"]);
});

test("a click from before the listener restarted doesn't count", () => {
  button().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
  stop();
  stop = listenForShortcuts();
  expect(press(" ", button())).toEqual([]);
});
