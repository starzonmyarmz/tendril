interface TrackPointerOptions {
  move: (e: PointerEvent) => void;
  /** Called once, when the pointer is released or the system cancels the press. */
  end: (e: PointerEvent) => void;
  /** The element pressed, if it should get the pointer's events until then, even over the sketch's iframe. */
  capture?: { element: Element; pointerId: number };
}

/** Follows a press, from a pointerdown until the pointer is released or canceled. */
export function trackPointer({ move, end, capture }: TrackPointerOptions) {
  const listeners = new AbortController();
  const { signal } = listeners;
  const onEnd = (e: PointerEvent) => {
    listeners.abort();
    end(e);
  };
  window.addEventListener("pointermove", move, { signal });
  window.addEventListener("pointerup", onEnd, { signal });
  window.addEventListener("pointercancel", onEnd, { signal });
  capture?.element.setPointerCapture?.(capture.pointerId);
}
