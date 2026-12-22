import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { Stage } from "../app/Stage";
import { getState, setState } from "../state/store";

vi.mock("../lib/backend", () => ({ backend: { writeSketchFiles: vi.fn(async () => {}) } }));
vi.mock("../app/VariationStrip", () => ({ VariationStrip: () => null }));

function sketchIsReady(width: unknown, height: unknown) {
  const iframe = screen.getByTitle<HTMLIFrameElement>("Sketch");
  const frameId = /"frameId":"([^"]+)"/.exec(iframe.getAttribute("srcdoc")!)![1];
  act(() => {
    window.dispatchEvent(new MessageEvent("message", { data: { source: "tendril-sketch", type: "ready", frameId, width, height }, source: iframe.contentWindow }));
  });
}

beforeEach(() => {
  setState((s) => ({
    current: { id: "sketch", path: "", files: { "sketch.js": "" }, meta: { title: "Sketch", seed: 1 } },
    compare: null,
    runtime: { ...s.runtime, width: 0, height: 0, ready: false },
  }));
});

test("the sketch's page can't reach the app's", () => {
  render(<Stage />);
  expect(screen.getByTitle("Sketch")).toHaveAttribute("sandbox", "allow-scripts");
});

test("a sketch can still copy and find where it is, but not read what was copied", () => {
  render(<Stage />);
  const allowed = screen.getByTitle("Sketch").getAttribute("allow")!.split("; ");
  expect(allowed).toEqual(expect.arrayContaining(["clipboard-write", "geolocation"]));
  expect(allowed).not.toContain("clipboard-read");
});

describe("the size a sketch reports", () => {
  test("is kept when it's made of numbers", () => {
    render(<Stage />);
    sketchIsReady(1080, 1350);
    expect(getState().runtime).toMatchObject({ ready: true, width: 1080, height: 1350 });
  });

  test.each([
    ["an object", { paper: "#f4f2ee" }],
    ["a color", "#f4f2ee"],
    ["not a number", NaN],
    ["endless", Infinity],
  ])("doesn't take the app down when its height is %s", (_, height) => {
    render(<Stage />);
    sketchIsReady(1080, height);
    expect(screen.getByRole("region", { name: "Canvas" })).toBeInTheDocument();
    expect(getState().runtime).toMatchObject({ ready: true, width: 1080, height: 0 });
  });
});
