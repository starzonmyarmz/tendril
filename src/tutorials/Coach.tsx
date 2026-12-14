import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import clsx from "clsx";
import { actions, useStore, type View } from "../state/store";
import { openLink } from "../lib/openLink";
import { CodeText } from "../ui/CodeText";
import { Button, IconButton } from "../ui/controls";
import { Icon } from "../ui/Icon";
import { openDataPicker } from "../data/store";
import { back, exitTutorial, next, returnToLesson, useRunner } from "./runner";
import { LessonText } from "./LessonText";
import { placeCard, type Box, type Spot } from "./placement";

const COACH_WIDTH = 320;
const SETTLE_MS = 200;

function nextLabel(last: boolean, waiting: boolean) {
  if (last) return "Finish";
  return waiting ? "Skip" : "Next";
}

/** The floating lesson card shown while a tutorial runs. */
export function Coach() {
  const { tutorial, step, sketchId, satisfied, missing } = useRunner();
  const currentId = useStore((s) => s.current?.id);
  const view = useStore((s) => s.view);
  const dialog = useStore((s) => s.dialog);
  const s = tutorial?.steps[step];
  const otherSketch = currentId !== sketchId;
  const away = otherSketch || (view !== "blocks" && !s?.panel);
  const { ref, spot, settling } = useCoachSpot(!!tutorial, view, away, `${step}:${satisfied}`);
  if (!tutorial || !s) return null;
  const last = step === tutorial.steps.length - 1;

  return (
    <section
      ref={ref}
      className={clsx("coach", dialog && "is-behind", spot && "is-placed", settling && "is-settling")}
      style={spot ?? undefined}
      aria-label={`Lesson: ${tutorial.title}`}
      aria-live="polite"
    >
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
          <p>
            <LessonText>{s.body}</LessonText>
          </p>
          {missing && (
            <p className="coach-missing">
              <LessonText>{missing}</LessonText>
            </p>
          )}
          {s.action === "open-data" && (
            <div>
              <Button icon="data" onClick={openDataPicker}>
                Open data
              </Button>
            </div>
          )}
          {s.learn && (
            <p className="coach-learn">
              <button type="button" className="link" onClick={() => openLink(s.learn!.url)}>
                <CodeText>{s.learn.label}</CodeText>
              </button>
              <span className="dim">{s.learn.source}</span>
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

const OBSTACLES: [string, number][] = [
  [".blk.is-lit", 20],
  [".flyout .is-highlighted", 20],
  [".variations", 8],
  [".playback", 8],
  [".flyout", 6],
  [".block-info", 6],
  [".panel:not(.is-collapsed) .panel-section", 4],
  [".mat", 3],
  [".blk-stack", 2],
];

function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

function areasFor(view: View, away: boolean) {
  const panel = ".panel:not(.is-collapsed)";
  if (view === "blocks" && !away) return [".blocks-canvas-area", panel];
  return [panel, ".workspace"];
}

/**
 * Keeps the card in the corner where it hides the least of what the step is about.
 * On a switch between Edit and Play it hides the card, waits for the new layout, and fades it in at its new spot.
 */
function useCoachSpot(active: boolean, view: View, away: boolean, key: string) {
  const ref = useRef<HTMLElement>(null);
  const [spot, setSpot] = useState<Spot | null>(null);
  const spotRef = useRef<Spot | null>(null);
  const mode = `${view}:${away}`;
  const [shownMode, setShownMode] = useState(mode);
  const settling = active && shownMode !== mode;

  useLayoutEffect(() => {
    const card = ref.current;
    if (!active || !card) {
      if (!active) {
        spotRef.current = null;
        setSpot(null);
      }
      setShownMode(mode);
      return;
    }
    let frame = 0;
    let timer = 0;

    const reveal = (next: Spot | null) => {
      spotRef.current = next;
      flushSync(() => setSpot(next));
      card.getBoundingClientRect();
      setShownMode(mode);
    };

    const measure = () => {
      frame = 0;
      timer = 0;
      if (!settling && document.querySelector(".blocks-editor.is-dragging, body[data-resizing]")) return;
      const areas = areasFor(view, away)
        .map((sel) => document.querySelector(sel))
        .filter((el): el is Element => !!el)
        .map(boxOf);
      const obstacles = OBSTACLES.flatMap(([sel, weight]) => [...document.querySelectorAll(sel)].map((el) => ({ box: boxOf(el), weight })));
      const inset = parseFloat(getComputedStyle(card).getPropertyValue("--space-4")) || 16;
      const next = placeCard(areas, { width: COACH_WIDTH, height: card.offsetHeight, renderedWidth: card.offsetWidth }, inset, obstacles, settling ? null : spotRef.current);
      if (settling) return reveal(next);
      const prev = spotRef.current;
      if (next && prev && next.left === prev.left && next.top === prev.top && next.width === prev.width) return;
      spotRef.current = next;
      setSpot(next);
    };
    const schedule = () => {
      if (!frame && !settling) frame = requestAnimationFrame(measure);
    };

    if (settling) timer = window.setTimeout(measure, SETTLE_MS);
    else measure();
    const ro = new ResizeObserver(schedule);
    ro.observe(card);
    const app = document.querySelector(".app");
    const mo = new MutationObserver(schedule);
    if (app) mo.observe(app, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style"] });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      ro.disconnect();
      mo.disconnect();
      window.removeEventListener("resize", schedule);
    };
  }, [active, mode, settling, key]);

  return { ref, spot, settling };
}
