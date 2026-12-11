import { useEffect, useMemo, useRef } from "react";
import { frameSource } from "../lib/sketchFormat";
import { buildSrcdoc } from "./srcdoc";
import { FrameController, onFrameMessage, uid } from "./bridge";
import { actions, getState, registerLiveSender, setState, useStore } from "../state/store";

export const liveController: { current: FrameController | null } = { current: null };

export function parseData(raw: string | undefined): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** A canvas width or height as the sketch reports it, which is whatever its code passed to p5. 0 if it isn't a number. */
function canvasSide(reported: unknown) {
  const side = Number(reported);
  return Number.isFinite(side) ? side : 0;
}

interface LiveFrameProps {
  className?: string;
  /** A right-click on the sketch, in window coordinates. */
  onContextMenu?: (at: { x: number; y: number }) => void;
}

/** The live, interactive sketch iframe on the stage. */
export function LiveFrame({ className, onContextMenu }: LiveFrameProps) {
  const revision = useStore((s) => s.revision);
  const current = useStore((s) => s.current);
  const ref = useRef<HTMLIFrameElement>(null);
  const contextMenu = useRef(onContextMenu);
  contextMenu.current = onContextMenu;
  const thumbTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const frameId = useMemo(() => uid("live"), [revision, current?.id]);

  const srcdoc = useMemo(() => {
    if (!current) return "";
    const s = getState();
    return buildSrcdoc({
      ...frameSource(current),
      init: {
        frameId,
        mode: "live",
        seed: current.meta.seed,
        params: current.meta.params || {},
        animations: current.meta.animations || {},
        size: current.meta.size || null,
        data: parseData(current.files["data.json"]),
        paused: s.paused,
        time: s.runtime.time,
      },
    });
    // Rebuild only on a new revision: params and seed go over postMessage.
  }, [frameId]);

  useEffect(() => {
    const controller = new FrameController(frameId);
    liveController.current = controller;
    controller.iframe = ref.current;
    registerLiveSender((msg) => controller.send(msg as never));
    setState((s) => ({ runtime: { ...s.runtime, error: null, ready: false } }));

    const off = onFrameMessage(frameId, (m) => {
      switch (m.type) {
        case "ready":
          actions.setSchema(m.schema || {}, m.values);
          setState((s) => ({
            runtime: {
              ...s.runtime,
              ready: true,
              width: canvasSide(m.width),
              height: canvasSide(m.height),
              loopSeconds: m.loopSeconds || s.runtime.loopSeconds,
              still: !!m.still,
            },
          }));
          if (thumbTimer.current) clearTimeout(thumbTimer.current);
          thumbTimer.current = setTimeout(() => {
            controller
              .capture(1)
              .then((f) => shrink(f.dataUrl!, 360))
              .then((d) => actions.saveThumbnail(d))
              .catch(() => undefined);
          }, 1500);
          break;
        case "schema":
          actions.setSchema(m.schema || {}, m.values);
          break;
        case "loop":
          setState((s) => ({ runtime: { ...s.runtime, loopSeconds: m.seconds || 0 } }));
          break;
        case "tick":
          setState((s) => ({
            runtime: { ...s.runtime, time: m.time ?? 0, fps: m.fps ?? 0, playing: !!m.playing },
          }));
          break;
        case "contextmenu": {
          const box = ref.current?.getBoundingClientRect();
          if (box) contextMenu.current?.({ x: Math.round(box.left + (m.x ?? 0)), y: Math.round(box.top + (m.y ?? 0)) });
          break;
        }
        case "error":
          setState((s) => ({ runtime: { ...s.runtime, error: m.message || "Something went wrong" } }));
          break;
      }
    });
    return () => {
      off();
      if (thumbTimer.current) clearTimeout(thumbTimer.current);
      if (liveController.current === controller) {
        liveController.current = null;
        registerLiveSender(null);
      }
    };
  }, [frameId]);

  if (!current) return null;
  return (
    <iframe
      ref={ref}
      key={frameId}
      className={className}
      title={current.meta.title}
      srcDoc={srcdoc}
      sandbox="allow-scripts allow-same-origin"
    />
  );
}

export function shrink(dataUrl: string, width: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, width / img.width);
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/png"));
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}
