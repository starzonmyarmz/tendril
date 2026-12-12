import { useCallback, useEffect, useRef } from "react";
import { clamp } from "../../lib/math";
import { trackPointer } from "../../ui/trackPointer";
import type { Workspace } from "../engine/model";

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2;
const START_ZOOM = 1;
const MARGIN = 24;
const WHEEL_ZOOM_SPEED = 0.01;

/** The canvas's pan and zoom. They're written straight to the page, so moving around redraws nothing. */
export function useCanvasView(ws: Workspace) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const view = useRef({ x: MARGIN, y: MARGIN, s: START_ZOOM });

  const applyView = useCallback(() => {
    const { x, y, s } = view.current;
    const world = worldRef.current;
    const canvas = canvasRef.current;
    if (world) world.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) scale(${s.toFixed(3)})`;
    if (canvas) {
      canvas.style.setProperty("--grid-x", `${Math.round(x)}px`);
      canvas.style.setProperty("--grid-y", `${Math.round(y)}px`);
      canvas.style.setProperty("--zoom", s.toFixed(2));
    }
  }, []);

  const toWorld = useCallback((clientX: number, clientY: number) => {
    const r = canvasRef.current!.getBoundingClientRect();
    const { x, y, s } = view.current;
    return { x: (clientX - r.left - x) / s, y: (clientY - r.top - y) / s };
  }, []);

  const freeSpot = useCallback(() => {
    const c = canvasRef.current!.getBoundingClientRect();
    const p = toWorld(c.left + MARGIN * 2, c.top + MARGIN * 2);
    return { x: Math.round(p.x), y: Math.round(p.y) };
  }, [toWorld]);

  const zoomAt = useCallback(
    (clientX: number, clientY: number, next: number) => {
      const r = canvasRef.current!.getBoundingClientRect();
      const v = view.current;
      const s = clamp(next, MIN_ZOOM, MAX_ZOOM);
      const px = clientX - r.left;
      const py = clientY - r.top;
      v.x = px - ((px - v.x) * s) / v.s;
      v.y = py - ((py - v.y) * s) / v.s;
      v.s = s;
      applyView();
    },
    [applyView],
  );

  const scrollToContent = useCallback(() => {
    const tops = ws.getTopBlocks();
    const v = view.current;
    const minX = tops.length ? Math.min(...tops.map((b) => b.x)) : 0;
    const minY = tops.length ? Math.min(...tops.map((b) => b.y)) : 0;
    v.x = MARGIN - minX * v.s;
    v.y = MARGIN - minY * v.s;
    applyView();
  }, [ws, applyView]);

  const reveal = useCallback((id: string) => {
    const el = worldRef.current?.querySelector(`[data-id="${CSS.escape(id)}"]`);
    const canvas = canvasRef.current;
    if (!el || !canvas) return;
    const r = el.getBoundingClientRect();
    const c = canvas.getBoundingClientRect();
    const v = view.current;
    const inView = r.left >= c.left && r.right <= c.right && r.top >= c.top && r.bottom <= c.bottom;
    if (inView) return;
    v.x += c.left + c.width / 2 - (r.left + r.width / 2);
    v.y += c.top + c.height / 3 - r.top;
    applyView();
  }, [applyView]);

  /** Pans from a press on the canvas until it ends. */
  const startPan = (e: React.PointerEvent) => {
    const sx = e.clientX - view.current.x;
    const sy = e.clientY - view.current.y;
    const move = (ev: PointerEvent) => {
      view.current.x = ev.clientX - sx;
      view.current.y = ev.clientY - sy;
      applyView();
    };
    const end = () => canvasRef.current?.classList.remove("is-panning");
    canvasRef.current?.classList.add("is-panning");
    trackPointer({ move, end, capture: { element: canvasRef.current!, pointerId: e.pointerId } });
  };

  useEffect(() => {
    const canvas = canvasRef.current!;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as Element).closest(".flyout")) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        zoomAt(e.clientX, e.clientY, view.current.s * Math.exp(-e.deltaY * WHEEL_ZOOM_SPEED));
        return;
      }
      view.current.x -= e.deltaX;
      view.current.y -= e.deltaY;
      applyView();
    };
    let gestureStart = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureStart = view.current.s;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      zoomAt(g.clientX, g.clientY, gestureStart * g.scale);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("gesturestart", onGestureStart);
    canvas.addEventListener("gesturechange", onGestureChange);
    return () => {
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("gesturestart", onGestureStart);
      canvas.removeEventListener("gesturechange", onGestureChange);
    };
  }, [zoomAt, applyView]);

  return { canvasRef, worldRef, view, toWorld, freeSpot, scrollToContent, reveal, startPan };
}
