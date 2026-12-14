import type { KnobAnimation, KnobValues } from "../../runtime/tendril.d.ts";
import { jsonFile } from "./jsonFile";

export interface HistoryEntry {
  seed: number;
  params: KnobValues;
  at: number;
  thumb?: string;
}

export interface SketchMeta {
  title: string;
  /** Set on sketches made as block sketches before every sketch could be shown as blocks. */
  kind?: "code" | "blocks";
  created?: string;
  seed: number;
  params?: KnobValues;
  animations?: Record<string, KnobAnimation>;
  history?: HistoryEntry[];
  favorites?: number[];
  techniques?: string[];
  description?: string;
  size?: [number, number] | null;
  number?: number;
  /** Name of the file data.json was loaded from. */
  dataFile?: string;
}

export interface Sketch {
  id: string;
  path: string;
  files: Record<string, string>;
  meta: SketchMeta;
}

/** The p5.js versions Tendril comes with, newest first. New sketches start on the newest, and each sketch stays on its own. */
export const P5_VERSIONS = ["2.4.0"];

const P5_SCRIPT = /https:\/\/cdn\.jsdelivr\.net\/npm\/p5@([^/"]+)\/lib\/p5(?:\.min)?\.js/;

const p5Cdn = (version: string) => `https://cdn.jsdelivr.net/npm/p5@${version}/lib/p5.min.js`;

/** The p5.js a sketch runs: the one its index.html loads, or the newest if Tendril doesn't have that one. */
export function p5Version(indexHtml: string | undefined, versions = P5_VERSIONS) {
  const named = indexHtml && P5_SCRIPT.exec(indexHtml)?.[1];
  return named && versions.includes(named) ? named : versions[0];
}

export function withKnownP5(html: string, versions = P5_VERSIONS) {
  return html.replace(P5_SCRIPT, p5Cdn(p5Version(html, versions)));
}

export function frameSource({ files }: Pick<Sketch, "files">) {
  return { sketchJs: files["sketch.js"] || "", styleCss: files["style.css"], p5: p5Version(files["index.html"]) };
}

export const DEFAULT_STYLE = `html,
body {
  margin: 0;
  height: 100%;
  background: #f4f2ee;
}

main {
  display: grid;
  place-items: center;
  min-height: 100%;
}

canvas {
  display: block;
  max-width: 100vw;
  max-height: 100vh;
  width: auto !important;
  height: auto !important;
}
`;

/** What each script on a sketch's page is for, as HTML comments. */
export const SCRIPT_NOTES = {
  p5: "<!-- p5.js, the library that draws on the canvas -->",
  gui: "<!-- lil-gui, the panel that holds the knobs -->",
  init: "<!-- The seed, knob values and canvas size the sketch opens with -->",
  runtime: "<!-- What Tendril adds to p5.js: knobs, seeds and loops -->",
  data: "<!-- The data the sketch draws from -->",
  sketch: "<!-- The sketch itself: change this code to change the artwork -->",
};

const DATA_SCRIPT = [SCRIPT_NOTES.data, '<script src="data.js"></script>'];

/** `init` is a script to run before tendril.js. */
export function indexHtml(title: string, opts: { data?: boolean; p5?: string; init?: string } = {}) {
  const head = [
    SCRIPT_NOTES.p5,
    `<script src="${p5Cdn(opts.p5 ?? P5_VERSIONS[0])}"></script>`,
    ...(opts.init ? [SCRIPT_NOTES.init, `<script>${opts.init}</script>`] : []),
    SCRIPT_NOTES.runtime,
    '<script src="tendril.js"></script>',
    ...(opts.data ? DATA_SCRIPT : []),
  ];
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <link rel="stylesheet" href="style.css" />
    ${head.join("\n    ")}
  </head>
  <body>
    <main></main>
    ${SCRIPT_NOTES.sketch}
    <script src="sketch.js"></script>
  </body>
</html>
`;
}

/** Adds data.js to a page that doesn't load it yet. A page without Tendril's script tag for tendril.js is left alone. */
export function withDataScript(html: string) {
  if (/["'](?:\.\/)?data\.js["'?]/.test(html)) return html;
  return html.replace(/^([ \t]*)<script src="tendril\.js"><\/script>/m, ["$&", ...DATA_SCRIPT].join("\n$1"));
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

export function newSeed() {
  return Math.floor(Math.random() * 100000);
}

export function parseMeta(raw: string | undefined, fallbackTitle: string): SketchMeta {
  let m: Partial<SketchMeta> = {};
  try {
    m = raw ? JSON.parse(raw) : {};
  } catch {
    m = {};
  }
  return {
    ...m,
    title: m.title || fallbackTitle,
    seed: typeof m.seed === "number" ? m.seed : newSeed(),
  };
}

export function serializeMeta(meta: SketchMeta) {
  return jsonFile(meta);
}

export function newSketchFiles(title: string, sketchJs: string, meta: Partial<SketchMeta> = {}): Record<string, string> {
  const full: SketchMeta = {
    seed: newSeed(),
    ...meta,
    title,
    created: new Date().toISOString(),
  };
  return {
    "index.html": indexHtml(title),
    "sketch.js": sketchJs,
    "style.css": DEFAULT_STYLE,
    "tendril.json": serializeMeta(full),
  };
}
