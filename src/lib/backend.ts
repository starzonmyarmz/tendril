import { invoke as tauriInvoke } from "@tauri-apps/api/core";

export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export interface SketchSummary {
  id: string;
  path: string;
  meta: Record<string, unknown>;
  modified: number;
}

export interface SketchFilesResult {
  id: string;
  path: string;
  files: Record<string, string>;
}

// In a plain browser (vite dev without Tauri) the library lives in
// localStorage so the UI can still be developed and tested.
const LS_KEY = "tendril.browserLibrary";

type BrowserLibrary = Record<string, { files: Record<string, string>; modified: number; thumb: string | null }>;

function readLs(): BrowserLibrary {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || "{}");
  } catch {
    return {};
  }
}

function writeLs(lib: BrowserLibrary) {
  localStorage.setItem(LS_KEY, JSON.stringify(lib));
}

function slugify(name: string) {
  const s = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || "sketch";
}

const browserBackend: Record<string, (args: any) => unknown> = {
  library_dir: () => "~/Documents/Tendril/Sketches (browser storage)",
  list_sketches: () => {
    const lib = readLs();
    return Object.entries(lib)
      .map(([id, s]) => ({
        id,
        path: `browser://${id}`,
        meta: JSON.parse(s.files["tendril.json"] || "{}"),
        modified: s.modified,
      }))
      .sort((a, b) => b.modified - a.modified);
  },
  read_sketch_thumb: ({ id }: { id: string }) => readLs()[id]?.thumb ?? null,
  read_sketch: ({ id }: { id: string }) => {
    const s = readLs()[id];
    if (!s) throw new Error(`No sketch ${id}`);
    return { id, path: `browser://${id}`, files: s.files };
  },
  write_sketch_files: ({ id, files }: { id: string; files: Record<string, string> }) => {
    const lib = readLs();
    const s = lib[id] || { files: {}, modified: 0, thumb: null };
    s.files = { ...s.files, ...files };
    s.modified = Math.floor(Date.now() / 1000);
    lib[id] = s;
    writeLs(lib);
  },
  remove_sketch_file: ({ id, name }: { id: string; name: string }) => {
    const lib = readLs();
    if (lib[id]) delete lib[id].files[name];
    writeLs(lib);
  },
  create_sketch: ({ name, files }: { name: string; files: Record<string, string> }) => {
    const lib = readLs();
    const base = slugify(name);
    let id = base;
    let n = 2;
    while (lib[id]) id = `${base}-${n++}`;
    lib[id] = { files, modified: Math.floor(Date.now() / 1000), thumb: null };
    writeLs(lib);
    return id;
  },
  delete_sketch: ({ id }: { id: string }) => {
    const lib = readLs();
    delete lib[id];
    writeLs(lib);
  },
  write_sketch_thumb: ({ id, base64Png }: { id: string; base64Png: string }) => {
    const lib = readLs();
    if (lib[id]) lib[id].thumb = base64Png.startsWith("data:") ? base64Png : `data:image/png;base64,${base64Png}`;
    try {
      writeLs(lib);
    } catch {
      // localStorage full: thumbnails are optional
    }
  },
};

export async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (inTauri) return tauriInvoke<T>(cmd, args);
  const fn = browserBackend[cmd];
  if (!fn) throw new Error(`${cmd} is only available in the desktop app.`);
  return fn(args || {}) as T;
}

export const backend = {
  libraryDir: () => invoke<string>("library_dir"),
  listSketches: () => invoke<SketchSummary[]>("list_sketches"),
  readSketchThumb: (id: string) => invoke<string | null>("read_sketch_thumb", { id }),
  readSketch: (id: string) => invoke<SketchFilesResult>("read_sketch", { id }),
  writeSketchFiles: (id: string, files: Record<string, string>) => invoke<void>("write_sketch_files", { id, files }),
  removeSketchFile: (id: string, name: string) => invoke<void>("remove_sketch_file", { id, name }),
  createSketch: (name: string, files: Record<string, string>) => invoke<string>("create_sketch", { name, files }),
  deleteSketch: (id: string) => invoke<void>("delete_sketch", { id }),
  writeSketchThumb: (id: string, base64Png: string) => invoke<void>("write_sketch_thumb", { id, base64Png }),
  writeBinaryFile: (path: string, base64Data: string) => invoke<void>("write_binary_file", { path, base64Data }),
  writeTextFile: (path: string, contents: string) => invoke<void>("write_text_file", { path, contents }),
  readTextFile: (path: string) => invoke<string>("read_text_file", { path }),
};
