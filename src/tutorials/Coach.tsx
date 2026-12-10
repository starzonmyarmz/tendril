import clsx from "clsx";
import { actions, useStore } from "../state/store";
import { openLink } from "../blocks/BlockInfo";
import { Button, IconButton } from "../ui/controls";
import { Icon } from "../ui/Icon";
import { setLoadedData } from "../data/store";
import { back, exitTutorial, next, returnToLesson, useRunner } from "./runner";

function nextLabel(last: boolean, waiting: boolean) {
  if (last) return "Finish";
  return waiting ? "Skip" : "Next";
}

/** The floating lesson card shown while a tutorial runs. */
export function Coach() {
  const { tutorial, step, sketchId, satisfied } = useRunner();
  const currentId = useStore((s) => s.current?.id);
  const view = useStore((s) => s.view);
  const dialog = useStore((s) => s.dialog);
  const s = tutorial?.steps[step];
  const otherSketch = currentId !== sketchId;
  const away = otherSketch || (view !== "blocks" && !s?.panel);
  if (!tutorial || !s) return null;
  const last = step === tutorial.steps.length - 1;

  return (
    <section className={clsx("coach", dialog && "is-behind")} aria-label={`Lesson: ${tutorial.title}`} aria-live="polite">
      <header className="coach-head">
        <span className="coach-count mono">
          {step + 1} / {tutorial.steps.length}
        </span>
        <span className="coach-lesson">{tutorial.title}</span>
        <IconButton icon="close" label="Leave the lesson" onClick={exitTutorial} />
      </header>
      <div className="coach-progress" aria-hidden="true">
        {tutorial.steps.map((_, i) => (
          <span key={i} className={clsx(i < step && "is-done", i === step && "is-current")} />
        ))}
      </div>
      {away && otherSketch && (
        <div className="coach-body">
          <p>This lesson happens in its own sketch.</p>
          <div className="coach-actions">
            <Button variant="primary" onClick={() => void returnToLesson()}>
              Back to the lesson
            </Button>
          </div>
        </div>
      )}
      {away && !otherSketch && (
        <div className="coach-body">
          <p>This step happens in Edit, with the blocks.</p>
          <div className="coach-actions">
            <Button variant="primary" onClick={() => actions.setView("blocks")}>
              Back to Edit
            </Button>
          </div>
        </div>
      )}
      {!away && (
        <div className="coach-body">
          <h3 className="coach-title">
            {s.title}
            {satisfied && (
              <span className="coach-done" aria-label="Done">
                <Icon name="check" size={16} />
              </span>
            )}
          </h3>
          <p>{s.body}</p>
          {s.action === "open-data" && (
            <div>
              <Button
                icon="data"
                onClick={() => {
                  setLoadedData(null);
                  actions.openDialog("data");
                }}
              >
                Open data
              </Button>
            </div>
          )}
          {s.learn && (
            <p className="coach-learn">
              <button type="button" className="link" onClick={() => openLink(s.learn!.url)}>
                {s.learn.label}
              </button>
              <span className="dim"> · {s.learn.source}</span>
            </p>
          )}
          <div className="coach-actions">
            <Button variant="ghost" onClick={back} disabled={step === 0}>
              Back
            </Button>
            <Button variant={!s.check || satisfied ? "primary" : "ghost"} onClick={next}>
              {nextLabel(last, !!s.check && !satisfied)}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
