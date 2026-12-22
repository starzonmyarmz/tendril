import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { frameSource } from "../lib/sketchFormat";
import { buildSrcdoc, SKETCH_SANDBOX } from "./srcdoc";
import { sketchInit } from "./sketchInit";
import { FrameController, onFrameMessage, uid } from "./bridge";
import { repeatKey } from "./forwardKeys";
import { MOD_KEYS } from "../app/shortcuts";
import { usesKeyboard } from "../lib/usesKeyboard";
import { actions, getState, patchRuntime, registerLiveSender, useStore } from "../state/store";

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
        keys: { app: MOD_KEYS, sketch: usesKeyboard(current.files["sketch.js"]) },
      },
    });
    // Rebuild only on a new revision: params and seed go over postMessage.
  }, [frameId]);

  // Before the page can send anything: a request for a frame that nobody hears would stop the sketch.
  useLayoutEffect(() => {
    const controller = new FrameController(frameId);
    liveController.current = controller;
    controller.iframe = ref.current;
    registerLiveSender((msg) => controller.send(msg as never));
    patchRuntime({ error: null, errorLine: null, ready: false });

    const off = onFrameMessage(controller, (m) => {
      switch (m.type) {
        case "ready":
          actions.setSchema(m.schema || {}, m.values);
          patchRuntime({
            ready: true,
            width: canvasSide(m.width),
            height: canvasSide(m.height),
            loopSeconds: m.loopSeconds || getState().runtime.loopSeconds,
            still: !!m.still,
          });
          break;
        case "schema":
          actions.setSchema(m.schema || {}, m.values);
          break;
        case "loop":
          patchRuntime({ loopSeconds: m.seconds || 0 });
          break;
        case "tick":
          patchRuntime({ time: m.time ?? 0, fps: m.fps ?? 0, playing: !!m.playing });
          break;
        case "contextmenu": {
          const box = ref.current?.getBoundingClientRect();
          if (box) contextMenu.current?.({ x: Math.round(box.left + (m.x ?? 0)), y: Math.round(box.top + (m.y ?? 0)) });
          break;
        }
        case "key":
          repeatKey(ref.current, m.pressed);
          break;
        case "wantFrame":
          requestAnimationFrame(() => controller.send({ type: "animationFrame" }));
          break;
        case "error":
          patchRuntime({ error: m.message || "Something went wrong", errorLine: Number.isInteger(m.line) && m.line! > 0 ? m.line! : null });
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
    let outdated = false;
    const timer = setTimeout(async () => {
      if (getState().runtime.error) return;
      const picture = await liveController.current?.picture(THUMB_WIDTH);
      if (picture && !outdated) void actions.saveThumbnail(picture);
    }, THUMB_DELAY_MS);
    return () => {
      outdated = true;
      clearTimeout(timer);
    };
  }, [frameId, ready, seed, params, animations]);

  if (!current) return null;
  return (
    <iframe
      ref={ref}
      key={frameId}
      className={className}
      title={current.meta.title}
      srcDoc={srcdoc}
      sandbox={SKETCH_SANDBOX}
      allow="accelerometer; autoplay; camera; clipboard-write; fullscreen; gamepad; geolocation; gyroscope; magnetometer; microphone; midi"
    />
  );
}
