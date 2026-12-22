import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type RefObject, type SelectHTMLAttributes } from "react";
import clsx from "clsx";
import { Icon } from "./Icon";
import { clamp } from "../lib/math";
import { createStore } from "../state/createStore";
import { setState } from "../state/store";
import { isComposing } from "./isComposing";
import { trackPointer } from "./trackPointer";
import { useEscape, useWindowKeydown } from "./useWindowKeydown";

interface ButtonProps extends ComponentProps<"button"> {
  variant?: "default" | "primary" | "danger" | "ghost";
  icon?: string;
}

export function Button({ variant = "default", icon, className, children, ...rest }: ButtonProps) {
  return (
    <button className={clsx("btn", `btn-${variant}`, className)} {...rest}>
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  );
}

interface IconButtonProps extends ComponentProps<"button"> {
  icon: string;
  label: string;
  active?: boolean;
}

export function IconButton({ icon, label, active, className, ...rest }: IconButtonProps) {
  return (
    <button className={clsx("icon-btn", active && "is-active", className)} aria-label={label} title={label} {...rest}>
      <Icon name={icon} />
    </button>
  );
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={clsx("select-wrap", className)}>
      <select className="select" {...rest}>
        {children}
      </select>
      <Icon name="chevronDown" size={14} />
    </span>
  );
}

function decimalsFor(step: number) {
  if (!step || step >= 1) return 0;
  return Math.min(6, Math.ceil(-Math.log10(step)));
}

export function formatNumber(v: number, step = 0.01) {
  return Number(v).toFixed(decimalsFor(step));
}

function snap(v: number, min: number, max: number, step: number) {
  const s = step > 0 ? Math.round((v - min) / step) * step + min : v;
  return clamp(Number(s.toFixed(10)), min, max);
}

interface SliderProps {
  value: number;
  min: number;
  max: number;
  step: number;
  label: string;
  onChange: (v: number) => void;
  onCommit?: (v: number) => void;
}

/** Thin track with a small dot handle. Dims the UI while dragging so you watch the canvas. */
export function Slider({ value, min, max, step, label, onChange, onCommit }: SliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const last = useRef(value);
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;

  function fromEvent(clientX: number) {
    const r = trackRef.current!.getBoundingClientRect();
    const t = clamp((clientX - r.left) / r.width, 0, 1);
    return snap(min + t * (max - min), min, max, step);
  }

  function onPointerDown(e: React.PointerEvent) {
    e.preventDefault();
    setState({ dragging: true });
    const v = fromEvent(e.clientX);
    last.current = v;
    onChange(v);
    const move = (ev: PointerEvent) => {
      const nv = fromEvent(ev.clientX);
      if (nv !== last.current) {
        last.current = nv;
        onChange(nv);
      }
    };
    const end = () => {
      setState({ dragging: false });
      onCommit?.(last.current);
    };
    trackPointer({ move, end, capture: { element: e.currentTarget, pointerId: e.pointerId } });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const big = e.shiftKey ? 10 : 1;
    let nv: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") nv = snap(value + step * big, min, max, step);
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") nv = snap(value - step * big, min, max, step);
    if (e.key === "Home") nv = min;
    if (e.key === "End") nv = max;
    if (nv != null) {
      e.preventDefault();
      onChange(nv);
      onCommit?.(nv);
    }
  }

  return (
    <div
      ref={trackRef}
      className="slider"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
    >
      <div className="slider-track" />
      <div className="slider-fill" style={{ width: `${pct.toFixed(2)}%` }} />
      <div className="slider-dot" style={{ left: `${pct.toFixed(2)}%` }} />
    </div>
  );
}

interface NumberFieldProps {
  value: number;
  step: number;
  min?: number;
  max?: number;
  label: string;
  onChange: (v: number) => void;
  onCommit?: (v: number) => void;
  className?: string;
}

/** A mono number you can drag horizontally to scrub, or click or press Enter to type. */
export function NumberField({ value, step, min = -Infinity, max = Infinity, label, onChange, onCommit, className }: NumberFieldProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    } else if (refocus.current) buttonRef.current?.focus();
    refocus.current = false;
  }, [editing]);

  function edit() {
    setDraft(formatNumber(value, step));
    setEditing(true);
  }

  function onPointerDown(e: React.PointerEvent) {
    const startX = e.clientX;
    const start = value;
    let moved = false;
    let lastV = value;
    const span = Number.isFinite(max - min) ? max - min : 100 * step;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (Math.abs(dx) > 3) moved = true;
      if (!moved) return;
      setState({ dragging: true });
      const nv = snap(start + (dx / 240) * span, Number.isFinite(min) ? min : -1e12, Number.isFinite(max) ? max : 1e12, step);
      if (nv !== lastV) {
        lastV = nv;
        onChange(nv);
      }
    };
    const end = (ev: PointerEvent) => {
      setState({ dragging: false });
      if (moved) onCommit?.(lastV);
      else if (ev.type === "pointerup") edit();
    };
    trackPointer({ move, end, capture: { element: e.currentTarget, pointerId: e.pointerId } });
  }

  function commit() {
    const n = Number(draft);
    setEditing(false);
    if (draft.trim() && Number.isFinite(n)) {
      const v = clamp(n, min, max);
      onChange(v);
      onCommit?.(v);
    }
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        className={clsx("num-field is-editing", className)}
        aria-label={label}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (isComposing(e.nativeEvent) || (e.key !== "Enter" && e.key !== "Escape")) return;
          // Or the same Enter would press the button that gets focus, and Escape would close the dialog around it.
          e.preventDefault();
          refocus.current = true;
          if (e.key === "Enter") commit();
          else setEditing(false);
        }}
      />
    );
  }
  return (
    <button
      ref={buttonRef}
      type="button"
      className={clsx("num-field", className)}
      aria-label={`${label}: ${formatNumber(value, step)}`}
      onPointerDown={onPointerDown}
      // A click from the keyboard, or a screen reader, has no presses to count.
      onClick={(e) => e.detail === 0 && edit()}
    >
      {formatNumber(value, step)}
    </button>
  );
}

export function Toggle({ checked, label, autoFocus, onChange }: { checked: boolean; label: string; autoFocus?: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} autoFocus={autoFocus} className={clsx("toggle", checked && "is-on")} onClick={() => onChange(!checked)}>
      <span className="toggle-dot" />
    </button>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  autoFocus,
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
  label: string;
  autoFocus?: boolean;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          autoFocus={autoFocus && o.value === value}
          title={o.title}
          className={clsx(o.value === value && "is-active")}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Close on outside click / Escape. A press on `button`, which toggles it, isn't outside. */
export function useDismiss(open: boolean, onClose: () => void, ref: RefObject<HTMLElement | null>, button?: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (button?.current?.contains(e.target as Node)) return;
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [open, onClose, ref, button]);
  useEscape(onClose, open);
}

/** The top one is last. */
export const openDialogs = createStore<HTMLDialogElement[]>([]);

/** Shows a `<dialog>` as a modal while it's mounted. Escape or a press outside closes it. */
export function useModal(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    openDialogs.set([...openDialogs.get(), dialog]);
    setOpen(true);
    return () => {
      openDialogs.set(openDialogs.get().filter((d) => d !== dialog));
      dialog.close();
    };
  }, []);

  // Not the cancel event: browsers let a second Escape close the dialog even when the first was prevented.
  useWindowKeydown((e) => {
    if (e.key !== "Escape" || e.defaultPrevented || isComposing(e) || openDialogs.get().at(-1) !== ref.current) return;
    e.preventDefault();
    onClose();
  });

  function onPointerDown(e: React.PointerEvent<HTMLDialogElement>) {
    if (e.target === e.currentTarget && !isInside(e, e.currentTarget)) onClose();
  }

  return {
    /** Content with autoFocus waits for this, because autoFocus does nothing in a closed dialog. */
    open,
    modalProps: { ref, onPointerDown },
  };
}

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  width?: number;
}

export function Dialog({ title, onClose, children, width = 520 }: DialogProps) {
  const { open, modalProps } = useModal(onClose);
  return (
    <dialog className="dialog" aria-label={title} style={{ width }} {...modalProps}>
      <header className="dialog-head">
        <h2>{title}</h2>
        <IconButton icon="close" label="Close" onClick={onClose} />
      </header>
      {open && <div className="dialog-body">{children}</div>}
    </dialog>
  );
}

function isInside({ clientX, clientY }: { clientX: number; clientY: number }, el: Element) {
  const r = el.getBoundingClientRect();
  return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
}
