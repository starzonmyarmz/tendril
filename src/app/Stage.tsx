import { useLayoutEffect, useRef, useState } from "react";
import clsx from "clsx";
import { setState, useStore } from "../state/store";
import { LiveFrame } from "../sketch/LiveFrame";
import { PlaybackBar } from "./PlaybackBar";
import { VariationStrip } from "./VariationStrip";
import { CompareView } from "./CompareView";
import { Button } from "../ui/controls";

const MAT_PAD = 48;

export function Stage({ compact = false }: { compact?: boolean }) {
  const current = useStore((s) => s.current);
  const runtime = useStore((s) => s.runtime);
  const compare = useStore((s) => s.compare);
  const focusMode = useStore((s) => s.focusMode);
  const wallRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 600, h: 600 });

  useLayoutEffect(() => {
    const el = wallRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const r = entry.contentRect;
      setBox({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (!current) return null;

  const size = current.meta.size;
  const w = runtime.width || size?.[0] || 1080;
  const h = runtime.height || size?.[1] || 1080;
  const pad = compact ? 24 : focusMode ? 32 : MAT_PAD;
  const scale = Math.min((box.w - pad * 2) / w, (box.h - pad * 2) / h);
  const fw = Math.max(40, Math.round(w * scale));
  const fh = Math.max(40, Math.round(h * scale));
  const animates = runtime.ready && (!runtime.still || Object.keys(current.meta.animations || {}).length > 0);

  return (
    <section className={clsx("stage", compact && "is-compact")} aria-label="Canvas">
      <div className="wall" ref={wallRef}>
        {compare ? (
          <CompareView />
        ) : (
          <figure className="mat" style={{ width: fw, height: fh }}>
            <LiveFrame className="art" />
            {runtime.error && <SketchError message={runtime.error} />}
          </figure>
        )}
      </div>
      {!focusMode && (
        <>
          {animates && <PlaybackBar />}
          {!compact && <VariationStrip />}
        </>
      )}
    </section>
  );
}

function SketchError({ message }: { message: string }) {
  return (
    <div className="sketch-error" role="alert">
      <p className="sketch-error-title">The sketch stopped with an error</p>
      <p className="mono">{message}</p>
      <Button onClick={() => setState((s) => ({ revision: s.revision + 1 }))}>Try again</Button>
    </div>
  );
}
