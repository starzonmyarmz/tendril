import { useEffect, useState } from "react";
import { clamp } from "../lib/math";
import { ICON_INK, ICON_PAPER, SIDE_BRANCHES_AT, tendrilPath } from "./tendril";

interface GrowingTendrilProps {
  size: number;
  className?: string;
  duration?: number;
  delay?: number;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function reducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function GrowingTendril({ size, className, duration = 1800, delay = 150 }: GrowingTendrilProps) {
  const [d, setD] = useState(() => (reducedMotion() ? tendrilPath() : ""));

  useEffect(() => {
    if (reducedMotion()) return;
    let frame = 0;
    const start = performance.now() + delay;
    const tick = (now: number) => {
      const t = clamp((now - start) / duration, 0, 1);
      const stem = ease(t);
      const curl = Math.max(0, (stem - SIDE_BRANCHES_AT) / (1 - SIDE_BRANCHES_AT));
      setD(tendrilPath(stem, curl));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [duration, delay]);

  return (
    <svg className={className} viewBox="0 0 1024 1024" width={size} height={size} aria-hidden="true">
      <rect x="64" y="64" width="896" height="896" rx="200" fill={ICON_PAPER} />
      <rect x="64.5" y="64.5" width="895" height="895" rx="199.5" fill="none" stroke={ICON_INK} strokeOpacity="0.12" />
      <path fill={ICON_INK} d={d} />
    </svg>
  );
}
