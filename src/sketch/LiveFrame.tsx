import { useEffect, useMemo, useRef } from "react";
import { frameSource } from "../lib/sketchFormat";
import { buildSrcdoc } from "./srcdoc";
import { sketchInit } from "./sketchInit";
import { FrameController, onFrameMessage, uid } from "./bridge";
import { forwardKeys } from "./forwardKeys";
import { usesKeyboard } from "../lib/usesKeyboard";
import { actions, getState, registerLiveSender, setState, useStore } from "../state/store";

export const liveController: { current: FrameController | null } = { current: null };

const THUMB_WIDTH = 360;
const THUMB_DELAY_MS = 1500;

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
  const ready = useStore((s) => s.runtime.ready);
  const { seed, params, animations } = current?.meta ?? {};
  const ref = useRef<HTMLIFrameElement>(null);
  const contextMenu = useRef(onContextMenu);
  contextMenu.current = onContextMenu;

  const frameId = useMemo(() => uid("live"), [revision, current?.id]);

  const srcdoc = useMemo(() => {
    if (!current) return "";
    const s = getState();
    return buildSrcdoc({
      ...frameSource(current),
      init: {
        ...sketchInit(current, { paused: s.paused, time: s.runtime.time }),
        frameId,
        mode: "live",
      },
    });
    // Rebuild only on a new revision: params and seed go over postMessage.
  }, [frameId]);

  useEffect(() => {
    const controller = new FrameController(frameId);
    liveController.current = controller;
    controller.iframe = ref.current;
    registerLiveSender((msg) => controller.send(msg as never));
    setState((s) => ({ runtime: { ...s.runtime, error: null, errorLine: null, ready: false } }));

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
          setState((s) => ({
            runtime: { ...s.runtime, error: m.message || "Something went wrong", errorLine: Number.isInteger(m.line) && m.line! > 0 ? m.line! : null },
          }));
          break;
      }
    });
    return () => {
      off();
      if (liveController.current === controller) {
        liveController.current = null;
        registerLiveSender(null);
      }
    };
  }, [frameId]);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      if (getState().runtime.error) return;
      const picture = liveController.current?.picture(THUMB_WIDTH);
      if (picture) void actions.saveThumbnail(picture);
    }, THUMB_DELAY_MS);
    return () => clearTimeout(timer);
  }, [frameId, ready, seed, params, animations]);

  if (!current) return null;
  return (
    <iframe
      ref={ref}
      key={frameId}
      className={className}
      title={current.meta.title}
      srcDoc={srcdoc}
      onLoad={(e) => forwardKeys(e.currentTarget, () => usesKeyboard(getState().current?.files["sketch.js"]))}
      sandbox="allow-scripts allow-same-origin"
    />
  );
}
