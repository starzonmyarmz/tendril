import { memo, useMemo, useState, type CSSProperties } from "react";
import clsx from "clsx";
import { codeError } from "../blocks/decompile";
import { showInCode } from "../blocks/workspace";
import { actions, setState, useStore } from "../state/store";
import { LiveFrame } from "../sketch/LiveFrame";
import { PlaybackBar } from "./PlaybackBar";
import { VariationStrip } from "./VariationStrip";
import { CompareView } from "./CompareView";
import { Button } from "../ui/controls";
import { Menu, MenuItem } from "../ui/Menu";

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
  const showFrameRate = useStore((s) => s.showFrameRate);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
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
      <div
        className="wall"
        onContextMenu={(e) => {
          if (error || compare) return;
          e.preventDefault();
          setMenu({ x: e.clientX, y: e.clientY });
        }}
      >
        {compare ? (
          <CompareView />
        ) : (
          <figure
            className={clsx("mat", reshape.animate && "is-reshaping", menu && "has-menu")}
            style={matStyle}
            onTransitionEnd={(e) => {
              if (e.target === e.currentTarget) setReshape((s) => ({ ...s, animate: false }));
            }}
          >
            <LiveFrame className="art" onContextMenu={setMenu} />
            {error && <SketchError message={error} code={current.files["sketch.js"] ?? ""} />}
          </figure>
        )}
        {showFrameRate && !compare && <FrameRate />}
      </div>
      {menu && !compare && (
        <Menu label="Canvas" at={menu} onClose={() => setMenu(null)}>
          <MenuItem onSelect={actions.toggleFrameRate}>{showFrameRate ? "Hide frame rate" : "Show frame rate"}</MenuItem>
        </Menu>
      )}
      {!focusMode && (
        <>
          {animates && <PlaybackBar />}
          {!compact && <VariationStrip />}
        </>
      )}
    </section>
  );
});

function FrameRate() {
  const fps = useStore((s) => (s.runtime.playing && !s.paused ? Math.round(s.runtime.fps) : null));
  return <span className="mono frame-rate">{fps == null ? "— fps" : `${fps} fps`}</span>;
}

interface SketchErrorProps {
  message: string;
  code: string;
}

function SketchError({ message, code }: SketchErrorProps) {
  const reported = useStore((s) => s.runtime.errorLine);
  // WebKit says only "Script error." when the code doesn't parse.
  const syntax = useMemo(() => codeError(code), [code]);
  const line = reported ?? syntax?.line ?? null;
  return (
    <div className="sketch-error" role="alert">
      <p className="sketch-error-title">{line ? `The sketch stopped with an error on line ${line}` : "The sketch stopped with an error"}</p>
      <p className="mono">{syntax && message === "Script error." ? syntax.message : message}</p>
      <div className="row-gap">
        <Button onClick={() => showInCode(line)}>Show in code</Button>
        <Button onClick={() => setState((s) => ({ revision: s.revision + 1 }))}>Try again</Button>
      </div>
    </div>
  );
}
