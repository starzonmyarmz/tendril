import { buildSrcdoc, type FrameInit } from "./srcdoc";
import { FrameController, onFrameMessage, uid, type SketchMessage } from "./bridge";

export interface OffscreenSource {
  sketchJs: string;
  styleCss?: string;
}

type OffscreenInit = Omit<FrameInit, "frameId" | "mode">;

function mountHidden(src: OffscreenSource, init: FrameInit, width = 400, height = 400) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.tabIndex = -1;
  Object.assign(iframe.style, {
    position: "fixed",
    left: "-10000px",
    top: "0",
    width: `${width}px`,
    height: `${height}px`,
    border: "0",
    visibility: "hidden",
    pointerEvents: "none",
  });
  iframe.srcdoc = buildSrcdoc({ sketchJs: src.sketchJs, styleCss: src.styleCss, init });
  document.body.appendChild(iframe);
  return iframe;
}

function waitFor(frameId: string, types: SketchMessage["type"][], timeoutMs: number): Promise<SketchMessage> {
  return new Promise((resolve, reject) => {
    const off = onFrameMessage(frameId, (m) => {
      if (m.type === "error") {
        off();
        clearTimeout(timer);
        reject(new Error(m.message || "The sketch has an error."));
      } else if (types.includes(m.type)) {
        off();
        clearTimeout(timer);
        resolve(m);
      }
    });
    const timer = setTimeout(() => {
      off();
      reject(new Error("The sketch took too long to draw."));
    }, timeoutMs);
  });
}

let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

export function renderThumbnail(src: OffscreenSource, init: OffscreenInit, thumbWidth = 240): Promise<string> {
  return serial(async () => {
    const frameId = uid("thumb");
    const iframe = mountHidden(src, { ...init, frameId, mode: "thumbnail", thumbWidth, paused: true });
    try {
      const m = await waitFor(frameId, ["thumbnail"], 15000);
      return m.dataUrl!;
    } finally {
      iframe.remove();
    }
  });
}

export function renderSvg(src: OffscreenSource, init: OffscreenInit): Promise<string> {
  return serial(async () => {
    const frameId = uid("svg");
    const iframe = mountHidden(src, { ...init, frameId, mode: "svg", paused: true });
    try {
      const m = await waitFor(frameId, ["svg"], 60000);
      if (m.error) throw new Error(m.error);
      return m.svg!;
    } finally {
      iframe.remove();
    }
  });
}

export async function mountExportFrame(src: OffscreenSource, init: OffscreenInit) {
  const frameId = uid("export");
  const ready = waitFor(frameId, ["firstFrame"], 30000);
  const iframe = mountHidden(src, { ...init, frameId, mode: "export", paused: true });
  const controller = new FrameController(frameId);
  controller.iframe = iframe;
  try {
    await ready;
  } catch (e) {
    iframe.remove();
    throw e;
  }
  return {
    controller,
    dispose: () => iframe.remove(),
  };
}
