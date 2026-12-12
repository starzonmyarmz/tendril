import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Sketch } from "../lib/sketchFormat";
import { renderThumbnail } from "./offscreen";
import { useThumbnail } from "./useThumbnail";

vi.mock("./offscreen", () => ({ renderThumbnail: vi.fn() }));

const render = vi.mocked(renderThumbnail);

let n = 0;
let base: Sketch;

const settle = () => act(() => vi.advanceTimersByTimeAsync(1000));

afterEach(() => void vi.useRealTimers());

beforeEach(() => {
  vi.useFakeTimers();
  base = { id: `sketch-${++n}`, path: "", files: { "sketch.js": "draw()" }, meta: { title: "Sketch", seed: 1 } };
  render.mockReset().mockImplementation(async () => `image-${render.mock.calls.length}`);
});

async function show(sketch: Sketch | null) {
  const hook = renderHook(({ s }) => useThumbnail(s, 1, undefined), { initialProps: { s: sketch } });
  await settle();
  return {
    url: () => hook.result.current,
    unmount: hook.unmount,
    async change(s: Sketch | null) {
      hook.rerender({ s });
      await settle();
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

  test("stops drawing a picture nobody needs anymore", async () => {
    render.mockReturnValue(new Promise(() => {}));
    const thumb = await show(base);
    const first = render.mock.calls[0][3]!;
    await thumb.change({ ...base, files: { "sketch.js": "draw(2)" } });
    expect(first.aborted).toBe(true);

    const second = render.mock.calls[1][3]!;
    expect(second.aborted).toBe(false);
    thumb.unmount();
    expect(second.aborted).toBe(true);
  });

  test("draws once when changes come in quick succession, like while dragging", async () => {
    const { rerender } = renderHook(({ s }) => useThumbnail(s, 1, undefined), { initialProps: { s: base } });
    await settle();
    for (const code of ["a()", "b()", "c()"]) rerender({ s: { ...base, files: { "sketch.js": code } } });
    await settle();
    expect(render.mock.calls.map(([src]) => src.sketchJs)).toEqual(["draw()", "c()"]);
  });

  test("keeps its picture up while the sketch changes", async () => {
    const thumb = await show(base);
    render.mockReturnValue(new Promise(() => {}));
    await thumb.change({ ...base, files: { "sketch.js": "draw(2)" } });
    expect(thumb.url()).toBe("image-1");
  });

  test("follows the sketch's knobs when it isn't given any, keeping its picture up meanwhile", async () => {
    const withSize = (size: number): Sketch => ({ ...base, meta: { ...base.meta, params: { size } } });
    const thumb = await show(withSize(10));
    expect(render.mock.lastCall![1].params).toEqual({ size: 10 });

    let finish = (_: string) => {};
    render.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await thumb.change(withSize(20));
    expect(render.mock.lastCall![1].params).toEqual({ size: 20 });
    expect(thumb.url()).toBe("image-1");

    await act(async () => finish("image-2"));
    expect(thumb.url()).toBe("image-2");
  });

  test("doesn't show one seed's picture for another", async () => {
    const { result, rerender } = renderHook(({ seed }) => useThumbnail(base, seed, undefined), { initialProps: { seed: 1 } });
    await settle();
    expect(result.current).toBe("image-1");
    render.mockReturnValue(new Promise(() => {}));
    rerender({ seed: 2 });
    expect(result.current).toBeNull();
  });

  test("puts off drawing while there's no sketch, keeping the last picture", async () => {
    const thumb = await show(base);
    await thumb.change(null);
    expect(thumb.url()).toBe("image-1");
    expect(render).toHaveBeenCalledOnce();
  });
});
