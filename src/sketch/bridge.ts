import type { KnobSchema, KnobValues } from "../../runtime/tendril.d.ts";
import type { SketchKey } from "./forwardKeys";

export interface SketchMessage {
  source: "tendril-sketch";
  frameId: string;
  type: "ready" | "schema" | "loop" | "tick" | "error" | "contextmenu" | "key" | "wantFrame" | "firstFrame" | "thumbnail" | "svg" | "frame";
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
  pressed?: SketchKey;
  message?: string;
  line?: number;
  dataUrl?: string;
  svg?: string;
  error?: string;
  requestId?: string;
}

type Handler = (m: SketchMessage) => void;

/** A sketch's iframe, and the ID its messages carry. */
interface Frame {
  frameId: string;
  iframe: HTMLIFrameElement | null;
}

const listeners = new Set<(ev: MessageEvent) => void>();
let listening = false;

function ensureListening() {
  if (listening) return;
  listening = true;
  window.addEventListener("message", (ev) => listeners.forEach((l) => l(ev)));
}

/** Hears only what the frame's own page sends, so one sketch can't answer for another. */
export function onFrameMessage(frame: Frame, handler: Handler) {
  ensureListening();
  const listener = (ev: MessageEvent) => {
    const m = ev.data as SketchMessage;
    if (m?.source !== "tendril-sketch" || m.frameId !== frame.frameId) return;
    if (ev.source && ev.source === frame.iframe?.contentWindow) handler(m);
  };
  listeners.add(listener);
  return () => void listeners.delete(listener);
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
  | { type: "animationFrame" }
  | { type: "capture"; scale?: number; requestId: string; time?: number }
  | { type: "picture"; width: number; requestId: string }
  | { type: "renderFrame"; time: number; requestId: string };

const PICTURE_TIMEOUT_MS = 5000;

export class FrameController {
  iframe: HTMLIFrameElement | null = null;
  constructor(public frameId: string) {}

  send(msg: HostMessage) {
    this.iframe?.contentWindow?.postMessage({ source: "tendril-host", ...msg }, "*");
  }

  request(msg: HostMessage & { requestId: string }, timeoutMs = 30000): Promise<SketchMessage> {
    return new Promise((resolve, reject) => {
      const off = onFrameMessage(this, (m) => {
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
  picture(width: number): Promise<string | null> {
    return this.request({ type: "picture", width, requestId: uid("r") }, PICTURE_TIMEOUT_MS).then(
      (m) => m.dataUrl ?? null,
      () => null,
    );
  }

  capture(scale = 1, time?: number) {
    return this.request({ type: "capture", scale, time, requestId: uid("r") });
  }

  renderFrame(time: number) {
    return this.request({ type: "renderFrame", time, requestId: uid("r") });
  }
}
