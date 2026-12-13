import { useMemo, useRef, useState } from "react";
import clsx from "clsx";
import type { KnobSpec, KnobValue } from "../../runtime/tendril.d.ts";
import { actions, useStore } from "../state/store";
import { IconButton, NumberField, Segmented, Select, Slider, Toggle } from "../ui/controls";
import { Menu, MenuItem } from "../ui/Menu";
import { Icon } from "../ui/Icon";
import { PALETTES } from "./palettes";
import { sameSize, shownSize, writtenSize, type CanvasSize } from "../lib/canvasSize";
import { withDefaultPalette } from "../lib/defaultPalette";
import { clamp, shuffle } from "../lib/math";
import { usesRandomness } from "../lib/usesRandomness";

interface SizeOption {
  label: string;
  size: CanvasSize | null;
}

const ASPECTS: SizeOption[] = [
  { label: "Square · 1080 × 1080", size: [1080, 1080] },
  { label: "Portrait 4:5 · 1080 × 1350", size: [1080, 1350] },
  { label: "Landscape 3:2 · 1500 × 1000", size: [1500, 1000] },
  { label: "Wide 16:9 · 1920 × 1080", size: [1920, 1080] },
  { label: "Tall 9:16 · 1080 × 1920", size: [1080, 1920] },
  { label: "A4 · 1240 × 1754", size: [1240, 1754] },
];

export function KnobPanel() {
  const current = useStore((s) => s.current)!;
  const schema = useStore((s) => s.schema);
  const ready = useStore((s) => s.runtime.ready);
  const random = usesRandomness(current.files["sketch.js"]);
  const keys = Object.keys(schema);
  const values = current.meta.params || {};
  const animations = current.meta.animations || {};

  return (
    <div className="panel-inner">
      {random && (
        <section className="panel-section">
          <SeedRow seed={current.meta.seed} />
        </section>
      )}

      <SizeSection code={current.files["sketch.js"] ?? ""} override={current.meta.size ?? null} />

      <section className="panel-section panel-knobs">
        <div className="panel-heading">
          <h2 className="eyebrow">Knobs</h2>
          {keys.length > 0 && (
            <button className="link dim" onClick={() => actions.setKnobs(Object.fromEntries(keys.map((k) => [k, schema[k].value])), { record: true })}>
              Reset all
            </button>
          )}
        </div>
        {keys.length === 0 && (
          <p className="panel-empty">
            {ready ? (
              <>
                This sketch has no knobs yet. In code, add <code>knobs({"{ size: 10 }"})</code>; in blocks, open Knobs and click <em>New knob…</em>
              </>
            ) : (
              "Loading…"
            )}
          </p>
        )}
        {keys.map((key) => (
          <KnobRow
            key={key}
            name={key}
            spec={schema[key]}
            value={shownValue(schema[key], values[key])}
            animated={!!animations[key]}
          />
        ))}
      </section>
    </div>
  );
}

interface SizeSectionProps {
  code: string;
  override: CanvasSize | null;
}

function SizeSection({ code, override }: SizeSectionProps) {
  const width = useStore((s) => s.runtime.width);
  const height = useStore((s) => s.runtime.height);
  const written = useMemo(() => writtenSize(code), [code]);
  const size = shownSize(written, override);
  const options = [...ASPECTS];
  if (size && !ASPECTS.some((a) => sameSize(a.size, size))) options.unshift({ label: `Custom · ${size[0]} × ${size[1]}`, size });
  if (!written) options.unshift({ label: `As the sketch sets it · ${width} × ${height}`, size: null });

  return (
    <section className="panel-section panel-size">
      <label className="panel-size-label" htmlFor="canvas-size">
        Canvas size
      </label>
      <Select id="canvas-size" value={options.findIndex((o) => sameSize(o.size, size))} onChange={(e) => actions.setSize(options[Number(e.target.value)].size)}>
        {options.map((o, i) => (
          <option key={o.label} value={i}>
            {o.label}
          </option>
        ))}
      </Select>
    </section>
  );
}

/** A knob's value. One whose range follows the canvas or another knob stays in that range, the way the sketch draws it. */
function shownValue(spec: KnobSpec, value: KnobValue = spec.value): KnobValue {
  if (!spec.computed || (spec.type !== "range" && spec.type !== "int")) return value;
  return clamp(Number(value), spec.min, spec.max);
}

interface SeedRowProps {
  seed: number;
}

function SeedRow({ seed }: SeedRowProps) {
  return (
    <div className="seed-row-panel">
      <span className="seed-label">Seed</span>
      <NumberField
        className="seed-field"
        label="Seed"
        value={seed}
        step={1}
        min={0}
        max={99999}
        onChange={(v) => actions.setSeed(Math.round(v), { record: false })}
        onCommit={() => actions.recordHistory()}
      />
      <IconButton icon="shuffle" label="New seed (R)" onClick={actions.shuffleSeed} />
    </div>
  );
}

function KnobRow({ name, spec, value, animated }: { name: string; spec: KnobSpec; value: KnobValue; animated: boolean }) {
  const [menu, setMenu] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const numeric = spec.type === "range" || spec.type === "int";

  return (
    <div
      className={clsx("knob", `knob-${spec.type}`, animated && "is-animated")}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu(true);
      }}
      title={spec.help}
    >
      <div className="knob-head">
        <span className="knob-label">
          {spec.label}
          {animated && (
            <span className="knob-anim-badge" role="img" aria-label="Animated" title="Animated">
              <Icon name="animate" size={13} />
            </span>
          )}
        </span>
        {numeric && (
          <NumberField
            label={spec.label}
            value={Number(value)}
            step={spec.step}
            min={spec.min}
            max={spec.max}
            onChange={(v) => actions.setKnob(name, spec.type === "int" ? Math.round(v) : v)}
            onCommit={() => actions.recordHistory()}
          />
        )}
        {spec.type === "bool" && <Toggle label={spec.label} checked={!!value} onChange={(v) => actions.setKnobs({ [name]: v }, { record: true })} />}
        {spec.type === "color" && <ColorSwatch label={spec.label} value={String(value)} onChange={(v) => actions.setKnob(name, v)} />}
        <IconButton ref={button} className="knob-more" icon="more" label={`More for ${spec.label}`} onClick={() => setMenu((m) => !m)} />
      </div>
      {numeric && (
        <Slider
          label={spec.label}
          value={Number(value)}
          min={spec.min}
          max={spec.max}
          step={spec.step}
          onChange={(v) => actions.setKnob(name, v)}
          onCommit={() => actions.recordHistory()}
        />
      )}
      {spec.type === "choice" &&
        (spec.options.length <= 4 ? (
          <Segmented label={spec.label} value={String(value)} options={spec.options.map((o) => ({ value: o, label: o }))} onChange={(v) => actions.setKnobs({ [name]: v }, { record: true })} />
        ) : (
          <Select aria-label={spec.label} value={String(value)} onChange={(e) => actions.setKnobs({ [name]: e.target.value }, { record: true })}>
            {spec.options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </Select>
        ))}
      {spec.type === "palette" && <PaletteEditor name={name} value={value as string[]} label={spec.label} />}
      {menu && (
        <Menu label={spec.label} className="knob-menu" button={button} onClose={() => setMenu(false)}>
          {numeric && (
            <MenuItem icon="animate" onSelect={() => actions.openDialog("animate", { knob: name })}>
              {animated ? "Edit animation…" : "Animate…"}
            </MenuItem>
          )}
          {animated && <MenuItem onSelect={() => actions.setAnimation(name, null)}>Stop animating</MenuItem>}
          <MenuItem
            onSelect={() => {
              actions.resetKnob(name);
              actions.recordHistory();
            }}
          >
            Reset to default
          </MenuItem>
          {spec.type === "palette" && <UseAsDefaultItem name={name} colors={value as string[]} initial={spec.value} />}
          <MenuItem icon="learn" onSelect={() => actions.openDialog("learn-knob", { knob: name, type: spec.type })}>
            Learn about {numeric ? "numbers" : spec.type}
          </MenuItem>
        </Menu>
      )}
    </div>
  );
}

interface UseAsDefaultItemProps {
  name: string;
  colors: string[];
  initial: string[];
}

/** Writes a palette's colors into the sketch's code and blocks, as the ones it starts with. */
function UseAsDefaultItem({ name, colors, initial }: UseAsDefaultItemProps) {
  const files = useStore((s) => s.current!.files);
  const changed = colors.join() === initial.join() ? null : withDefaultPalette(files, name, colors);
  return (
    <MenuItem disabled={!changed} onSelect={() => void actions.updateFiles(changed!)}>
      Use as default
    </MenuItem>
  );
}

function ColorSwatch({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="swatch" style={{ background: value }} title={value}>
      <input type="color" aria-label={label} value={value.slice(0, 7)} onChange={(e) => onChange(e.target.value)} onBlur={() => actions.recordHistory()} />
    </label>
  );
}

function PaletteEditor({ name, value, label }: { name: string; value: string[]; label: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const colors = Array.isArray(value) ? value : [];
  return (
    <div className="palette-editor">
      <div className="palette-swatches">
        {colors.map((c, i) => (
          <label key={i} className="palette-swatch" style={{ background: c }} title={c}>
            <input
              type="color"
              aria-label={`${label} color ${i + 1}`}
              value={c.slice(0, 7)}
              onChange={(e) => {
                const next = colors.slice();
                next[i] = e.target.value;
                actions.setKnob(name, next);
              }}
              onBlur={() => actions.recordHistory()}
            />
          </label>
        ))}
        <IconButton icon="shuffle" label="Shuffle color order" onClick={() => actions.setKnobs({ [name]: shuffle(colors) }, { record: true })} />
        <IconButton ref={button} icon="chevronDown" label="Choose a palette" onClick={() => setOpen((o) => !o)} />
      </div>
      {open && (
        <Menu label="Palettes" className="palette-menu" button={button} onClose={() => setOpen(false)}>
          {PALETTES.map((p) => (
            <MenuItem
              key={p.name}
              onSelect={() => actions.setKnobs({ [name]: p.colors.slice(0, Math.max(2, colors.length || p.colors.length)) }, { record: true })}
            >
              <span className="palette-preview">
                {p.colors.map((c) => (
                  <span key={c} style={{ background: c }} />
                ))}
              </span>
              {p.name}
            </MenuItem>
          ))}
        </Menu>
      )}
    </div>
  );
}
