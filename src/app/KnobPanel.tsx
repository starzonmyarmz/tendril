import { useRef, useState } from "react";
import clsx from "clsx";
import type { KnobSpec, KnobValue } from "../../runtime/tendril.d.ts";
import { actions, useStore } from "../state/store";
import { Button, IconButton, NumberField, Segmented, Select, Slider, Toggle, useDismiss } from "../ui/controls";
import { Icon } from "../ui/Icon";
import { PALETTES } from "./palettes";
import { usesRandomness } from "../lib/usesRandomness";
import { harmonize, keepAsPreset } from "../generators/mutate";

const ASPECTS: { label: string; size: [number, number] | null }[] = [
  { label: "As the sketch sets it", size: null },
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
  const width = useStore((s) => s.runtime.width);
  const height = useStore((s) => s.runtime.height);
  const random = usesRandomness(current.files["sketch.js"]);
  const keys = Object.keys(schema);
  const values = current.meta.params || {};
  const animations = current.meta.animations || {};

  return (
    <div className="panel-inner">
      <section className="panel-section">
        <SeedRow seed={current.meta.seed} random={random} />
      </section>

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
            value={values[key] ?? schema[key].value}
            animated={!!animations[key]}
          />
        ))}
      </section>

      <section className="panel-section panel-size">
        <label className="panel-size-label" htmlFor="canvas-size">
          Canvas size
        </label>
        <Select
          id="canvas-size"
          value={ASPECTS.findIndex((a) => JSON.stringify(a.size) === JSON.stringify(current.meta.size || null))}
          onChange={(e) => actions.setSize(ASPECTS[Number(e.target.value)].size)}
        >
          {ASPECTS.map((a, i) => (
            <option key={a.label} value={i}>
              {a.size ? a.label : `${a.label} · ${width} × ${height}`}
            </option>
          ))}
        </Select>
      </section>
    </div>
  );
}

interface SeedRowProps {
  seed: number;
  random: boolean;
}

function SeedRow({ seed, random }: SeedRowProps) {
  return (
    <div className="seed-row-panel">
      {random && (
        <>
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
        </>
      )}
      <PresetMenu />
    </div>
  );
}

function PresetMenu() {
  const presets = useStore((s) => s.current?.meta.presets) || [];
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
  return (
    <div className="preset-menu-anchor">
      <Button variant="ghost" icon="heart" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(true)}>
        {presets.length ? `Presets · ${presets.length}` : "Presets"}
      </Button>
      {open && (
        <div ref={ref} className="menu preset-menu" role="menu">
          {presets.map((p) => (
            <div key={p.name} className="preset-menu-row">
              <button
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  actions.applyPreset(p);
                }}
              >
                <span>{p.name}</span>
                <span className="mono dim">{p.seed}</span>
              </button>
              <IconButton icon="trash" label={`Delete preset ${p.name}`} onClick={() => actions.deletePreset(p.name)} />
            </div>
          ))}
          {presets.length === 0 && <p className="menu-note">Save a seed and its settings to come back to them.</p>}
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              keepAsPreset();
            }}
          >
            <Icon name="plus" size={15} /> Save current as preset
          </button>
        </div>
      )}
    </div>
  );
}

function KnobRow({ name, spec, value, animated }: { name: string; spec: KnobSpec; value: KnobValue; animated: boolean }) {
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(menu, () => setMenu(false), menuRef);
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
        <IconButton className="knob-more" icon="more" label={`More for ${spec.label}`} onClick={() => setMenu(true)} />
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
        <div ref={menuRef} className="menu knob-menu" role="menu">
          {numeric && (
            <button role="menuitem" onClick={() => { setMenu(false); actions.openDialog("animate", { knob: name }); }}>
              <Icon name="animate" size={15} /> {animated ? "Edit animation…" : "Animate…"}
            </button>
          )}
          {animated && (
            <button role="menuitem" onClick={() => { setMenu(false); actions.setAnimation(name, null); }}>
              Stop animating
            </button>
          )}
          <button role="menuitem" onClick={() => { setMenu(false); actions.resetKnob(name); actions.recordHistory(); }}>
            Reset to default
          </button>
          <button role="menuitem" onClick={() => { setMenu(false); actions.openDialog("learn-knob", { knob: name, type: spec.type }); }}>
            <Icon name="learn" size={15} /> Learn about {spec.type === "range" || spec.type === "int" ? "numbers" : spec.type}
          </button>
        </div>
      )}
    </div>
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
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(open, () => setOpen(false), ref);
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
        <IconButton icon="shuffle" label="Shuffle colour order" onClick={() => actions.setKnobs({ [name]: shuffle(colors) }, { record: true })} />
        <IconButton icon="chevronDown" label="Choose a palette" onClick={() => setOpen(true)} />
      </div>
      {open && (
        <div ref={ref} className="menu palette-menu" role="menu">
          <button
            role="menuitem"
            title="Build a palette around the second colour"
            onClick={() => {
              setOpen(false);
              actions.setKnobs({ [name]: harmonize(colors[1] || colors[0] || "#b5452f", colors.length) }, { record: true });
            }}
          >
            <Icon name="mutate" size={15} /> Harmonize from colour 2
          </button>
          {PALETTES.map((p) => (
            <button
              key={p.name}
              role="menuitem"
              onClick={() => {
                setOpen(false);
                actions.setKnobs({ [name]: p.colors.slice(0, Math.max(2, colors.length || p.colors.length)) }, { record: true });
              }}
            >
              <span className="palette-preview">
                {p.colors.map((c) => (
                  <span key={c} style={{ background: c }} />
                ))}
              </span>
              {p.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function shuffle<T>(a: T[]) {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}
