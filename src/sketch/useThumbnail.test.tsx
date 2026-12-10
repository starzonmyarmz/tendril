import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Sketch } from "../lib/sketchFormat";
import { renderThumbnail } from "./offscreen";
import { useThumbnail } from "./useThumbnail";

vi.mock("./offscreen", () => ({ renderThumbnail: vi.fn() }));

const render = vi.mocked(renderThumbnail);

let n = 0;
let base: Sketch;

beforeEach(() => {
  base = { id: `sketch-${++n}`, path: "", files: { "sketch.js": "draw()" }, meta: { title: "Sketch", seed: 1 } };
  render.mockReset().mockImplementation(async () => `image-${render.mock.calls.length}`);
});

async function show(sketch: Sketch | null) {
  const hook = renderHook(({ s }) => useThumbnail(s, 1, undefined), { initialProps: { s: sketch } });
  await act(async () => {});
  return {
    url: () => hook.result.current,
    unmount: hook.unmount,
    async change(s: Sketch | null) {
      hook.rerender({ s });
      await act(async () => {});
    },
  };
}

describe("useThumbnail", () => {
  test("draws once and reuses the picture for the same sketch", async () => {
    const thumb = await show(base);
    expect(thumb.url()).toBe("image-1");
    await thumb.change({ ...base, files: { ...base.files }, meta: { ...base.meta, title: "Renamed" } });
    expect((await show(base)).url()).toBe("image-1");
    expect(render).toHaveBeenCalledOnce();
  });

  test.each<[string, (s: Sketch) => Sketch]>([
    ["the code", (s) => ({ ...s, files: { ...s.files, "sketch.js": "draw(2)" } })],
    ["the style", (s) => ({ ...s, files: { ...s.files, "style.css": "main {}" } })],
    ["the data", (s) => ({ ...s, files: { ...s.files, "data.json": "[1]" } })],
    ["the canvas size", (s) => ({ ...s, meta: { ...s.meta, size: [100, 200] } })],
    ["an animation", (s) => ({ ...s, meta: { ...s.meta, animations: { size: { kind: "oscillate", from: 0, to: 1, period: 4 } } } })],
  ])("draws again when %s changes", async (_, change) => {
    const thumb = await show(base);
    await thumb.change(change(base));
    expect(render).toHaveBeenCalledTimes(2);
    expect(thumb.url()).toBe("image-2");
  });
});
