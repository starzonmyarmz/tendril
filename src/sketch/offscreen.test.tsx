import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { renderThumbnail } from "./offscreen";

const { mounted } = vi.hoisted(() => ({ mounted: [] as string[] }));
vi.mock("./srcdoc", () => ({
  SKETCH_SANDBOX: "allow-scripts",
  buildSrcdoc: ({ init }: { init: { frameId: string } }) => {
    mounted.push(init.frameId);
    return "";
  },
}));

const init = { seed: 1, params: {}, animations: {}, size: null };
const frames = () => document.querySelectorAll("iframe").length;
const settle = () => new Promise((r) => setTimeout(r));

function draw(signal?: AbortSignal) {
  return renderThumbnail({ sketchJs: "" }, init, 100, signal);
}

function answer(frameId: string, source: MessageEventSource | null = document.querySelector("iframe")!.contentWindow) {
  window.dispatchEvent(new MessageEvent("message", { data: { source: "tendril-sketch", frameId, type: "thumbnail", dataUrl: `drawn ${frameId}` }, source }));
}

beforeEach(() => void (mounted.length = 0));
afterEach(() => expect(frames()).toBe(0));

describe("renderThumbnail", () => {
  test("draws one sketch at a time", async () => {
    const a = draw();
    const b = draw();
    await settle();
    expect(mounted).toHaveLength(1);
    answer(mounted[0]);
    await expect(a).resolves.toBe(`drawn ${mounted[0]}`);
    await settle();
    expect(mounted).toHaveLength(2);
    answer(mounted[1]);
    await b;
  });

  test("draws in a page that can't reach the app's, and takes an answer only from that page", async () => {
    const picture = draw();
    const taken = vi.fn();
    void picture.then(taken);
    await settle();
    expect(document.querySelector("iframe")).toHaveAttribute("sandbox", "allow-scripts");
    answer(mounted[0], window);
    await settle();
    expect(taken).not.toHaveBeenCalled();
    answer(mounted[0]);
    await picture;
  });

  test("a render dropped while it waits never mounts", async () => {
    const abort = new AbortController();
    const a = draw();
    const b = draw(abort.signal);
    const c = draw();
    b.catch(() => undefined);
    await settle();
    abort.abort();
    answer(mounted[0]);
    await a;
    await expect(b).rejects.toThrow();
    await settle();
    expect(mounted).toHaveLength(2);
    answer(mounted[1]);
    await expect(c).resolves.toBe(`drawn ${mounted[1]}`);
  });

  test("a render dropped while it draws makes way for the next", async () => {
    const abort = new AbortController();
    const a = draw(abort.signal);
    const b = draw();
    await settle();
    expect(frames()).toBe(1);
    abort.abort();
    await expect(a).rejects.toThrow();
    await settle();
    expect(mounted).toHaveLength(2);
    answer(mounted[1]);
    await b;
  });
});
