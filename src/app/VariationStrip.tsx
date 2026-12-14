import { useCallback, useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import type { KnobValues } from "../../runtime/tendril.d.ts";
import { actions, currentKnobs, getState, setState, useStore } from "../state/store";
import { useOnScreen } from "../sketch/useOnScreen";
import { useThumbnail } from "../sketch/useThumbnail";
import { newSeed, type HistoryEntry, type Sketch, type SketchMeta } from "../lib/sketchFormat";
import { IconButton, Segmented, Slider } from "../ui/controls";
import { sameValue } from "../lib/sameValue";
import { usesRandomness } from "../lib/usesRandomness";
import { canMutate, distinctMutations, mutateSettings } from "../generators/mutate";

const COUNT = 8;

type Tab = "seeds" | "mutations" | "history";

function shownTab(chosen: Tab, random: boolean, mutable: boolean): Tab {
  if (chosen === "seeds" && !random) return mutable ? "mutations" : "history";
  if (chosen === "mutations" && !mutable) return random ? "seeds" : "history";
  return chosen;
}

const HINTS = {
  seeds: "The same sketch with different random numbers.",
  mutations: "Random changes to your knobs.",
};

function historyHint(versions: number, picked: boolean, comparing: boolean) {
  if (comparing || versions === 0) return null;
  if (versions === 1) return "Seeds and knob settings you’ve tried.";
  return picked ? "Pick another version to compare." : "Seeds and knob settings you’ve tried. Shift-click two to compare.";
}

/** Whether the sketch looks like `entry` now. Knobs it has gained or lost since don't count. */
function isShown(entry: HistoryEntry, { seed, params = {} }: SketchMeta) {
  return entry.seed === seed && Object.entries(entry.params).every(([k, v]) => !(k in params) || sameValue(params[k], v));
}

interface Candidate {
  seed: number;
  /** Left out, it's drawn with the sketch's knobs as they are now. */
  params?: KnobValues;
}

export function VariationStrip() {
  const current = useStore((s) => s.current)!;
  const schema = useStore((s) => s.schema);
  const ready = useStore((s) => s.runtime.ready);
  const compare = useStore((s) => s.compare);
  const [chosenTab, setTab] = useState<Tab>("seeds");
  const [batch, setBatch] = useState(0);
  const [strength, setStrength] = useState(mutateSettings.strength);
  const [mutations, setMutations] = useState<Candidate[]>([]);
  const [picked, setPicked] = useState<HistoryEntry | null>(null);
  const history = current.meta.history || [];
  const shown = history.findIndex((h) => isShown(h, current.meta));
  const mutable = canMutate(schema, current.meta.params);
  const random = usesRandomness(current.files["sketch.js"]);
  const tab = shownTab(chosenTab, random, mutable);

  const seeds = useMemo<Candidate[]>(() => Array.from({ length: COUNT }, () => ({ seed: newSeed() })), [batch, current.id]);

  const remutate = useCallback(() => {
    const s = getState();
    if (!s.current) return;
    const { seed } = s.current.meta;
    const reseed = usesRandomness(s.current.files["sketch.js"]);
    const strengths = Array.from({ length: COUNT }, (_, i) => Math.max(0.05, mutateSettings.strength * (1 + i * 0.25)));
    setMutations(
      distinctMutations(s.schema, currentKnobs(), strengths).map((params, i) => ({ seed: reseed && i % 2 === 1 ? newSeed() : seed, params })),
    );
  }, []);

  useEffect(() => {
    if (tab === "mutations" && ready) remutate();
  }, [tab, ready, current.id, remutate]);

  function adopt(c: Candidate) {
    actions.restoreHistory({ seed: c.seed, params: c.params || {}, at: Date.now() });
    actions.recordHistory();
    if (tab === "mutations") remutate();
  }

  if (!random && !mutable && history.length === 0) return null;

  const historyLabel = history.length ? `History (${history.length})` : "History";
  const hint = tab === "history" ? historyHint(history.length, !!picked, !!compare) : HINTS[tab];

  return (
    <div className="variations">
      <div className="variations-head">
        {random || mutable ? (
          <Segmented
            label="Variations"
            value={tab}
            onChange={setTab}
            options={[
              ...(random ? [{ value: "seeds" as const, label: "Seeds" }] : []),
              ...(mutable ? [{ value: "mutations" as const, label: "Mutations" }] : []),
              { value: "history", label: historyLabel },
            ]}
          />
        ) : (
          <h2 className="eyebrow">{historyLabel}</h2>
        )}
        {hint && <span className="variations-hint variations-about">{hint}</span>}
        {tab === "seeds" && <IconButton icon="shuffle" label="Show different seeds" onClick={() => setBatch((b) => b + 1)} />}
        {tab === "mutations" && (
          <div className="variations-tools">
            <span className="variations-label">Strength</span>
            <Slider
              label="Mutation strength"
              value={strength}
              min={0.02}
              max={0.5}
              step={0.01}
              onChange={(v) => {
                mutateSettings.strength = v;
                setStrength(v);
              }}
              onCommit={remutate}
            />
            <IconButton icon="shuffle" label="Show different mutations" onClick={remutate} />
          </div>
        )}
        {tab === "history" && compare && (
          <button className="link variations-hint" onClick={() => setState({ compare: null })}>
            Close comparison
          </button>
        )}
      </div>
      <div className="variation-row">
        {tab === "seeds" &&
          seeds.map((c) => (
            <VariationThumb
              key={c.seed}
              label={`Seed ${c.seed}`}
              sketch={current}
              candidate={c}
              active={current.meta.seed === c.seed}
              onClick={() => actions.setSeed(c.seed)}
            />
          ))}
        {tab === "mutations" &&
          mutations.map((c, i) => (
            <VariationThumb key={`${c.seed}-${i}`} label={`Mutation ${i + 1}`} sketch={current} candidate={c} onClick={() => adopt(c)} />
          ))}
        {tab === "history" && history.length === 0 && (
          <p className="variations-empty">Every seed and knob setting you try is kept here.</p>
        )}
        {tab === "history" &&
          history.map((h, i) => (
            <VariationThumb
              key={h.at}
              label={`Version ${history.length - i}, seed ${h.seed}`}
              sketch={current}
              candidate={h}
              current={i === shown}
              picked={picked === h}
              onClick={(e) => {
                if (!e.shiftKey) return actions.restoreHistory(h);
                if (picked && picked !== h) {
                  setState({ compare: [picked, h] });
                  setPicked(null);
                } else setPicked(h);
              }}
            />
          ))}
      </div>
    </div>
  );
}

interface VariationThumbProps {
  label: string;
  sketch: Sketch;
  candidate: Candidate;
  active?: boolean;
  /** The version the sketch is showing. */
  current?: boolean;
  /** Picked to compare with another. */
  picked?: boolean;
  onClick: (e: React.MouseEvent) => void;
}

function VariationThumb({ label, sketch, candidate, active, current, picked, onClick }: VariationThumbProps) {
  const [ref, onScreen] = useOnScreen<HTMLButtonElement>();
  const url = useThumbnail(onScreen ? sketch : null, candidate.seed, candidate.params, 160);
  return (
    <button
      ref={ref}
      className={clsx("variation-thumb", (active || current) && "is-active", picked && "is-picked")}
      aria-pressed={active ?? picked}
      aria-current={current || undefined}
      onClick={onClick}
      title={label}
    >
      {url ? <img src={url} alt="" /> : <span className="thumb-loading" />}
    </button>
  );
}
