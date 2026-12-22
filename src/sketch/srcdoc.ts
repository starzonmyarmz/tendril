import type { KnobAnimation, KnobValues } from "../../runtime/tendril.d.ts";
import { P5_VERSIONS } from "../lib/sketchFormat";
import { jsonForScript, scriptText } from "./sketchInit";

export type FrameMode = "live" | "thumbnail" | "svg" | "export";

export interface FrameInit {
  frameId: string;
  mode: FrameMode;
  seed: number;
  params: KnobValues;
  animations: Record<string, KnobAnimation>;
  size: [number, number] | null;
  data?: unknown;
  time?: number;
  paused?: boolean;
  density?: number;
  thumbWidth?: number;
  requestId?: string;
  /** `app` are the keys the app uses with ⌘ or Ctrl. When `sketch` is set, the sketch keeps plain keys to itself. */
  keys?: { app: string[]; sketch: boolean };
}

/**
 * A sketch can be anyone's code. Without allow-same-origin its page can't reach the app's, which can read and write files.
 * Every iframe that runs a sketch needs this.
 */
export const SKETCH_SANDBOX = "allow-scripts";

const base = new URL(import.meta.env.BASE_URL, window.location.href).href;

const FRAME_STYLE = `html,body{margin:0;height:100%;overflow:hidden;background:transparent}
main{display:grid;place-items:center;height:100%}
canvas,svg{display:block;width:100% !important;height:100% !important;object-fit:contain}`;

export function buildSrcdoc(opts: { sketchJs: string; styleCss?: string; p5?: string; init: FrameInit }) {
  const { sketchJs, styleCss, p5 = P5_VERSIONS[0], init } = opts;
  // The code starts right after its script tag, so engines that count from there agree with sketch.js.
  const beforeCode = (codeLine: number) => `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<base href="${base}">
<style>${(styleCss || "").replace(/<\/style/gi, "")}</style>
<style>${FRAME_STYLE}</style>
<script>window.__TENDRIL_INIT__ = ${jsonForScript({ ...init, codeLine })};</script>
<script src="${base}vendor/p5-${p5}.min.js"></script>
<script src="${base}tendril.js"></script>
</head>
<body>
<main></main>
<script>`;
  const codeLine = beforeCode(0).split(/\r\n?|\n/).length;
  return `${beforeCode(codeLine)}${scriptText(sketchJs)}
//# sourceURL=sketch.js
</script>
</body>
</html>`;
}
