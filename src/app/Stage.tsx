import { memo, useState, type CSSProperties } from "react";
import clsx from "clsx";
import { setState, useStore } from "../state/store";
import { LiveFrame } from "../sketch/LiveFrame";
import { PlaybackBar } from "./PlaybackBar";
import { VariationStrip } from "./VariationStrip";
import { CompareView } from "./CompareView";
import { Button } from "../ui/controls";

const MAT_PAD = 48;

export const Stage = memo(function Stage({ compact = false }: { compact?: boolean }) {
  const current = useStore((s) => s.current);
  const width = useStore((s) => s.runtime.width);
  const height = useStore((s) => s.runtime.height);
  const ready = useStore((s) => s.runtime.ready);
  const still = useStore((s) => s.runtime.still);
  const error = useStore((s) => s.runtime.error);
  const compare = useStore((s) => s.compare);
  const focusMode = useStore((s) => s.focusMode);
  const size = current?.meta.size;
  const w = width || size?.[0] || 1080;
  const h = height || size?.[1] || 1080;
  const ratio = w / h;
  const [reshape, setReshape] = useState({ ratio, animate: false });
  if (reshape.ratio !== ratio) setReshape({ ratio, animate: !compare });

  if (!current) return null;

  const pad = compact ? 24 : focusMode ? 32 : MAT_PAD;
  const matStyle = { "--mat-w": w, "--mat-h": h, "--mat-pad": `${pad}px` } as CSSProperties;
  const animates = ready && (!still || Object.keys(current.meta.animations || {}).length > 0);

  return (
    <section className={clsx("stage", compact && "is-compact")} aria-label="Canvas">
      <div className="wall">
        {compare ? (
          <CompareView />
        ) : (
          <figure
            className={clsx("mat", reshape.animate && "is-reshaping")}
            style={matStyle}
            onTransitionEnd={(e) => {
              if (e.target === e.currentTarget) setReshape((s) => ({ ...s, animate: false }));
            }}
          >
            <LiveFrame className="art" />
            {error && <SketchError message={error} />}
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
});

function SketchError({ message }: { message: string }) {
  return (
    <div className="sketch-error" role="alert">
      <p className="sketch-error-title">The sketch stopped with an error</p>
      <p className="mono">{message}</p>
      <Button onClick={() => setState((s) => ({ revision: s.revision + 1 }))}>Try again</Button>
    </div>
  );
}
