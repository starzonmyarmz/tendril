import type { KnobSchema, KnobValues } from "../../runtime/tendril.d.ts";

export interface SketchMessage {
  source: "tendril-sketch";
  frameId: string;
  type: "ready" | "schema" | "loop" | "tick" | "error" | "contextmenu" | "firstFrame" | "thumbnail" | "svg" | "frame";
  schema?: KnobSchema;
  values?: KnobValues;
  loopSeconds?: number;
  still?: boolean;
  seconds?: number;
  width?: number;
  height?: number;
  time?: number;
  fps?: number;
  x?: number;
  y?: number;
  frameCount?: number;
  playing?: boolean;
  message?: string;
  line?: number;
  dataUrl?: string;
  svg?: string;
  error?: string;
  requestId?: string;
}

type Handler = (m: SketchMessage) => void;

const handlers = new Map<string, Set<Handler>>();
let listening = false;

function ensureListening() {
  if (listening) return;
  listening = true;
  window.addEventListener("message", (ev) => {
    const m = ev.data as SketchMessage;
    if (!m || m.source !== "tendril-sketch" || !m.frameId) return;
    handlers.get(m.frameId)?.forEach((h) => h(m));
  });
}

export function onFrameMessage(frameId: string, handler: Handler) {
  ensureListening();
  let set = handlers.get(frameId);
  if (!set) handlers.set(frameId, (set = new Set()));
  set.add(handler);
  return () => {
    set!.delete(handler);
    if (!set!.size) handlers.delete(frameId);
  };
}

let counter = 0;
export function uid(prefix = "f") {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter}`;
}

export type HostMessage =
  | { type: "setKnobs"; values: KnobValues }
  | { type: "setSeed"; seed: number }
  | { type: "setAnimations"; animations: Record<string, unknown> }
  | { type: "play" }
  | { type: "pause" }
  | { type: "step"; dt?: number; direction?: 1 | -1 }
  | { type: "setTime"; time: number; replay?: boolean }
  | { type: "setSpeed"; speed: number }
  | { type: "restart" }
  | { type: "capture"; scale?: number; requestId: string; time?: number }
  | { type: "renderFrame"; time: number; requestId: string };

export class FrameController {
  iframe: HTMLIFrameElement | null = null;
  constructor(public frameId: string) {}

  send(msg: HostMessage) {
    this.iframe?.contentWindow?.postMessage({ source: "tendril-host", ...msg }, "*");
  }

  request(msg: HostMessage & { requestId: string }, timeoutMs = 30000): Promise<SketchMessage> {
    return new Promise((resolve, reject) => {
      const off = onFrameMessage(this.frameId, (m) => {
        if (m.requestId === msg.requestId && (m.type === "frame" || m.type === "svg")) {
          off();
          clearTimeout(timer);
          if (m.error) reject(new Error(m.error));
          else resolve(m);
        }
      });
      const timer = setTimeout(() => {
        off();
        reject(new Error("The sketch took too long to respond."));
      }, timeoutMs);
      this.send(msg);
    });
  }

  /** The canvas as it looks right now, at most `width` wide. Unlike `capture`, it doesn't draw the sketch again. Null if it can't be read. */
  picture(width: number): string | null {
    const canvas = this.iframe?.contentDocument?.querySelector("canvas");
    if (!canvas) return null;
    const scale = Math.min(1, width / canvas.width);
    const out = document.createElement("canvas");
    out.width = Math.round(canvas.width * scale);
    out.height = Math.round(canvas.height * scale);
    try {
      out.getContext("2d")!.drawImage(canvas, 0, 0, out.width, out.height);
      return out.toDataURL("image/png");
    } catch {
      return null;
    }
  }

  capture(scale = 1, time?: number) {
    return this.request({ type: "capture", scale, time, requestId: uid("r") });
  }

  renderFrame(time: number) {
    return this.request({ type: "renderFrame", time, requestId: uid("r") });
  }
}
