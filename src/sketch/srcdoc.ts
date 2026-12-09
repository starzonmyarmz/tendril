import type { ParamAnimation, ParamValues } from "../../runtime/tendril.d.ts";

export type FrameMode = "live" | "thumbnail" | "svg" | "export";

export interface FrameInit {
  frameId: string;
  mode: FrameMode;
  seed: number;
  params: ParamValues;
  animations: Record<string, ParamAnimation>;
  size: [number, number] | null;
  data?: unknown;
  time?: number;
  paused?: boolean;
  density?: number;
  thumbWidth?: number;
  requestId?: string;
}

const base = new URL(import.meta.env.BASE_URL, window.location.href).href;

const FRAME_STYLE = `html,body{margin:0;height:100%;overflow:hidden;background:transparent}
main{display:grid;place-items:center;height:100%}
canvas,svg{display:block;width:100% !important;height:100% !important;object-fit:contain}`;

function jsonForScript(value: unknown) {
  return JSON.stringify(value ?? null).replace(/</g, "\\u003c");
}

function scriptText(code: string) {
  return code.replace(/<\/script/gi, "<\\/script");
}

export function buildSrcdoc(opts: { sketchJs: string; styleCss?: string; init: FrameInit }) {
  const { sketchJs, styleCss, init } = opts;
  const svg = init.mode === "svg" ? `<script src="${base}vendor/p5.svg.js"></script>` : "";
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<base href="${base}">
<style>${(styleCss || "").replace(/<\/style/gi, "")}</style>
<style>${FRAME_STYLE}</style>
<script>window.__TENDRIL_INIT__ = ${jsonForScript(init)};</script>
<script src="${base}vendor/p5.min.js"></script>
${svg}
<script src="${base}tendril.js"></script>
</head>
<body>
<main></main>
<script>
${scriptText(sketchJs)}
//# sourceURL=sketch.js
</script>
</body>
</html>`;
}
