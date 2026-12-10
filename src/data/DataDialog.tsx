import { useEffect, useMemo, useState } from "react";
import { useStore } from "../state/store";
import { renderThumbnail } from "../sketch/offscreen";
import { Button, Dialog } from "../ui/controls";
import { KIND_LABELS, type FieldInfo, type LoadedData } from "./schema";
import { suggestSketches, type Suggestion } from "./suggest";
import { SAMPLES, attachData, chooseDataFile, createFromSuggestion, loadSample, setLoadedData, tidyRecords, useLoadedData } from "./store";
import "./data.css";

type Step = "pick" | "schema" | "suggest";

interface DataDialogProps {
  onClose: () => void;
  props: Record<string, unknown>;
}

export function DataDialog({ onClose, props }: DataDialogProps) {
  const current = useStore((s) => s.current);
  const loaded = useLoadedData();
  const [step, setStep] = useState<Step>(() => {
    if (!loaded) return "pick";
    return props.step === "suggest" ? "suggest" : "schema";
  });
  const [busy, setBusy] = useState(false);

  async function take(load: () => Promise<LoadedData | null>) {
    setBusy(true);
    try {
      const data = await load();
      if (data) {
        setLoadedData(data);
        setStep(props.step === "suggest" ? "suggest" : "schema");
      }
    } finally {
      setBusy(false);
    }
  }

  const attached = current?.files["data.json"] ? current.meta.dataFile || "data.json" : null;

  return (
    <Dialog title={step === "suggest" ? "Sketch ideas from your data" : "Data"} onClose={onClose} width={step === "pick" ? 520 : 780}>
      <div className="stack data-dialog">
        {attached && step !== "suggest" && (
          <p className="data-attached">
            This sketch uses <span className="mono">{attached}</span>.
          </p>
        )}
        {step === "pick" && <PickStep busy={busy} onChoose={() => take(chooseDataFile)} onSample={(file) => take(() => loadSample(file))} />}
        {step === "schema" && loaded && (
          <>
            <SchemaView data={loaded} />
            <div className="dialog-actions">
              <Button variant="ghost" onClick={() => setStep("pick")}>
                Choose other data
              </Button>
              {current && (
                <Button
                  onClick={async () => {
                    await attachData(loaded);
                    onClose();
                  }}
                >
                  Use with this sketch
                </Button>
              )}
              <Button variant="primary" onClick={() => setStep("suggest")}>
                Suggest sketches
              </Button>
            </div>
          </>
        )}
        {step === "suggest" && loaded && (
          <SuggestView
            data={loaded}
            onBack={() => setStep("schema")}
            onPick={async (s) => {
              onClose();
              await createFromSuggestion(s, loaded);
            }}
          />
        )}
      </div>
    </Dialog>
  );
}

interface PickStepProps {
  busy: boolean;
  onChoose: () => void;
  onSample: (file: string) => void;
}

function PickStep({ busy, onChoose, onSample }: PickStepProps) {
  return (
    <>
      <p>Load a JSON, CSV or TSV file. Tendril reads its rows and works out what each column holds, so you can turn it into art.</p>
      <div>
        <Button variant="primary" icon="data" disabled={busy} onClick={onChoose}>
          Choose a file…
        </Button>
      </div>
      <div>
        <p className="data-sub eyebrow">Or try a sample</p>
        <ul className="data-samples">
          {SAMPLES.map((s) => (
            <li key={s.file}>
              <button type="button" className="data-sample" disabled={busy} onClick={() => onSample(s.file)}>
                <span className="data-sample-title">{s.title}</span>
                <span className="data-sample-desc">{s.description}</span>
                <span className="data-sample-file mono">{s.file}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

function shortDate(iso: string | undefined) {
  return iso ? iso.slice(0, 10) : "";
}

function formatNum(n: number) {
  return Math.abs(n) >= 1000 ? Math.round(n).toLocaleString() : String(Number(n.toPrecision(4)));
}

function rangeText(f: FieldInfo) {
  if (f.kind === "date") return f.minDate === f.maxDate ? shortDate(f.minDate) : `${shortDate(f.minDate)} to ${shortDate(f.maxDate)}`;
  if ((f.kind === "number" || f.kind === "lat" || f.kind === "lon") && f.min != null && f.max != null) return `${formatNum(f.min)} to ${formatNum(f.max)}`;
  if (f.categories?.length) {
    const top = f.categories.slice(0, 4).map((c) => `${c.value} (${c.count})`);
    return f.categories.length > 4 ? `${top.join(", ")}, …` : top.join(", ");
  }
  if (f.kind === "array" || f.kind === "object") return "";
  return f.distinct === 1 ? "1 value" : `${f.distinct} different values`;
}

function sampleText(value: unknown) {
  if (value == null) return "";
  if (typeof value === "number") return formatNum(value);
  if (typeof value === "object") return JSON.stringify(value).slice(0, 40);
  return String(value);
}

interface SchemaViewProps {
  data: LoadedData;
}

function SchemaView({ data }: SchemaViewProps) {
  const { schema } = data;
  return (
    <>
      <p className="data-summary">
        <span className="mono">{data.fileName}</span>
        <span>{schema.rows === 1 ? "1 row" : `${schema.rows.toLocaleString()} rows`}</span>
        <span>{schema.fields.length === 1 ? "1 field" : `${schema.fields.length} fields`}</span>
        {schema.shape === "tree" && <span>a tree {schema.depth} levels deep, laid out as one row per branch</span>}
      </p>
      <div className="data-table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col" className="eyebrow">Field</th>
              <th scope="col" className="eyebrow">Kind</th>
              <th scope="col" className="eyebrow">Range or values</th>
              <th scope="col" className="eyebrow">Examples</th>
            </tr>
          </thead>
          <tbody>
            {schema.fields.map((f) => (
              <tr key={f.name}>
                <th scope="row" className="mono">
                  {f.name}
                </th>
                <td>{KIND_LABELS[f.kind]}</td>
                <td className="mono">{rangeText(f)}</td>
                <td className="mono dim">{f.sample.slice(0, 3).map(sampleText).join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

interface SuggestViewProps {
  data: LoadedData;
  onBack: () => void;
  onPick: (s: Suggestion) => void;
}

function SuggestView({ data, onBack, onPick }: SuggestViewProps) {
  const suggestions = useMemo(() => suggestSketches(data), [data]);
  const records = useMemo(() => tidyRecords(data.records), [data]);
  return (
    <>
      <p>
        Ideas for <span className="mono">{data.fileName}</span>. Each one opens as a new sketch with the data attached, ready to change.
      </p>
      {suggestions.length === 0 && <p className="dim">This data has no rows to draw yet.</p>}
      <ul className="data-ideas">
        {suggestions.map((s) => (
          <li key={s.id}>
            <SuggestionCard suggestion={s} records={records} onPick={() => onPick(s)} />
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <Button variant="ghost" onClick={onBack}>
          Back to the data
        </Button>
      </div>
    </>
  );
}

interface SuggestionCardProps {
  suggestion: Suggestion;
  records: ReturnType<typeof tidyRecords>;
  onPick: () => void;
}

function SuggestionCard({ suggestion, records, onPick }: SuggestionCardProps) {
  const [thumb, setThumb] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    renderThumbnail({ sketchJs: suggestion.code }, { seed: 7, params: {}, animations: {}, size: null, data: records }, 320, abort.signal)
      .then((url) => !abort.signal.aborted && setThumb(url))
      .catch(() => !abort.signal.aborted && setFailed(true));
    return () => abort.abort();
  }, [suggestion.code, records]);
  return (
    <button type="button" className="data-idea" onClick={onPick}>
      <span className="data-idea-thumb">
        {thumb && <img src={thumb} alt="" />}
        {!thumb && <span className="dim">{failed ? "No preview" : "Drawing…"}</span>}
      </span>
      <span className="data-idea-title">{suggestion.title}</span>
      <span className="data-idea-desc">{suggestion.description}</span>
    </button>
  );
}

