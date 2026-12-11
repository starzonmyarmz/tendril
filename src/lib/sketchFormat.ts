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

/** The p5.js every sketch runs on, in the app and in its own index.html. */
export const P5_CDN = "https://cdn.jsdelivr.net/npm/p5@2.4.0/lib/p5.min.js";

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

export function indexHtml(title: string, opts: { data?: boolean } = {}) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <link rel="stylesheet" href="style.css" />
    <script src="${P5_CDN}"></script>
    <script src="tendril.js"></script>${opts.data ? '\n    <script src="data.js"></script>' : ""}
  </head>
  <body>
    <main></main>
    <script src="sketch.js"></script>
  </body>
</html>
`;
}

/** An index.html that loads the p5.js Tendril runs, whichever version it named before. */
export function withCurrentP5(html: string) {
  return html.replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/p5@[^/"]+\/lib\/p5(\.min)?\.js/, P5_CDN);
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
