import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { repeatKey, type SketchKey } from "./forwardKeys";

const onKey = vi.fn();
const pressed: SketchKey = { key: "k", code: "KeyK", metaKey: true, ctrlKey: false, shiftKey: false, altKey: false, repeat: false };
let iframe: HTMLIFrameElement;

beforeEach(() => {
  onKey.mockReset();
  iframe = document.createElement("iframe");
  iframe.tabIndex = 0;
  document.body.append(iframe);
  window.addEventListener("keydown", onKey);
});

afterEach(() => {
  window.removeEventListener("keydown", onKey);
  iframe.remove();
});

test("a key pressed in the sketch reaches the app as if it were pressed on the iframe", () => {
  iframe.focus();
  repeatKey(iframe, pressed);
  expect(onKey).toHaveBeenCalledOnce();
  expect(onKey.mock.calls[0][0]).toMatchObject({ ...pressed, target: iframe });
});

test("a sketch can't press keys while the focus is elsewhere", () => {
  repeatKey(iframe, pressed);
  expect(onKey).not.toHaveBeenCalled();
});
