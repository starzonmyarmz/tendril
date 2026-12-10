import { useEffect, useState } from "react";
import { actions, useStore } from "../state/store";
import { Button } from "../ui/controls";
import { Icon } from "../ui/Icon";
import { useOnScreen } from "../sketch/useOnScreen";
import { useThumbnail } from "../sketch/useThumbnail";
import { parseMeta, type Sketch } from "../lib/sketchFormat";
import { startTutorial, useProgress, useRunner } from "../tutorials/runner";
import { TUTORIALS, type Tutorial } from "../tutorials/tutorials";
import { compileWorkspaceJson } from "../blocks";

export interface ExampleInfo {
  slug: string;
  title: string;
  description?: string;
  techniques?: string[];
}

const examplesBase = `${import.meta.env.BASE_URL}examples/`;

let examplesCache: Promise<ExampleInfo[]> | null = null;
export function loadExamples(): Promise<ExampleInfo[]> {
  if (!examplesCache) {
    examplesCache = fetch(`${examplesBase}index.json`)
      .then((r) => r.json() as Promise<string[]>)
      .then((slugs) =>
        Promise.all(
          slugs.map((slug) =>
            fetch(`${examplesBase}${slug}/tendril.json`)
              .then((r) => r.json())
              .then((m) => ({ slug, ...m }) as ExampleInfo)
              .catch(() => ({ slug, title: slug })),
          ),
        ),
      )
      .catch(() => []);
  }
  return examplesCache;
}

export function BrowseView() {
  const libraryEmpty = useStore((s) => s.library.length === 0);
  const [examples, setExamples] = useState<ExampleInfo[]>([]);
  useEffect(() => {
    loadExamples().then(setExamples);
  }, []);

  return (
    <div className="browse">
      <div className="browse-inner">
        {libraryEmpty ? (
          <header className="browse-hero">
            <h1 className="browse-title">Make something that grows.</h1>
            <p className="browse-lede">
              Tendril turns a few rules and a random seed into artwork. Start with a short lesson, copy an example, or begin with a blank
              canvas.
            </p>
            <div className="browse-actions">
              <Button variant="primary" icon="learn" onClick={() => void startTutorial("first-piece")}>
                Start the first lesson
              </Button>
              <Button icon="plus" onClick={() => actions.createBlankSketch()}>
                New sketch
              </Button>
            </div>
          </header>
        ) : (
          <header className="browse-head">
            <h1 className="browse-title">Examples and lessons</h1>
            <Button icon="plus" onClick={() => actions.createBlankSketch()}>
              New sketch
            </Button>
          </header>
        )}

        <section aria-labelledby="browse-lessons">
          <h2 id="browse-lessons" className="browse-section-title eyebrow">
            Lessons
          </h2>
          <LessonList />
        </section>

        <section aria-labelledby="browse-examples">
          <h2 id="browse-examples" className="browse-section-title eyebrow">
            Examples
          </h2>
          <p className="browse-note">Each one opens as a copy you can change.</p>
          <ul className="example-grid">
            {examples.map((ex) => (
              <li key={ex.slug}>
                <ExampleCard example={ex} />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function LessonList() {
  const progress = useProgress();
  const running = useRunner().tutorial?.id;
  const library = useStore((s) => s.library);
  return (
    <ol className="lesson-grid">
      {TUTORIALS.map((t, i) => {
        const p = progress[t.id];
        const resumable = !!p?.sketchId && library.some((s) => s.id === p.sketchId);
        const step = resumable ? (p?.step ?? 0) : 0;
        const inProgress = running === t.id || (!p?.done && step > 0);
        return (
          <li key={t.id}>
            <button type="button" className="lesson-card" onClick={() => void startTutorial(t.id, { fresh: !!p?.done })}>
              <LessonThumb tutorial={t} />
              <span className="lesson-number mono">{String(i + 1).padStart(2, "0")}</span>
              <span className="lesson-title">{t.title}</span>
              <span className="lesson-summary">{t.summary}</span>
              <span className="lesson-meta mono">
                {inProgress ? `${t.minutes} min · step ${step + 1} of ${t.steps.length}` : `${t.minutes} min`}
                {p?.done && <Icon name="check" size={14} />}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function useLessonSketch(t: Tutorial): Sketch | null {
  const [sketch, setSketch] = useState<Sketch | null>(null);
  useEffect(() => {
    let alive = true;
    const data = t.sampleData
      ? fetch(`${import.meta.env.BASE_URL}sample-data/${t.sampleData}`)
          .then((r) => (r.ok ? r.text() : undefined))
          .catch(() => undefined)
      : Promise.resolve(undefined);
    data.then((dataJson) => {
      if (!alive) return;
      const files: Record<string, string> = { "sketch.js": compileWorkspaceJson(t.finished()) };
      if (dataJson) files["data.json"] = dataJson;
      setSketch({ id: `lesson-${t.id}`, path: "", files, meta: { title: t.sketchTitle, seed: 1 } });
    });
    return () => {
      alive = false;
    };
  }, [t]);
  return sketch;
}

function LessonThumb({ tutorial }: { tutorial: Tutorial }) {
  const sketch = useLessonSketch(tutorial);
  const [ref, onScreen] = useOnScreen<HTMLSpanElement>();
  const url = useThumbnail(onScreen ? sketch : null, 1, undefined, 320);
  return <span ref={ref} className="example-thumb">{url ? <img src={url} alt="" /> : <span className="thumb-loading" />}</span>;
}

function useExampleSketch(slug: string): Sketch | null {
  const [sketch, setSketch] = useState<Sketch | null>(null);
  useEffect(() => {
    let alive = true;
    const text = (name: string) => fetch(`${examplesBase}${slug}/${name}`).then((r) => (r.ok ? r.text() : undefined));
    Promise.all([text("sketch.js"), text("tendril.json")]).then(([sketchJs, metaRaw]) => {
      if (!alive || !sketchJs) return;
      setSketch({ id: `example-${slug}`, path: "", files: { "sketch.js": sketchJs }, meta: parseMeta(metaRaw, slug) });
    });
    return () => {
      alive = false;
    };
  }, [slug]);
  return sketch;
}

function ExampleCard({ example }: { example: ExampleInfo }) {
  const sketch = useExampleSketch(example.slug);
  const [ref, onScreen] = useOnScreen<HTMLButtonElement>();
  const url = useThumbnail(onScreen ? sketch : null, sketch?.meta.seed ?? 0, sketch?.meta.params, 320);
  return (
    <button ref={ref} className="example-card" onClick={() => actions.openExample(example.slug)} title={example.description}>
      <span className="example-thumb">{url ? <img src={url} alt="" /> : <span className="thumb-loading" />}</span>
      <span className="example-title">{example.title}</span>
      {example.techniques?.length ? <span className="example-tags">{example.techniques.join(" · ")}</span> : null}
    </button>
  );
}
