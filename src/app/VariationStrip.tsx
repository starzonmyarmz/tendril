import { useCallback, useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import type { KnobValues } from "../../runtime/tendril.d.ts";
import { actions, currentKnobs, getState, setState, useStore } from "../state/store";
import { useOnScreen } from "../sketch/useOnScreen";
import { useThumbnail } from "../sketch/useThumbnail";
import { newSeed, type HistoryEntry, type Sketch } from "../lib/sketchFormat";
import { IconButton, Segmented, Slider } from "../ui/controls";
import { usesRandomness } from "../lib/usesRandomness";
import { mutateSettings, mutateValues } from "../generators/mutate";

const COUNT = 8;

type Tab = "seeds" | "mutations" | "history";

function shownTab(chosen: Tab, random: boolean, hasKnobs: boolean): Tab {
  if (random || chosen !== "seeds") return chosen;
  return hasKnobs ? "mutations" : "history";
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
  const hasKnobs = Object.keys(schema).length > 0;
  const random = usesRandomness(current.files["sketch.js"]);
  const tab = shownTab(chosenTab, random, hasKnobs);

  const seeds = useMemo<Candidate[]>(() => Array.from({ length: COUNT }, () => ({ seed: newSeed() })), [batch, current.id]);

  const remutate = useCallback(() => {
    const s = getState();
    if (!s.current) return;
    const base = currentKnobs();
    setMutations(
      Array.from({ length: COUNT }, (_, i) => ({
        seed: i % 2 === 1 ? newSeed() : s.current!.meta.seed,
        params: mutateValues(s.schema, base, Math.max(0.05, mutateSettings.strength * (1 + i * 0.25))),
      })),
    );
  }, []);

  useEffect(() => {
    if (tab === "mutations" && ready && hasKnobs) remutate();
  }, [tab, ready, hasKnobs, current.id, remutate]);

  function adopt(c: Candidate) {
    actions.restoreHistory({ seed: c.seed, params: c.params || {}, at: Date.now() });
    actions.recordHistory();
    if (tab === "mutations") remutate();
  }

  if (!random && !hasKnobs && history.length === 0) return null;

  return (
    <div className="variations">
      <div className="variations-head">
        <Segmented
          label="Variations"
          value={tab}
          onChange={setTab}
          options={[
            ...(random ? [{ value: "seeds" as const, label: "Seeds" }] : []),
            { value: "mutations", label: "Mutations" },
            { value: "history", label: history.length ? `History (${history.length})` : "History" },
          ]}
        />
        {tab === "seeds" && <IconButton icon="shuffle" label="Show different seeds" onClick={() => setBatch((b) => b + 1)} />}
        {tab === "mutations" && hasKnobs && (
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
        {tab === "history" && !compare && history.length > 1 && (
          <span className="variations-hint">{picked ? "Pick another version to compare" : "Shift-click two versions to compare"}</span>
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
        {tab === "mutations" && !hasKnobs && (
          <p className="variations-empty">Mutations nudge a sketch’s knobs. This sketch doesn’t have any yet.</p>
        )}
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
              active={picked === h}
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
  onClick: (e: React.MouseEvent) => void;
}

function VariationThumb({ label, sketch, candidate, active, onClick }: VariationThumbProps) {
  const [ref, onScreen] = useOnScreen<HTMLButtonElement>();
  const url = useThumbnail(onScreen ? sketch : null, candidate.seed, candidate.params, 160);
  return (
    <button ref={ref} className={clsx("variation-thumb", active && "is-active")} aria-pressed={active} onClick={onClick} title={label}>
      {url ? <img src={url} alt="" /> : <span className="thumb-loading" />}
    </button>
  );
}
