import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { join } from "@tauri-apps/api/path";
import { open, save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { isMac } from "../app/commands";
import { backend, inTauri, invoke } from "../lib/backend";
import { DEFAULT_STYLE, P5_CDN, escapeHtml, indexHtml, type Sketch } from "../lib/sketchFormat";
import { liveController, parseData } from "../sketch/LiveFrame";
import { mountExportFrame, renderSvg } from "../sketch/offscreen";
import { currentParams, getState, runtimeJs } from "../state/store";

export const isWindows = typeof navigator !== "undefined" && /Win/.test(navigator.platform);

export type VideoFormat = "mp4" | "webm" | "gif" | "png-sequence";

function requireSketch(): Sketch {
  const cur = getState().current;
  if (!cur) throw new Error("Open a sketch first.");
  return cur;
}

function exportParams(cur: Sketch) {
  return { ...(cur.meta.params || {}), ...currentParams() };
}

function frameInit(cur: Sketch, extra: { density?: number; time?: number } = {}) {
  return {
    seed: cur.meta.seed,
    params: exportParams(cur),
    animations: cur.meta.animations || {},
    size: cur.meta.size || null,
    data: parseData(cur.files["data.json"]),
    ...extra,
  };
}

function source(cur: Sketch) {
  return { sketchJs: cur.files["sketch.js"] || "", styleCss: cur.files["style.css"] };
}

function baseName(cur: Sketch) {
  return `${cur.id}-${cur.meta.seed}`;
}

function jsonForScript(value: unknown) {
  return JSON.stringify(value ?? null).replace(/</g, "\\u003c");
}

function scriptText(code: string) {
  return code.replace(/<\/script/gi, "<\\/script");
}

/** Lets an exported page start from the current seed and params. */
function initJs(cur: Sketch) {
  const init = {
    seed: cur.meta.seed,
    params: exportParams(cur),
    animations: cur.meta.animations || {},
    size: cur.meta.size || null,
  };
  return `window.__TENDRIL_INIT__ = ${jsonForScript(init)};`;
}

function dataJs(cur: Sketch) {
  const data = parseData(cur.files["data.json"]);
  return data === undefined ? null : `window.TENDRIL_DATA = ${jsonForScript(data)};\n`;
}

function downloadUrl(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function downloadText(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  downloadUrl(url, name);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function dataUrlBytes(dataUrl: string) {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function fetchText(path: string) {
  const res = await fetch(`${import.meta.env.BASE_URL}${path}`);
  if (!res.ok) throw new Error(`Couldn't load ${path}.`);
  return res.text();
}

export type ExportResult = { path: string } | { downloaded: true } | null;

// ---------- images ----------

export async function exportPng(scale: number): Promise<ExportResult> {
  const cur = requireSketch();
  let dataUrl: string;
  if (liveController.current) {
    dataUrl = (await liveController.current.capture(scale)).dataUrl!;
  } else {
    const frame = await mountExportFrame(source(cur), frameInit(cur, { density: scale, time: getState().runtime.time }));
    try {
      dataUrl = (await frame.controller.renderFrame(getState().runtime.time)).dataUrl!;
    } finally {
      frame.dispose();
    }
  }
  const name = `${baseName(cur)}${scale > 1 ? `@${scale}x` : ""}.png`;
  if (!inTauri) {
    downloadUrl(dataUrl, name);
    return { downloaded: true };
  }
  const path = await save({ defaultPath: name, filters: [{ name: "PNG image", extensions: ["png"] }] });
  if (!path) return null;
  await backend.writeBinaryFile(path, dataUrl);
  return { path };
}

const PIXEL_ONLY =
  /\b(loadPixels|updatePixels|blendMode|drawingContext|createGraphics|WEBGL|tint)\b|\bpixels\s*\[|(^|[^.\w])(filter|image|get|set)\s*\(/m;

/** True when the sketch uses things an SVG can't hold (pixels, filters, images, WebGL). */
export function usesPixelFeatures(sketchJs: string) {
  return PIXEL_ONLY.test(sketchJs);
}

export async function exportSvg(): Promise<ExportResult> {
  const cur = requireSketch();
  const svg = await renderSvg(source(cur), frameInit(cur, { time: getState().runtime.time }));
  const name = `${baseName(cur)}.svg`;
  if (!inTauri) {
    downloadText(svg, name, "image/svg+xml");
    return { downloaded: true };
  }
  const path = await save({ defaultPath: name, filters: [{ name: "SVG image", extensions: ["svg"] }] });
  if (!path) return null;
  await backend.writeTextFile(path, svg);
  return { path };
}

// ---------- video ----------

export function findFfmpeg() {
  if (!inTauri) return Promise.resolve(null);
  return invoke<string | null>("find_ffmpeg");
}

export interface VideoOptions {
  format: VideoFormat;
  seconds: number;
  fps: number;
  scale: number;
}

export interface VideoJob {
  cancelled: boolean;
  onProgress: (done: number, total: number) => void;
}

const VIDEO_FILTERS: Record<Exclude<VideoFormat, "png-sequence">, { name: string; ext: string }> = {
  mp4: { name: "MP4 video", ext: "mp4" },
  webm: { name: "WebM video", ext: "webm" },
  gif: { name: "GIF animation", ext: "gif" },
};

export async function exportVideo(opts: VideoOptions, job: VideoJob): Promise<ExportResult> {
  const cur = requireSketch();
  const total = Math.max(1, Math.round(opts.seconds * opts.fps));
  let target: string | null;
  if (opts.format === "png-sequence") {
    const picked = await open({ directory: true, title: "Choose a folder for the frames" });
    target = typeof picked === "string" ? picked : null;
  } else {
    const f = VIDEO_FILTERS[opts.format];
    target = await save({ defaultPath: `${baseName(cur)}.${f.ext}`, filters: [{ name: f.name, extensions: [f.ext] }] });
  }
  if (!target) return null;

  const frame = await mountExportFrame(source(cur), frameInit(cur, { density: opts.scale }));
  let session: number | null = null;
  try {
    if (opts.format !== "png-sequence") {
      session = await invoke<number>("video_start", { path: target, fps: opts.fps, format: opts.format });
    }
    let pending: Promise<unknown> = Promise.resolve();
    for (let i = 0; i < total; i++) {
      if (job.cancelled) break;
      const dataUrl = (await frame.controller.renderFrame(i / opts.fps)).dataUrl!;
      await pending;
      if (session != null) {
        pending = tauriInvoke("video_frame", dataUrlBytes(dataUrl), { headers: { "x-session": String(session) } });
      } else {
        const name = `frame-${String(i + 1).padStart(4, "0")}.png`;
        pending = join(target, name).then((p) => backend.writeBinaryFile(p, dataUrl));
      }
      job.onProgress(i + 1, total);
    }
    await pending;
    if (job.cancelled) {
      if (session != null) await invoke("video_cancel", { session });
      return null;
    }
    if (session != null) await invoke<string>("video_finish", { session });
    session = null;
    return { path: target };
  } catch (e) {
    if (session != null) await invoke("video_cancel", { session }).catch(() => undefined);
    throw e;
  } finally {
    frame.dispose();
  }
}

// ---------- web ----------

export async function exportFolder(): Promise<ExportResult> {
  const cur = requireSketch();
  if (!inTauri) throw new Error("Exporting a folder needs the desktop app. Try a single HTML file instead.");
  const picked = await open({ directory: true, title: "Choose where to put the sketch folder" });
  if (typeof picked !== "string") return null;
  const dir = await join(picked, cur.id);
  const data = dataJs(cur);
  const html = indexHtml(cur.meta.title, { data: data != null }).replace(
    '<script src="tendril.js"></script>',
    `<script>${initJs(cur)}</script>\n    <script src="tendril.js"></script>`,
  );
  const files: Record<string, string> = {
    "index.html": html,
    "sketch.js": cur.files["sketch.js"] || "",
    "style.css": cur.files["style.css"] || DEFAULT_STYLE,
    "tendril.js": await runtimeJs(),
  };
  if (data != null) files["data.js"] = data;
  for (const [name, contents] of Object.entries(files)) {
    await backend.writeTextFile(await join(dir, name), contents);
  }
  return { path: dir };
}

export async function singleHtml(cur: Sketch) {
  const [p5, gui, runtime] = await Promise.all([
    fetchText("vendor/p5.min.js"),
    fetchText("vendor/lil-gui.umd.min.js"),
    runtimeJs(),
  ]);
  const data = dataJs(cur);
  const css = (cur.files["style.css"] || DEFAULT_STYLE).replace(/<\/style/gi, "<\\/style");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(cur.meta.title)}</title>
    <style>
${css}
    </style>
    <script>${scriptText(p5)}</script>
    <script>${scriptText(gui)}</script>
    <script>${scriptText(initJs(cur))}</script>
    <script>${scriptText(runtime)}</script>${data != null ? `\n    <script>${scriptText(data)}</script>` : ""}
  </head>
  <body>
    <main></main>
    <script>
${scriptText(cur.files["sketch.js"] || "")}
    </script>
  </body>
</html>
`;
}

export async function exportSingleHtml(): Promise<ExportResult> {
  const cur = requireSketch();
  const html = await singleHtml(cur);
  const name = `${cur.id}.html`;
  if (!inTauri) {
    downloadText(html, name, "text/html");
    return { downloaded: true };
  }
  const path = await save({ defaultPath: name, filters: [{ name: "Web page", extensions: ["html"] }] });
  if (!path) return null;
  await backend.writeTextFile(path, html);
  return { path };
}

export async function exportCodePen() {
  const cur = requireSketch();
  const runtime = await runtimeJs();
  const data = dataJs(cur);
  const js = [initJs(cur), runtime, data, cur.files["sketch.js"] || ""].filter((s) => s != null).join("\n\n");
  const payload = JSON.stringify({
    title: cur.meta.title,
    html: "<main></main>",
    css: cur.files["style.css"] || DEFAULT_STYLE,
    js,
    js_external: P5_CDN,
  });
  if (inTauri) {
    await invoke("open_codepen", { data: payload });
    return;
  }
  const form = document.createElement("form");
  form.action = "https://codepen.io/pen/define";
  form.method = "POST";
  form.target = "_blank";
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = "data";
  input.value = payload;
  form.appendChild(input);
  document.body.appendChild(form);
  form.submit();
  form.remove();
}

// ---------- open the sketch folder ----------

export function revealLabel() {
  if (isMac) return "Reveal in Finder";
  if (isWindows) return "Show in Explorer";
  return "Show in file manager";
}

export async function revealSketch() {
  const cur = requireSketch();
  if (!inTauri) throw new Error("Showing the folder needs the desktop app.");
  await revealItemInDir(await join(cur.path, "sketch.js"));
}

export async function revealPath(path: string) {
  if (inTauri) await revealItemInDir(path);
}

