import type { KnobAnimation, KnobValues } from "../../runtime/tendril.d.ts";

export interface Preset {
  name: string;
  seed: number;
  params: KnobValues;
}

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
  presets?: Preset[];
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

export function indexHtml(title: string, opts: { data?: boolean; p5?: string } = {}) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <link rel="stylesheet" href="style.css" />
    <script src="${p5Cdn(opts.p5 ?? P5_VERSIONS[0])}"></script>
    <script src="tendril.js"></script>${opts.data ? '\n    <script src="data.js"></script>' : ""}
  </head>
  <body>
    <main></main>
    <script src="sketch.js"></script>
  </body>
</html>
`;
}

/** Adds data.js to a page that doesn't load it yet. A page without Tendril's script tag for tendril.js is left alone. */
export function withDataScript(html: string) {
  if (/["'](?:\.\/)?data\.js["'?]/.test(html)) return html;
  return html.replace(/^([ \t]*)<script src="tendril\.js"><\/script>/m, '$&\n$1<script src="data.js"></script>');
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

export function parseData(raw: string | undefined): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function jsonForScript(value: unknown) {
  return JSON.stringify(value ?? null).replace(/</g, "\\u003c");
}

/** The data.js a sketch's page loads, made from its data.json. Null without data that can be read. */
export function dataJs(dataJson: string | undefined) {
  const data = parseData(dataJson);
  return data === undefined ? null : `window.TENDRIL_DATA = ${jsonForScript(data)};\n`;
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
  return JSON.stringify(meta, null, 2) + "\n";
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
