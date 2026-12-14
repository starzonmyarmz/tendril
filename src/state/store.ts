import type { KnobAnimation, KnobSchema, KnobValue, KnobValues } from "../../runtime/tendril.d.ts";
import { backend, type SketchSummary } from "../lib/backend";
import { sameSize, withSize, writtenSize, type CanvasSize } from "../lib/canvasSize";
import { prefersReducedMotion } from "../lib/motion";
import {
  indexHtml,
  newSeed,
  newSketchFiles,
  parseMeta,
  serializeMeta,
  withDataScript,
  withKnownP5,
  type HistoryEntry,
  type Sketch,
  type SketchMeta,
} from "../lib/sketchFormat";
import { dataJs } from "../sketch/sketchInit";
import { createStore } from "./createStore";

export type View = "canvas" | "blocks";

export interface RuntimeState {
  time: number;
  fps: number;
  playing: boolean;
  loopSeconds: number;
  still: boolean;
  width: number;
  height: number;
  error: string | null;
  ready: boolean;
}

export interface Toast {
  id: number;
  message: string;
  tone?: "info" | "error";
  action?: ToastAction;
}

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface AppState {
  library: SketchSummary[];
  /** Library pictures read so far, by sketch ID. */
  thumbs: ReadonlyMap<string, string>;
  libraryLoaded: boolean;
  current: Sketch | null;
  revision: number;
  schema: KnobSchema;
  runtime: RuntimeState;
  view: View;
  browsing: boolean;
  sidebarOpen: Record<View, boolean>;
  panelOpen: Record<View, boolean>;
  focusMode: boolean;
  showFrameRate: boolean;
  dragging: boolean;
  speed: number;
  paused: boolean;
  dialog: string | null;
  dialogProps: Record<string, unknown>;
  paletteOpen: boolean;
  welcomeOpen: boolean;
  toasts: Toast[];
  compare: [HistoryEntry, HistoryEntry] | null;
}

const initialRuntime: RuntimeState = {
  time: 0,
  fps: 0,
  playing: false,
  loopSeconds: 0,
  still: false,
  width: 0,
  height: 0,
  error: null,
  ready: false,
};

const appStore = createStore<AppState>({
  library: [],
  thumbs: new Map(),
  libraryLoaded: false,
  current: null,
  revision: 0,
  schema: {},
  runtime: initialRuntime,
  view: "canvas",
  browsing: false,
  sidebarOpen: { canvas: true, blocks: false },
  panelOpen: { canvas: true, blocks: false },
  focusMode: false,
  showFrameRate: false,
  dragging: false,
  speed: 1,
  paused: false,
  dialog: null,
  dialogProps: {},
  paletteOpen: false,
  welcomeOpen: false,
  toasts: [],
  compare: null,
});

export function getState() {
  return appStore.get();
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  const p = typeof patch === "function" ? patch(getState()) : patch;
  appStore.set({ ...getState(), ...p });
}

export const subscribe = appStore.subscribe;

export function useStore<T>(selector: (s: AppState) => T): T {
  return appStore.use(selector);
}

// ---------- live sketch channel ----------
// The stage's live iframe registers itself here so actions can talk to it.

type LiveSender = (msg: Record<string, unknown> & { type: string }) => void;
let liveSender: LiveSender | null = null;
export function registerLiveSender(fn: LiveSender | null) {
  liveSender = fn;
}
export function sendLive(msg: Record<string, unknown> & { type: string }) {
  liveSender?.(msg);
}

// ---------- toasts ----------

let toastId = 0;
export function toast(message: string, tone: Toast["tone"] = "info", action?: ToastAction) {
  const id = ++toastId;
  setState((s) => ({ toasts: [...s.toasts, { id, message, tone, action }] }));
  const lasts = tone === "error" ? 6000 : 3200;
  setTimeout(() => dismissToast(id), action ? 8000 : lasts);
}

export function dismissToast(id: number) {
  setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

// ---------- persistence ----------

let metaTimer: ReturnType<typeof setTimeout> | null = null;
function persistMetaSoon() {
  if (metaTimer) clearTimeout(metaTimer);
  metaTimer = setTimeout(persistMetaNow, 400);
}

export async function persistMetaNow() {
  if (metaTimer) clearTimeout(metaTimer);
  metaTimer = null;
  const cur = getState().current;
  if (!cur) return;
  const json = serializeMeta(cur.meta);
  cur.files["tendril.json"] = json;
  try {
    await backend.writeSketchFiles(cur.id, { "tendril.json": json });
  } catch (e) {
    toast(`Couldn’t save: ${errorMessage(e)}`, "error");
  }
}

export function errorMessage(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

function updateMeta(fn: (m: SketchMeta) => SketchMeta, persist = true) {
  const cur = getState().current;
  if (!cur) return;
  const meta = fn(cur.meta);
  setState({ current: { ...cur, meta } });
  if (persist) persistMetaSoon();
}

const runtimeRefreshed = new Set<string>();
let runtimeSource: string | null = null;
export async function runtimeJs(): Promise<string> {
  if (runtimeSource == null) {
    runtimeSource = await fetch(`${import.meta.env.BASE_URL}tendril.js`).then((r) => r.text());
  }
  return runtimeSource as string;
}

async function refreshRuntime(id: string) {
  if (runtimeRefreshed.has(id)) return;
  runtimeRefreshed.add(id);
  try {
    const files: Record<string, string> = { "tendril.js": await runtimeJs() };
    // From disk, since edits to index.html in another editor aren't loaded while the sketch is open.
    const html = (await backend.readSketch(id)).files["index.html"] ?? "";
    if (withKnownP5(html) !== html) files["index.html"] = withKnownP5(html);
    await backend.writeSketchFiles(id, files);
  } catch {
    runtimeRefreshed.delete(id);
  }
}

/** Brings the data.js in a sketch's folder, and the page that loads it, in step with data.json. Takes the files as they are on disk. */
export async function refreshDataJs(id: string, onDisk: Record<string, string>) {
  const script = dataJs(onDisk["data.json"]);
  if (script == null) return;
  const files: Record<string, string> = {};
  if (onDisk["data.js"] !== script) files["data.js"] = script;
  const html = onDisk["index.html"] ?? "";
  if (withDataScript(html) !== html) files["index.html"] = withDataScript(html);
  if (!Object.keys(files).length) return;
  try {
    await backend.writeSketchFiles(id, files);
  } catch {
    // The app draws from data.json, and the next open tries again.
  }
}

// ---------- actions ----------

function sidebarView(s: AppState): View {
  return s.browsing || !s.current ? "canvas" : s.view;
}

export const isSidebarOpen = (s: AppState) => s.sidebarOpen[sidebarView(s)];

/** The first title no sketch in the library has, trying each number from `from`. */
function freeTitle(title: (n: number) => string, from = 1) {
  const taken = new Set(getState().library.map((s) => s.meta.title));
  let n = from;
  while (taken.has(title(n))) n++;
  return title(n);
}

let libraryLoads = 0;
let libraryShown = 0;

export const actions = {
  async loadLibrary() {
    const load = ++libraryLoads;
    try {
      const library = await backend.listSketches();
      if (load > libraryShown) {
        libraryShown = load;
        setState({ library, libraryLoaded: true });
      }
      return library;
    } catch (e) {
      toast(`Couldn’t load your library: ${errorMessage(e)}`, "error");
      setState({ libraryLoaded: true });
      return [];
    }
  },

  async loadThumb(id: string) {
    const thumb = await backend.readSketchThumb(id).catch(() => null);
    if (thumb) setState((s) => (s.thumbs.has(id) ? {} : { thumbs: new Map(s.thumbs).set(id, thumb) }));
  },

  async openSketch(id: string) {
    await persistMetaNow();
    try {
      const res = await backend.readSketch(id);
      const meta = parseMeta(res.files["tendril.json"], id);
      setState((s) => ({
        current: { id: res.id, path: res.path, files: res.files, meta },
        revision: s.revision + 1,
        schema: {},
        runtime: { ...initialRuntime },
        paused: prefersReducedMotion(),
        compare: null,
        browsing: false,
      }));
      localStorage.setItem("tendril.lastSketch", id);
      void refreshDataJs(id, res.files);
    } catch (e) {
      toast(`Couldn’t open that sketch: ${errorMessage(e)}`, "error");
    }
  },

  /** Puts the open sketch away and shows the gallery. */
  async closeSketch() {
    await persistMetaNow();
    setState({ current: null, schema: {}, runtime: { ...initialRuntime }, compare: null, browsing: true, focusMode: false, dialog: null, paletteOpen: false });
  },

  /** Adds a number to the title when another sketch has it. */
  async createSketch(wanted: string, files: Record<string, string>, open = true) {
    const title = freeTitle((n) => (n === 1 ? wanted : `${wanted} ${n}`));
    const withRuntime: Record<string, string> = { ...files, "tendril.js": await runtimeJs() };
    if (title !== wanted) withRuntime["tendril.json"] = serializeMeta({ ...parseMeta(files["tendril.json"], title), title });
    if (!withRuntime["index.html"]) withRuntime["index.html"] = indexHtml(title);
    const script = dataJs(files["data.json"]);
    if (script != null) {
      withRuntime["data.js"] = script;
      withRuntime["index.html"] = withDataScript(withRuntime["index.html"]);
    }
    const id = await backend.createSketch(title, withRuntime);
    await actions.loadLibrary();
    if (open) await actions.openSketch(id);
    return id;
  },

  async createBlankSketch() {
    const title = freeTitle((n) => `Untitled No. ${n}`, getState().library.length + 1);
    const { starterBlocksFiles } = await import("../blocks");
    const starter = starterBlocksFiles();
    const id = await actions.createSketch(title, { ...newSketchFiles(title, starter["sketch.js"]), "blocks.json": starter["blocks.json"] });
    actions.setView("blocks");
    return id;
  },

  async openExample(slug: string) {
    const base = `${import.meta.env.BASE_URL}examples/${slug}/`;
    const fetchText = (name: string) => fetch(base + name).then((r) => (r.ok ? r.text() : undefined));
    const [sketchJs, metaRaw, blocks, data, style] = await Promise.all([
      fetchText("sketch.js"),
      fetchText("tendril.json"),
      fetchText("blocks.json"),
      fetchText("data.json"),
      fetchText("style.css"),
    ]);
    if (!sketchJs) {
      toast("That example is missing its code.", "error");
      return;
    }
    const meta = parseMeta(metaRaw, slug);
    const files = newSketchFiles(meta.title, sketchJs, meta);
    if (blocks && !blocks.trimStart().startsWith("<")) files["blocks.json"] = blocks;
    if (data && !data.trimStart().startsWith("<")) files["data.json"] = data;
    if (style && !style.trimStart().startsWith("<")) files["style.css"] = style;
    return actions.createSketch(meta.title, files);
  },

  async deleteSketch(id: string) {
    if (getState().current?.id === id) await persistMetaNow();
    await backend.deleteSketch(id);
    setState((s) => ({ thumbs: new Map([...s.thumbs].filter(([key]) => key !== id)) }));
    if (getState().current?.id === id) setState({ current: null, schema: {} });
    const lib = await actions.loadLibrary();
    if (!getState().current && lib[0]) await actions.openSketch(lib[0].id);
  },

  async duplicateSketch() {
    const cur = getState().current;
    if (!cur) return;
    await persistMetaNow();
    const title = `${cur.meta.title} (copy)`;
    const meta: SketchMeta = { ...cur.meta, title, history: [], created: new Date().toISOString() };
    await actions.createSketch(title, { ...cur.files, "tendril.json": serializeMeta(meta) });
  },

  async renameSketch(title: string) {
    updateMeta((m) => ({ ...m, title }));
    await persistMetaNow();
    actions.loadLibrary();
  },

  /** Replace sketch files (e.g. blocks recompiled, or a file changed on disk) and reload the canvas. */
  async updateFiles(files: Record<string, string>, opts: { persist?: boolean; reload?: boolean } = {}) {
    const cur = getState().current;
    if (!cur) return;
    const merged = { ...cur.files, ...files };
    let meta = cur.meta;
    if (files["tendril.json"]) meta = parseMeta(files["tendril.json"], cur.meta.title);
    else if (meta.size && files["sketch.js"] != null) {
      const written = writtenSize(files["sketch.js"]);
      if (written && !sameSize(written.size, writtenSize(cur.files["sketch.js"] ?? "")?.size)) {
        meta = { ...meta, size: null };
        persistMetaSoon();
      }
    }
    setState((s) => ({
      current: { ...cur, files: merged, meta },
      revision: opts.reload === false ? s.revision : s.revision + 1,
    }));
    if (opts.persist !== false) {
      try {
        const script = dataJs(files["data.json"]);
        await backend.writeSketchFiles(cur.id, script == null ? files : { ...files, "data.js": script });
        if (files["sketch.js"] != null || files["index.html"] != null) void refreshRuntime(cur.id);
      } catch (e) {
        toast(`Couldn’t save: ${errorMessage(e)}`, "error");
      }
    }
  },

  updateMeta,

  setSchema(schema: KnobSchema, values?: KnobValues) {
    const prev = getState().schema;
    setState({ schema });
    const cur = getState().current;
    if (!cur || !values) return;
    const params = { ...values, ...(cur.meta.params || {}) };
    const changed: KnobValues = {};
    for (const [k, spec] of Object.entries(schema)) {
      if (!prev[k] || sameValue(prev[k].value, spec.value)) continue;
      if (spec.computed && !sameValue(params[k], prev[k].value)) continue;
      params[k] = changed[k] = spec.value;
    }
    for (const k of Object.keys(params)) if (!(k in schema)) delete params[k];
    const hasChanges = Object.keys(changed).length > 0;
    updateMeta((m) => ({ ...m, params }), hasChanges);
    // The runtime has already moved the knobs it works out itself, and telling it again could undo a newer change.
    const unsent = Object.fromEntries(Object.entries(changed).filter(([k, v]) => !schema[k].computed || !sameValue(values[k], v)));
    if (Object.keys(unsent).length) sendLive({ type: "setKnobs", values: unsent });
  },

  setKnob(key: string, value: KnobValue) {
    updateMeta((m) => ({ ...m, params: { ...(m.params || {}), [key]: value } }));
    sendLive({ type: "setKnobs", values: { [key]: value } });
  },

  setKnobs(values: KnobValues, opts: { record?: boolean } = {}) {
    updateMeta((m) => ({ ...m, params: { ...(m.params || {}), ...values } }));
    sendLive({ type: "setKnobs", values });
    if (opts.record) actions.recordHistory();
  },

  resetKnob(key: string) {
    const spec = getState().schema[key];
    if (spec) actions.setKnob(key, spec.value);
  },

  setSeed(seed: number, opts: { record?: boolean } = { record: true }) {
    updateMeta((m) => ({ ...m, seed }));
    sendLive({ type: "setSeed", seed });
    if (opts.record !== false) actions.recordHistory();
  },

  shuffleSeed() {
    actions.setSeed(newSeed());
  },

  recordHistory() {
    const cur = getState().current;
    if (!cur) return;
    const entry: HistoryEntry = { seed: cur.meta.seed, params: { ...(cur.meta.params || {}) }, at: Date.now() };
    updateMeta((m) => {
      const history = [entry, ...(m.history || []).filter((h) => !(h.seed === entry.seed && sameValue(h.params, entry.params)))];
      return { ...m, history: history.slice(0, 60) };
    });
  },

  /** Adds the sketch to History when someone asks for it, rather than because they changed something. */
  saveVersion() {
    if (!getState().current) return;
    actions.recordHistory();
    toast("Saved this version to History");
  },

  restoreHistory(entry: HistoryEntry) {
    updateMeta((m) => ({ ...m, seed: entry.seed, params: { ...(m.params || {}), ...entry.params } }));
    sendLive({ type: "setKnobs", values: entry.params });
    sendLive({ type: "setSeed", seed: entry.seed });
  },

  setAnimation(key: string, anim: KnobAnimation | null) {
    updateMeta((m) => {
      const animations = { ...(m.animations || {}) };
      if (anim) animations[key] = anim;
      else delete animations[key];
      return { ...m, animations };
    });
    sendLive({ type: "setAnimations", animations: getState().current?.meta.animations || {} });
    if (anim && getState().paused && !prefersReducedMotion()) actions.play();
  },

  /** Writes the size into sketch.js, or into tendril.json for `canvasSize()` to read when the code has no plain numbers to change. */
  setSize(size: CanvasSize | null) {
    const files = getState().current?.files;
    const written = size && files ? writtenSize(files["sketch.js"] ?? "") : null;
    if (files && size && written) {
      updateMeta((m) => ({ ...m, size: null }));
      void actions.updateFiles(withSize(files, written, size));
      return;
    }
    updateMeta((m) => ({ ...m, size }));
    setState((s) => ({ revision: s.revision + 1 }));
  },

  play() {
    setState({ paused: false });
    sendLive({ type: "play" });
  },
  pause() {
    setState({ paused: true });
    sendLive({ type: "pause" });
  },
  togglePlay() {
    if (getState().paused || !getState().runtime.playing) actions.play();
    else actions.pause();
  },
  step(direction: 1 | -1 = 1) {
    actions.pause();
    sendLive({ type: "step", dt: 1 / 60, direction });
  },
  scrub(time: number) {
    sendLive({ type: "setTime", time });
    setState((s) => ({ runtime: { ...s.runtime, time } }));
  },
  setSpeed(speed: number) {
    setState({ speed });
    sendLive({ type: "setSpeed", speed });
  },
  restart() {
    sendLive({ type: "restart" });
  },

  setView(view: View) {
    setState({ view, browsing: false });
  },
  toggleSidebar() {
    setState((s) => {
      const key = sidebarView(s);
      return { sidebarOpen: { ...s.sidebarOpen, [key]: !s.sidebarOpen[key] }, focusMode: false };
    });
  },
  openDialog(dialog: string, dialogProps: Record<string, unknown> = {}) {
    setState({ dialog, dialogProps, paletteOpen: false });
  },
  closeDialog() {
    setState({ dialog: null, dialogProps: {} });
  },
  togglePanel() {
    setState((s) => ({ panelOpen: { ...s.panelOpen, [s.view]: !s.panelOpen[s.view] }, focusMode: false }));
  },
  toggleFocus() {
    setState((s) => ({ focusMode: !s.focusMode }));
  },
  toggleFrameRate() {
    const showFrameRate = !getState().showFrameRate;
    localStorage.setItem("tendril.showFrameRate", showFrameRate ? "1" : "0");
    setState({ showFrameRate });
  },

  async saveThumbnail(dataUrl: string) {
    const cur = getState().current;
    if (!cur) return;
    try {
      await backend.writeSketchThumb(cur.id, dataUrl);
      setState((s) => ({ thumbs: new Map(s.thumbs).set(cur.id, dataUrl) }));
    } catch {
      // thumbnails are best-effort
    }
  },
};

function sameValue<T extends KnobValue | KnobValues>(a: T, b: T) {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function currentKnobs(): KnobValues {
  const cur = getState().current;
  const out: KnobValues = {};
  for (const [k, spec] of Object.entries(getState().schema)) out[k] = cur?.meta.params?.[k] ?? spec.value;
  return out;
}
