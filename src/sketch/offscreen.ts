import type { SketchInit } from "./sketchInit";
import { buildSrcdoc, SKETCH_SANDBOX, type FrameInit } from "./srcdoc";
import { FrameController, onFrameMessage, uid, type SketchMessage } from "./bridge";

export interface OffscreenSource {
  sketchJs: string;
  styleCss?: string;
  p5?: string;
}

function mountHidden(src: OffscreenSource, init: FrameInit, width = 400, height = 400) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.tabIndex = -1;
  iframe.setAttribute("sandbox", SKETCH_SANDBOX);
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
  iframe.srcdoc = buildSrcdoc({ ...src, init });
  document.body.appendChild(iframe);
  return iframe;
}

function waitFor(frameId: string, iframe: HTMLIFrameElement, types: SketchMessage["type"][], timeoutMs: number, signal?: AbortSignal): Promise<SketchMessage> {
  return new Promise((resolve, reject) => {
    const off = onFrameMessage({ frameId, iframe }, (m) => {
      if (m.type === "error") {
        stop();
        reject(new Error(m.message || "The sketch has an error."));
      } else if (types.includes(m.type)) {
        stop();
        resolve(m);
      }
    });
    const timer = setTimeout(() => {
      stop();
      reject(new Error("The sketch took too long to draw."));
    }, timeoutMs);
    const onAbort = () => {
      stop();
      reject(signal!.reason);
    };
    signal?.addEventListener("abort", onAbort);
    function stop() {
      off();
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  });
}

let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const run = queue.then(() => {
    signal?.throwIfAborted();
    return fn();
  });
  queue = run.catch(() => undefined);
  return run;
}

/** Aborting `signal` drops the render, whether it's waiting its turn or already drawing. */
export function renderThumbnail(src: OffscreenSource, init: SketchInit, thumbWidth = 240, signal?: AbortSignal): Promise<string> {
  return serial(async () => {
    const frameId = uid("thumb");
    const iframe = mountHidden(src, { ...init, frameId, mode: "thumbnail", thumbWidth, paused: true });
    try {
      const m = await waitFor(frameId, iframe, ["thumbnail"], 15000, signal);
      return m.dataUrl!;
    } finally {
      iframe.remove();
    }
  }, signal);
}

export function renderSvg(src: OffscreenSource, init: SketchInit): Promise<string> {
  return serial(async () => {
    const frameId = uid("svg");
    const iframe = mountHidden(src, { ...init, frameId, mode: "svg", paused: true });
    try {
      const m = await waitFor(frameId, iframe, ["svg"], 60000);
      if (m.error) throw new Error(m.error);
      return m.svg!;
    } finally {
      iframe.remove();
    }
  });
}

export async function mountExportFrame(src: OffscreenSource, init: SketchInit) {
  const frameId = uid("export");
  const iframe = mountHidden(src, { ...init, frameId, mode: "export", paused: true });
  const ready = waitFor(frameId, iframe, ["firstFrame"], 30000);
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
