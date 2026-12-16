import { useCallback, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { clamp } from "../lib/math";
import { number, saved } from "../lib/saved";

const KEY_STEP = 2;
const PERCENT = 100;

const round2 = (n: number) => Math.round(n * PERCENT) / PERCENT;

export function useSplit(storageKey: string, fallback: number) {
  const [value, setValue] = useState(() => {
    const split = saved(storageKey, fallback, number).get();
    return split > 0 && split < PERCENT ? split : fallback;
  });
  const update = useCallback(
    (next: number) => {
      setValue(next);
      saved(storageKey, fallback, number).set(next);
    },
    [storageKey, fallback],
  );
  return [value, update] as const;
}

export interface DividerProps {
  orientation: "vertical" | "horizontal";
  /** Percent of the parent taken by the panel before the divider. */
  value: number;
  defaultValue: number;
  /** Minimum pixel size of the panel before and after the divider. */
  minBefore: number;
  minAfter: number;
  label: string;
  onChange: (value: number) => void;
}

export function Divider({ orientation, value, defaultValue, minBefore, minAfter, label, onChange }: DividerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [bounds, setBounds] = useState({ min: 0, max: PERCENT });
  const vertical = orientation === "vertical";

  const boundsFor = useCallback(
    (parent: DOMRect) => {
      const size = vertical ? parent.width : parent.height;
      const min = (minBefore / size) * PERCENT;
      return { min, max: Math.max(min, PERCENT - (minAfter / size) * PERCENT) };
    },
    [vertical, minBefore, minAfter],
  );

  useEffect(() => {
    const parent = ref.current?.parentElement;
    if (!parent) return;
    const ro = new ResizeObserver(() => setBounds(boundsFor(parent.getBoundingClientRect())));
    ro.observe(parent);
    return () => ro.disconnect();
  }, [boundsFor]);

  useEffect(() => {
    if (!active) return;
    document.body.dataset.resizing = orientation;
    return () => {
      delete document.body.dataset.resizing;
    };
  }, [active, orientation]);

  function moveTo(next: number) {
    const parent = ref.current?.parentElement;
    if (!parent) return;
    const b = boundsFor(parent.getBoundingClientRect());
    onChange(round2(clamp(next, b.min, b.max)));
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setActive(true);
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!active) return;
    const parent = e.currentTarget.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const offset = vertical ? e.clientX - rect.left : e.clientY - rect.top;
    moveTo((offset / (vertical ? rect.width : rect.height)) * PERCENT);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const [less, more] = vertical ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
    if (e.key !== less && e.key !== more) return;
    e.preventDefault();
    moveTo(value + (e.key === more ? KEY_STEP : -KEY_STEP));
  }

  return (
    <div
      ref={ref}
      className={clsx("divider", active && "is-active")}
      role="separator"
      tabIndex={0}
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={Math.ceil(bounds.min)}
      aria-valuemax={Math.floor(bounds.max)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => setActive(false)}
      onPointerCancel={() => setActive(false)}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onChange(defaultValue)}
    />
  );
}
