import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import type { ParamAnimation, ParamSpec } from "../../runtime/tendril.d.ts";
import { registerDialog } from "../app/registry";
import { actions, getState, useStore } from "../state/store";
import { Button, Dialog, IconButton, NumberField, Segmented, formatNumber } from "../ui/controls";
import "./animate.css";

type Kind = ParamAnimation["kind"];
type NumericSpec = Extract<ParamSpec, { type: "range" | "int" }>;
type Key = { t: number; value: number; easing?: string };

const EASINGS = [
  { value: "linear", label: "Linear" },
  { value: "in", label: "Ease in" },
  { value: "out", label: "Ease out" },
  { value: "inOut", label: "Ease in and out" },
  { value: "inOutCubic", label: "Smooth" },
  { value: "sine", label: "Sine" },
];

const easings: Record<string, (t: number) => number> = {
  linear: (t) => t,
  in: (t) => t * t,
  out: (t) => 1 - (1 - t) * (1 - t),
  inOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  sine: (t) => 0.5 - Math.cos(Math.PI * t) / 2,
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Mirrors animatedValue in runtime/tendril.js, with x as 0..1 through the period. */
export function valueAt(anim: ParamAnimation, x: number): number {
  if (anim.kind === "oscillate") return lerp(anim.from, anim.to, 0.5 - 0.5 * Math.cos(2 * Math.PI * x));
  if (anim.kind === "ease") {
    const back = anim.pingpong !== false ? (x < 0.5 ? x * 2 : 2 - x * 2) : x;
    return lerp(anim.from, anim.to, (easings[anim.easing || "inOut"] || easings.inOut)(back));
  }
  const keys = anim.keys.slice().sort((a, b) => a.t - b.t);
  if (!keys.length) return 0;
  if (x <= keys[0].t) return keys[0].value;
  for (let i = 0; i < keys.length - 1; i++) {
    const k0 = keys[i];
    const k1 = keys[i + 1];
    if (x >= k0.t && x <= k1.t) {
      const local = (x - k0.t) / Math.max(1e-6, k1.t - k0.t);
      return lerp(k0.value, k1.value, (easings[k1.easing || anim.easing || "inOut"] || easings.inOut)(local));
    }
  }
  const last = keys[keys.length - 1];
  if (anim.loop === false) return last.value;
  const first = keys[0];
  const lx = (x - last.t) / Math.max(1e-6, 1 - last.t + first.t);
  return lerp(last.value, first.value, (easings[anim.easing || "inOut"] || easings.inOut)(lx));
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function initialAnimation(spec: NumericSpec, value: number, existing: ParamAnimation | undefined, period: number): ParamAnimation {
  if (existing) return { ...existing, period: existing.period || period };
  const span = spec.max - spec.min;
  const snap = (v: number) => {
    const c = clamp(v, spec.min, spec.max);
    return spec.type === "int" ? Math.round(c) : c;
  };
  let from = snap(value - span * 0.25);
  let to = snap(value + span * 0.25);
  if (from === to) {
    if (to < spec.max) to = Math.min(spec.max, to + spec.step);
    else from = Math.max(spec.min, from - spec.step);
  }
  return { kind: "oscillate", from, to, period };
}

function convert(anim: ParamAnimation, kind: Kind, spec: NumericSpec): ParamAnimation {
  if (anim.kind === kind) return anim;
  const period = anim.period;
  if (kind === "keyframes") {
    const keys = [0, 0.5].map((t) => ({ t, value: valueAt(anim, t) }));
    if (anim.kind !== "keyframes" && Math.abs(keys[0].value - keys[1].value) < 1e-9) keys[1].value = anim.to;
    return { kind, keys, period, easing: "inOut", loop: true };
  }
  let from = anim.kind === "keyframes" ? Math.min(...anim.keys.map((k) => k.value)) : anim.from;
  let to = anim.kind === "keyframes" ? Math.max(...anim.keys.map((k) => k.value)) : anim.to;
  if (!Number.isFinite(from)) from = spec.min;
  if (!Number.isFinite(to)) to = spec.max;
  if (kind === "ease") return { kind, from, to, period, easing: "inOut", pingpong: true };
  return { kind, from, to, period };
}

function AnimateDialog({ onClose, props }: { onClose: () => void; props: Record<string, unknown> }) {
  const key = String(props.param || "");
  const spec = useStore((s) => s.schema[key]);
  const loopSeconds = useStore((s) => s.runtime.loopSeconds);
  const original = useRef(getState().current?.meta.animations?.[key]);
  const baseValue = Number(getState().current?.meta.params?.[key] ?? (spec && "value" in spec ? spec.value : 0));

  const numeric = spec && (spec.type === "range" || spec.type === "int") ? spec : null;
  const [anim, setAnim] = useState<ParamAnimation | null>(() =>
    numeric ? initialAnimation(numeric, baseValue, original.current, loopSeconds || 4) : null,
  );

  useEffect(() => {
    if (anim) actions.setAnimation(key, anim);
  }, [anim, key]);

  if (!numeric || !anim) {
    return (
      <Dialog title="Animate" onClose={onClose} width={420}>
        <p className="dim">Only number parameters can be animated.</p>
      </Dialog>
    );
  }

  const fmt = (v: number) => formatNumber(v, numeric.step);
  const snapValue = (v: number) => {
    const c = clamp(v, numeric.min, numeric.max);
    return numeric.type === "int" ? Math.round(c) : c;
  };
  const update = (patch: Partial<ParamAnimation>) => setAnim((a) => ({ ...a!, ...patch }) as ParamAnimation);

  function cancel() {
    actions.setAnimation(key, original.current || null);
    onClose();
  }

  return (
    <Dialog title={`Animate ${numeric.label}`} onClose={onClose} width={540}>
      <div className="animate">
        <Segmented
          label="Kind of animation"
          value={anim.kind}
          onChange={(k) => setAnim((a) => convert(a!, k, numeric))}
          options={[
            { value: "oscillate", label: "Oscillate", title: "Swing smoothly between two values" },
            { value: "ease", label: "Ease back and forth", title: "Move between two values with an easing curve" },
            { value: "keyframes", label: "Keyframes", title: "Set values at points along a timeline" },
          ]}
        />

        <p className="animate-help">
          {anim.kind === "oscillate" && "The value swings smoothly from one number to the other and back, like a pendulum."}
          {anim.kind === "ease" && "The value travels between two numbers, speeding up and slowing down the way the easing curve says."}
          {anim.kind === "keyframes" && "Click the timeline to add a key. Drag keys sideways to move them in time and up or down to change the value."}
        </p>

        <Timeline key={anim.kind} anim={anim} spec={numeric} baseValue={baseValue} onChange={setAnim} />

        <div className="animate-fields">
          {anim.kind !== "keyframes" && (
            <>
              <Field label="From">
                <NumberField label="From" value={anim.from} step={numeric.step} min={numeric.min} max={numeric.max} onChange={(v) => update({ from: snapValue(v) })} />
              </Field>
              <Field label="To">
                <NumberField label="To" value={anim.to} step={numeric.step} min={numeric.min} max={numeric.max} onChange={(v) => update({ to: snapValue(v) })} />
              </Field>
            </>
          )}
          <Field label="Period (seconds)">
            <NumberField label="Period in seconds" value={anim.period || 4} step={0.1} min={0.2} max={120} onChange={(v) => update({ period: Math.max(0.2, v) })} />
          </Field>
          {loopSeconds > 0 && Math.abs((anim.period || 0) - loopSeconds) > 1e-6 && (
            <button className="link dim" onClick={() => update({ period: loopSeconds })}>
              Match the loop ({fmt(loopSeconds)}s)
            </button>
          )}
          {anim.kind === "ease" && (
            <>
              <Field label="Easing">
                <EasingSelect value={anim.easing || "inOut"} onChange={(easing) => update({ easing })} />
              </Field>
              <label className="animate-check">
                <input type="checkbox" checked={anim.pingpong !== false} onChange={(e) => update({ pingpong: e.target.checked })} />
                Come back each time
              </label>
            </>
          )}
        </div>

        <div className="dialog-actions animate-actions">
          {original.current && (
            <Button
              variant="ghost"
              className="animate-remove"
              onClick={() => {
                actions.setAnimation(key, null);
                onClose();
              }}
            >
              Stop animating
            </Button>
          )}
          <Button onClick={cancel}>Cancel</Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="animate-field">
      <span>{label}</span>
      {children}
    </div>
  );
}

function EasingSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select className="select" aria-label="Easing" value={value} onChange={(e) => onChange(e.target.value)}>
      {EASINGS.map((e) => (
        <option key={e.value} value={e.value}>
          {e.label}
        </option>
      ))}
    </select>
  );
}

const W = 500;
const H = 140;
const PAD = 10;

interface TimelineProps {
  anim: ParamAnimation;
  spec: NumericSpec;
  baseValue: number;
  onChange: (a: ParamAnimation) => void;
}

function Timeline({ anim, spec, baseValue, onChange }: TimelineProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const time = useStore((s) => s.runtime.time);
  const [selected, setSelected] = useState<number | null>(anim.kind === "keyframes" ? 0 : null);
  const period = anim.period || 4;
  const span = spec.max - spec.min || 1;
  const toX = (t: number) => PAD + t * (W - PAD * 2);
  const toY = (v: number) => H - PAD - ((v - spec.min) / span) * (H - PAD * 2);

  const samples = 160;
  let path = "";
  for (let i = 0; i <= samples; i++) {
    const x = i / samples;
    path += `${i ? "L" : "M"}${toX(x).toFixed(1)} ${toY(valueAt(anim, x)).toFixed(1)}`;
  }
  const cursor = (time % period) / period;
  const keys = anim.kind === "keyframes" ? anim.keys : [];
  const sel = selected != null ? keys[selected] : undefined;

  function fromEvent(e: { clientX: number; clientY: number }) {
    const r = svgRef.current!.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W;
    const sy = ((e.clientY - r.top) / r.height) * H;
    const t = clamp((sx - PAD) / (W - PAD * 2), 0, 1);
    let value = clamp(spec.min + ((H - PAD - sy) / (H - PAD * 2)) * span, spec.min, spec.max);
    if (spec.type === "int") value = Math.round(value);
    return { t, value };
  }

  function setKeys(next: Key[]) {
    if (anim.kind !== "keyframes") return;
    onChange({ ...anim, keys: next });
  }

  function startDrag(index: number, e: React.PointerEvent) {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as SVGElement).focus();
    setSelected(index);
    const move = (ev: PointerEvent) => {
      const p = fromEvent(ev);
      setKeys(keys.map((k, i) => (i === index ? { ...k, t: p.t, value: p.value } : k)));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function addKey(e: React.PointerEvent) {
    if (anim.kind !== "keyframes") return;
    const { t } = fromEvent(e);
    const value = clamp(baseValue, spec.min, spec.max);
    setKeys([...keys, { t, value }]);
    setSelected(keys.length);
  }

  function addKeyInGap() {
    const bounds = [0, ...keys.map((k) => k.t).sort((a, b) => a - b), 1];
    let t = 0.5;
    let widest = -1;
    for (let i = 1; i < bounds.length; i++) {
      const gap = bounds[i] - bounds[i - 1];
      if (gap > widest) [widest, t] = [gap, (bounds[i - 1] + bounds[i]) / 2];
    }
    const value = valueAt(anim, t);
    setKeys([...keys, { t, value: spec.type === "int" ? Math.round(value) : value }]);
    setSelected(keys.length);
  }

  function removeSelected() {
    if (selected == null || keys.length <= 1) return;
    setKeys(keys.filter((_, i) => i !== selected));
    setSelected(null);
  }

  return (
    <div className="animate-timeline">
      <svg
        ref={svgRef}
        className={clsx("animate-curve", anim.kind === "keyframes" && "is-editable")}
        viewBox={`0 0 ${W} ${H}`}
        role="group"
        aria-label="How the value changes over one period"
        onPointerDown={addKey}
      >
        <line className="animate-axis" x1={PAD} x2={W - PAD} y1={H - PAD} y2={H - PAD} />
        <line className="animate-axis" x1={PAD} x2={W - PAD} y1={PAD} y2={PAD} />
        <path className="animate-path" d={path} />
        <line className="animate-cursor" x1={toX(cursor)} x2={toX(cursor)} y1={PAD} y2={H - PAD} />
        <circle className="animate-cursor-dot" cx={toX(cursor)} cy={toY(valueAt(anim, cursor))} r={3} />
        {keys.map((k, i) => (
          <circle
            key={i}
            className={clsx("animate-key", i === selected && "is-selected")}
            cx={toX(k.t)}
            cy={toY(k.value)}
            r={6}
            role="button"
            tabIndex={0}
            aria-label={`Key ${i + 1}: ${formatNumber(k.value, spec.step)} at ${Math.round(k.t * 1000) / 10}%`}
            aria-pressed={i === selected}
            onPointerDown={(e) => startDrag(i, e)}
            onFocus={() => setSelected(i)}
            onKeyDown={(e) => {
              if (e.key === "Delete" || e.key === "Backspace") removeSelected();
            }}
          />
        ))}
      </svg>
      <div className="animate-scale mono">
        <span>0s</span>
        <span>
          {formatNumber(spec.min, spec.step)} – {formatNumber(spec.max, spec.step)}
        </span>
        <span>{formatNumber(period, 0.1)}s</span>
      </div>
      {anim.kind === "keyframes" && (
        <div className="animate-key-editor">
          {sel ? (
            <>
              <span className="animate-key-title">Key {selected! + 1}</span>
              <Field label="At (%)">
                <NumberField
                  label="Position in percent"
                  value={Math.round(sel.t * 1000) / 10}
                  step={0.1}
                  min={0}
                  max={100}
                  onChange={(v) => setKeys(keys.map((k, i) => (i === selected ? { ...k, t: clamp(v / 100, 0, 1) } : k)))}
                />
              </Field>
              <Field label="Value">
                <NumberField
                  label="Value"
                  value={sel.value}
                  step={spec.step}
                  min={spec.min}
                  max={spec.max}
                  onChange={(v) => setKeys(keys.map((k, i) => (i === selected ? { ...k, value: spec.type === "int" ? Math.round(v) : v } : k)))}
                />
              </Field>
              <Field label="Easing into it">
                <EasingSelect
                  value={sel.easing || anim.easing || "inOut"}
                  onChange={(easing) => setKeys(keys.map((k, i) => (i === selected ? { ...k, easing } : k)))}
                />
              </Field>
              <IconButton icon="trash" label="Delete this key" disabled={keys.length <= 1} onClick={removeSelected} />
            </>
          ) : (
            <span className="dim">Select a key to edit it, or click the timeline to add one.</span>
          )}
          <IconButton icon="plus" label="Add a key" onClick={addKeyInGap} />
        </div>
      )}
    </div>
  );
}

registerDialog("animate", AnimateDialog);
