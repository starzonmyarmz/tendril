import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { KnobAnimation, KnobSchema, KnobSpec } from "../../runtime/tendril.d.ts";
import { backend } from "../lib/backend";
import { indexHtml, P5_VERSIONS, serializeMeta, type SketchMeta } from "../lib/sketchFormat";
import { actions, currentKnobs, getState, isSidebarOpen, persistMetaNow, registerLiveSender, setState } from "./store";

vi.mock("../lib/backend", () => ({
  backend: {
    listSketches: vi.fn(),
    readSketch: vi.fn(),
    readSketchThumb: vi.fn(),
    writeSketchFiles: vi.fn(),
    createSketch: vi.fn(),
    deleteSketch: vi.fn(),
    writeSketchThumb: vi.fn(),
  },
}));

const mocked = vi.mocked(backend);
const live = vi.fn();

const range = (value: number): KnobSpec => ({ type: "range", min: 0, max: 100, step: 1, value, label: "" });
const color = (value: string): KnobSpec => ({ type: "color", value, label: "" });

async function open(meta: Partial<SketchMeta> = {}, id = "sketch", files: Record<string, string> = {}) {
  mocked.readSketch.mockResolvedValueOnce({
    id,
    path: `/library/${id}`,
    files: { "sketch.js": "", ...files, "tendril.json": serializeMeta({ title: "Sketch", seed: 1, ...meta }) },
  });
  await actions.openSketch(id);
}

const meta = () => getState().current!.meta;
const savedMeta = () => JSON.parse(mocked.writeSketchFiles.mock.lastCall![1]["tendril.json"]) as SketchMeta;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
  vi.clearAllMocks();
  mocked.writeSketchFiles.mockResolvedValue();
  registerLiveSender(live);
  setState({ current: null, schema: {}, toasts: [], paused: false });
  await open();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("setSchema", () => {
  const schema: KnobSchema = { size: range(10), paper: color("#ffffff") };

  test("keeps saved values over the defaults the sketch reports on its first run", async () => {
    await open({ params: { size: 40, gone: 1 } });
    vi.clearAllMocks();
    actions.setSchema(schema, { size: 10, paper: "#ffffff" });
    expect(meta().params).toEqual({ size: 40, paper: "#ffffff" });
    expect(live).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(mocked.writeSketchFiles).not.toHaveBeenCalled();
  });

  test("applies a knob's new default when the code changes it", () => {
    actions.setSchema(schema, { size: 10, paper: "#ffffff" });
    actions.setKnob("size", 40);
    vi.runAllTimers();
    live.mockClear();

    actions.setSchema({ size: range(10), paper: color("#000000") }, { size: 10, paper: "#000000" });
    expect(meta().params).toEqual({ size: 40, paper: "#000000" });
    expect(live).toHaveBeenCalledExactlyOnceWith({ type: "setKnobs", values: { paper: "#000000" } });
    vi.runAllTimers();
    expect(savedMeta().params).toEqual({ size: 40, paper: "#000000" });
  });

  test("a new canvas size moves the knobs that depend on it, except ones someone set", () => {
    const sized = (n: number): KnobSchema => ({ x: { ...range(n), computed: true }, y: { ...range(n), computed: true } });
    actions.setSchema(sized(10), { x: 10, y: 10 });
    actions.setKnob("y", 3);
    live.mockClear();
    actions.setSchema(sized(20), { x: 10, y: 3 });
    expect(meta().params).toEqual({ x: 20, y: 3 });
    expect(live).toHaveBeenCalledExactlyOnceWith({ type: "setKnobs", values: { x: 20 } });
  });

  test("a knob the sketch already moved isn't sent back to it", () => {
    const tied = (n: number): KnobSchema => ({ x: { ...range(n), computed: true } });
    actions.setSchema(tied(10), { x: 10 });
    live.mockClear();
    actions.setSchema(tied(20), { x: 20 });
    expect(meta().params).toEqual({ x: 20 });
    expect(live).not.toHaveBeenCalled();
  });

  test("doesn't treat a sketch's first run after opening as a change", async () => {
    actions.setSchema(schema, { size: 10, paper: "#ffffff" });
    await open({ params: { size: 40, paper: "#123456" } }, "other");
    actions.setSchema(schema, { size: 10, paper: "#ffffff" });
    expect(meta().params).toEqual({ size: 40, paper: "#123456" });
  });

  test("drops values for knobs the sketch no longer has", () => {
    actions.setSchema(schema, { size: 10, paper: "#ffffff" });
    actions.setSchema({ size: range(10) }, { size: 10 });
    expect(meta().params).toEqual({ size: 10 });
  });
});

describe("currentKnobs", () => {
  test("fills values the sketch hasn't saved from the schema", async () => {
    await open({ params: { size: 40 } });
    setState({ schema: { size: range(10), count: range(3) } });
    expect(currentKnobs()).toEqual({ size: 40, count: 3 });
  });
});

describe("params and seed", () => {
  test("sends changes to the live sketch and saves them shortly after", () => {
    actions.setKnob("size", 5);
    actions.setSeed(42, { record: false });
    expect(live.mock.calls).toEqual([[{ type: "setKnobs", values: { size: 5 } }], [{ type: "setSeed", seed: 42 }]]);
    expect(mocked.writeSketchFiles).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(mocked.writeSketchFiles).toHaveBeenCalledOnce();
    expect(savedMeta()).toMatchObject({ seed: 42, params: { size: 5 } });
  });

  test("resetKnob goes back to the schema default", () => {
    setState({ schema: { size: range(10) } });
    actions.setKnob("size", 50);
    actions.resetKnob("size");
    expect(meta().params).toEqual({ size: 10 });
  });
});

describe("history", () => {
  test("puts the newest entry first and drops an identical older one", () => {
    actions.setSeed(1);
    actions.setSeed(2);
    actions.setSeed(1);
    expect(meta().history!.map((h) => h.seed)).toEqual([1, 2]);
  });

  test("keeps the 60 most recent entries", () => {
    for (let seed = 0; seed < 70; seed++) actions.setSeed(seed);
    const history = meta().history!;
    expect(history).toHaveLength(60);
    expect(history[0].seed).toBe(69);
  });

  test("saving a version says so, even when it's already there", () => {
    actions.saveVersion();
    actions.saveVersion();
    expect(meta().history).toHaveLength(1);
    expect(getState().toasts.map((t) => t.message)).toEqual(["Saved this version to History", "Saved this version to History"]);
  });

  test("saving a version does nothing without a sketch", () => {
    setState({ current: null });
    actions.saveVersion();
    expect(getState().toasts).toEqual([]);
  });

  test("restoring an entry sends its params and seed to the live sketch", () => {
    actions.setKnob("size", 5);
    live.mockClear();
    actions.restoreHistory({ seed: 9, params: { count: 2 }, at: 0 });
    expect(meta()).toMatchObject({ seed: 9, params: { size: 5, count: 2 } });
    expect(live.mock.calls).toEqual([[{ type: "setKnobs", values: { count: 2 } }], [{ type: "setSeed", seed: 9 }]]);
  });
});

describe("openSketch", () => {
  const reduceMotion = (reduce: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: reduce }));

  test("opens a sketch playing", async () => {
    reduceMotion(false);
    actions.pause();
    await open();
    expect(getState().paused).toBe(false);
  });

  test("opens a sketch paused when the system asks for reduced motion", async () => {
    reduceMotion(true);
    await open();
    expect(getState().paused).toBe(true);
  });
});

describe("animations", () => {
  const anim: KnobAnimation = { kind: "oscillate", from: 0, to: 1 };

  test("adding one resumes a paused sketch", () => {
    actions.pause();
    actions.setAnimation("size", anim);
    expect(meta().animations).toEqual({ size: anim });
    expect(getState().paused).toBe(false);
    expect(live).toHaveBeenCalledWith({ type: "setAnimations", animations: { size: anim } });
  });

  test("adding one leaves a paused sketch paused when the system asks for reduced motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    actions.pause();
    actions.setAnimation("size", anim);
    expect(getState().paused).toBe(true);
  });

  test("setting one to null removes it", () => {
    actions.setAnimation("size", anim);
    actions.setAnimation("size", null);
    expect(meta().animations).toEqual({});
  });
});

describe("updateFiles", () => {
  test("reloads the canvas and saves the files, refreshing the sketch's runtime once", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ text: async () => "runtime" })));
    await open({}, "older");
    mocked.readSketch.mockResolvedValueOnce({ id: "older", path: "", files: {} });
    mocked.writeSketchFiles.mockClear();
    const before = getState().revision;
    await actions.updateFiles({ "sketch.js": "draw()" });
    expect(getState().revision).toBe(before + 1);
    expect(getState().current!.files["sketch.js"]).toBe("draw()");
    await actions.updateFiles({ "sketch.js": "draw(1)" });
    await vi.waitFor(() => expect(mocked.writeSketchFiles).toHaveBeenCalledTimes(3));
    expect(mocked.writeSketchFiles.mock.calls).toEqual([
      ["older", { "sketch.js": "draw()" }],
      ["older", { "sketch.js": "draw(1)" }],
      ["older", { "tendril.js": "runtime" }],
    ]);
  });

  describe("refreshing a sketch's runtime", () => {
    const page = (p5: string, body = "") => `<script src="https://cdn.jsdelivr.net/npm/p5@${p5}/lib/p5.min.js"></script>${body}`;
    const refresh = async (id: string, opened: string, onDisk: string) => {
      vi.stubGlobal("fetch", vi.fn(async () => ({ text: async () => "runtime" })));
      await open({}, id, { "index.html": opened });
      mocked.readSketch.mockResolvedValueOnce({ id, path: "", files: { "index.html": onDisk } });
      await actions.updateFiles({ "sketch.js": "draw()" });
    };

    test("moves it off a p5.js Tendril doesn't have, keeping what another editor added to index.html", async () => {
      await refresh("p5-1", page("1.11.13"), page("1.11.13", "<p>mine</p>"));
      await vi.waitFor(() => expect(mocked.writeSketchFiles).toHaveBeenLastCalledWith("p5-1", { "tendril.js": expect.any(String), "index.html": page(P5_VERSIONS[0], "<p>mine</p>") }));
    });

    test("otherwise leaves index.html alone", async () => {
      await refresh("pinned", page(P5_VERSIONS[0]), page(P5_VERSIONS[0], "<p>mine</p>"));
      await vi.waitFor(() => expect(mocked.writeSketchFiles).toHaveBeenLastCalledWith("pinned", { "tendril.js": expect.any(String) }));
    });

    test("happens when index.html changes too", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => ({ text: async () => "runtime" })));
      await open({}, "with-data");
      mocked.readSketch.mockResolvedValueOnce({ id: "with-data", path: "", files: {} });
      await actions.updateFiles({ "index.html": page(P5_VERSIONS[0]) });
      await vi.waitFor(() => expect(mocked.writeSketchFiles).toHaveBeenLastCalledWith("with-data", { "tendril.js": expect.any(String) }));
    });
  });

  test("can skip the reload and the save", async () => {
    const before = getState().revision;
    await actions.updateFiles({ "sketch.js": "x" }, { reload: false, persist: false });
    expect(getState().revision).toBe(before);
    expect(mocked.writeSketchFiles).not.toHaveBeenCalled();
  });

  test("rereads the metadata when tendril.json changes on disk", async () => {
    await actions.updateFiles({ "tendril.json": serializeMeta({ title: "Renamed", seed: 5 }) }, { persist: false });
    expect(meta()).toMatchObject({ title: "Renamed", seed: 5 });
  });
});

describe("data.js", () => {
  const script = "window.TENDRIL_DATA = [1];\n";
  const page = indexHtml("Sketch", { data: true });
  const openFromLibrary = (files: Record<string, string>) => {
    setState({ current: null });
    return open({}, "older", files);
  };

  test("is saved along with new data", async () => {
    await actions.updateFiles({ "data.json": "[1]" });
    expect(mocked.writeSketchFiles).toHaveBeenCalledExactlyOnceWith("sketch", { "data.json": "[1]", "data.js": script });
  });

  test("comes with a new sketch that has data, and its page loads it", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ text: async () => "runtime" })));
    mocked.listSketches.mockResolvedValue([]);
    await actions.createSketch("Sketch", { "index.html": indexHtml("Sketch"), "data.json": "[1]" }, false);
    expect(mocked.createSketch.mock.lastCall![1]).toMatchObject({ "data.js": script, "index.html": page });
    await actions.createSketch("Sketch", {}, false);
    expect(mocked.createSketch.mock.lastCall![1]).not.toHaveProperty("data.js");
  });

  test("is added when opening a sketch made without it", async () => {
    await openFromLibrary({ "index.html": indexHtml("Sketch"), "data.json": "[1]" });
    expect(mocked.writeSketchFiles).toHaveBeenCalledExactlyOnceWith("older", { "data.js": script, "index.html": page });
  });

  test("is rewritten when data.json changed while the sketch was closed", async () => {
    await openFromLibrary({ "index.html": page, "data.json": "[1]", "data.js": "window.TENDRIL_DATA = [0];\n" });
    expect(mocked.writeSketchFiles).toHaveBeenCalledExactlyOnceWith("older", { "data.js": script });
  });

  test.each([
    ["it's up to date", { "index.html": page, "data.json": "[1]", "data.js": script }],
    ["data.json can't be read", { "index.html": page, "data.json": "[1", "data.js": script }],
    ["there's no data", { "index.html": indexHtml("Sketch") }],
  ])("isn't written on opening when %s", async (_, files) => {
    await openFromLibrary(files);
    expect(mocked.writeSketchFiles).not.toHaveBeenCalled();
  });
});

describe("persistMetaNow", () => {
  test("writes tendril.json and keeps the in-memory copy in step", async () => {
    actions.setSeed(3, { record: false });
    await persistMetaNow();
    expect(savedMeta().seed).toBe(3);
    expect(getState().current!.files["tendril.json"]).toBe(serializeMeta(meta()));
  });

  test("shows an error when the save fails", async () => {
    mocked.writeSketchFiles.mockRejectedValueOnce(new Error("disk full"));
    await persistMetaNow();
    expect(getState().toasts).toMatchObject([{ message: "Couldn’t save: disk full", tone: "error" }]);
  });
});

describe("deleteSketch", () => {
  test("deleting the open sketch opens the next one in the library", async () => {
    mocked.listSketches.mockResolvedValueOnce([{ id: "next", path: "", meta: {}, modified: 0 }]);
    mocked.readSketch.mockResolvedValueOnce({ id: "next", path: "/library/next", files: {} });
    await actions.deleteSketch("sketch");
    expect(mocked.deleteSketch).toHaveBeenCalledWith("sketch");
    expect(getState().current!.id).toBe("next");
  });

  test("forgets its thumbnail, so a new sketch with the same ID doesn't show it", async () => {
    setState({ thumbs: new Map([["sketch", "old"], ["other", "kept"]]) });
    mocked.listSketches.mockResolvedValueOnce([]);
    await actions.deleteSketch("sketch");
    expect(getState().thumbs).toEqual(new Map([["other", "kept"]]));
  });
});

describe("names of new sketches", () => {
  const titled = (...titles: string[]) => setState({ library: titles.map((title) => ({ id: title, path: "", meta: { title }, modified: 0 })) });
  const created = () => {
    const [name, files] = mocked.createSketch.mock.lastCall!;
    return [name, JSON.parse(files["tendril.json"]).title];
  };

  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ text: async () => "runtime" })));
    mocked.listSketches.mockResolvedValue([]);
  });

  test.each([
    [[], "Flow Field"],
    [["Flow Field"], "Flow Field 2"],
    [["Flow Field", "Flow Field 2"], "Flow Field 3"],
    [["Flow Field 2"], "Flow Field"],
  ])("with %j in the library, another Flow Field is called %s", async (titles, title) => {
    titled(...titles);
    await actions.createSketch("Flow Field", { "tendril.json": serializeMeta({ title: "Flow Field", seed: 4 }) }, false);
    expect(created()).toEqual([title, title]);
  });

  test("a blank sketch skips a number that's taken, as after deleting an earlier one", async () => {
    titled("Untitled No. 2", "Untitled No. 3");
    mocked.readSketch.mockResolvedValueOnce({ id: "new", path: "", files: {} });
    await actions.createBlankSketch();
    expect(created()).toEqual(["Untitled No. 4", "Untitled No. 4"]);
  });
});

describe("library", () => {
  const summary = (id: string) => ({ id, path: "", meta: {}, modified: 0 });

  test("a slow listing doesn't replace a newer one", async () => {
    let finish!: (l: ReturnType<typeof summary>[]) => void;
    mocked.listSketches.mockReturnValueOnce(new Promise((r) => (finish = r)));
    mocked.listSketches.mockResolvedValueOnce([summary("new")]);
    const slow = actions.loadLibrary();
    await actions.loadLibrary();
    finish([summary("old")]);
    await slow;
    expect(getState().library).toEqual([summary("new")]);
  });

  test("a slow listing still shows when a newer one failed", async () => {
    let finish!: (l: ReturnType<typeof summary>[]) => void;
    mocked.listSketches.mockReturnValueOnce(new Promise((r) => (finish = r)));
    mocked.listSketches.mockRejectedValueOnce(new Error("disk"));
    const slow = actions.loadLibrary();
    await actions.loadLibrary();
    finish([summary("slow")]);
    await slow;
    expect(getState().library).toEqual([summary("slow")]);
  });

  test("a thumbnail read from disk doesn't replace one just drawn", async () => {
    setState({ thumbs: new Map() });
    mocked.readSketchThumb.mockImplementationOnce(async () => {
      await actions.saveThumbnail("drawn");
      return "from disk";
    });
    await actions.loadThumb("sketch");
    expect(getState().thumbs).toEqual(new Map([["sketch", "drawn"]]));
  });
});

describe("sidebar", () => {
  const sketch = { id: "s", path: "", files: {}, meta: { title: "S", seed: 1 } };

  beforeEach(() => {
    setState({ current: sketch, browsing: false, view: "canvas", sidebarOpen: { canvas: true, blocks: false } });
  });

  test("Edit hides the library and Play brings it back", () => {
    actions.setView("blocks");
    expect(isSidebarOpen(getState())).toBe(false);
    actions.setView("canvas");
    expect(isSidebarOpen(getState())).toBe(true);
  });

  test("opening a lesson or example from the gallery in Edit hides the library", () => {
    setState({ view: "blocks", browsing: true });
    expect(isSidebarOpen(getState())).toBe(true);
    actions.setView("blocks");
    expect(isSidebarOpen(getState())).toBe(false);
  });

  test("toggling remembers the choice per view", () => {
    actions.setView("blocks");
    actions.toggleSidebar();
    actions.setView("canvas");
    actions.toggleSidebar();
    expect(getState().sidebarOpen).toEqual({ canvas: false, blocks: true });
  });
});
