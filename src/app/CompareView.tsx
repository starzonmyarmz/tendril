import { actions, setState, useStore } from "../state/store";
import { useThumbnail } from "../sketch/useThumbnail";
import { sameValue } from "../lib/sameValue";
import type { HistoryEntry } from "../lib/sketchFormat";
import { Button } from "../ui/controls";

export function CompareView() {
  const current = useStore((s) => s.current)!;
  const compare = useStore((s) => s.compare)!;
  return (
    <div className="compare">
      {compare.map((entry, i) => (
        <CompareSide key={i} entry={entry} other={compare[1 - i]} />
      ))}
      <span className="sr-only">Comparing two versions of {current.meta.title}</span>
    </div>
  );
}

function CompareSide({ entry, other }: { entry: HistoryEntry; other: HistoryEntry }) {
  const current = useStore((s) => s.current)!;
  const url = useThumbnail(current, entry.seed, entry.params, 900);
  const diffs = Object.keys(entry.params).filter((k) => !sameValue(entry.params[k], other.params[k]));
  return (
    <figure className="compare-side">
      <div className="mat compare-mat">{url ? <img src={url} alt={`Seed ${entry.seed}`} /> : <span className="thumb-loading" />}</div>
      <figcaption className="mono">
        seed {entry.seed}
        {diffs.length > 0 && <span className="dim"> · {diffs.map((k) => `${k} ${fmt(entry.params[k])}`).join(" · ")}</span>}
      </figcaption>
      <Button
        onClick={() => {
          actions.restoreHistory(entry);
          setState({ compare: null });
        }}
      >
        Keep this one
      </Button>
    </figure>
  );
}

function fmt(v: unknown) {
  if (typeof v === "number") return Number(v.toFixed(3)).toString();
  if (Array.isArray(v)) return "palette";
  return String(v);
}
