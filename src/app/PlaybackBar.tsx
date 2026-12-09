import { useRef } from "react";
import { actions, useStore } from "../state/store";
import { IconButton } from "../ui/controls";

const SPEEDS = [0.25, 0.5, 1, 2];
const SPEED_LABELS: Record<number, string> = { 0.25: "¼×", 0.5: "½×", 1: "1×", 2: "2×" };

function fmtTime(t: number) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

export function PlaybackBar() {
  const runtime = useStore((s) => s.runtime);
  const paused = useStore((s) => s.paused);
  const playing = !paused && runtime.playing;
  const speed = useStore((s) => s.speed);
  const scrubRef = useRef<HTMLDivElement>(null);

  const loop = runtime.loopSeconds;
  const span = loop || Math.max(10, Math.ceil(runtime.time / 10) * 10);
  const pos = loop ? (runtime.time % loop) / loop : Math.min(1, runtime.time / span);

  function scrubAt(clientX: number) {
    const r = scrubRef.current!.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    const base = loop ? Math.floor(runtime.time / loop) * loop : 0;
    actions.scrub(base + t * span);
  }

  function onPointerDown(e: React.PointerEvent) {
    actions.pause();
    scrubAt(e.clientX);
    const move = (ev: PointerEvent) => scrubAt(ev.clientX);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  return (
    <div className="playback" role="toolbar" aria-label="Playback">
      <IconButton
        icon={playing ? "pause" : "play"}
        label={playing ? "Pause (Space)" : "Play (Space)"}
        onClick={playing ? actions.pause : actions.play}
      />
      <div
        ref={scrubRef}
        className="scrubber"
        role="slider"
        aria-label="Time"
        aria-valuemin={0}
        aria-valuemax={span}
        aria-valuenow={runtime.time}
        tabIndex={0}
        onPointerDown={onPointerDown}
      >
        <div className="scrubber-track" />
        <div className="scrubber-fill" style={{ width: `${(pos * 100).toFixed(2)}%` }} />
        <div className="scrubber-dot" style={{ left: `${(pos * 100).toFixed(2)}%` }} />
      </div>
      <span className="mono playback-time">
        {fmtTime(loop ? runtime.time % loop : runtime.time)}
        {loop ? <span className="dim"> / {fmtTime(loop)}</span> : null}
      </span>
      <button
        className="mono playback-speed"
        aria-label={`Speed ${SPEED_LABELS[speed] ?? `${speed}×`}`}
        title={runtime.playing ? `Speed · ${Math.round(runtime.fps)} fps` : "Speed"}
        onClick={() => actions.setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length])}
      >
        {SPEED_LABELS[speed] ?? `${speed}×`}
      </button>
    </div>
  );
}
