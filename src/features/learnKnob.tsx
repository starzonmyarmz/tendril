import { openUrl } from "@tauri-apps/plugin-opener";
import { registerDialog } from "../app/registry";
import { actions, getState } from "../state/store";
import { CodeText } from "../ui/CodeText";
import { Button, Dialog } from "../ui/controls";
import { Icon } from "../ui/Icon";
import "./learnKnob.css";

interface LearnLink {
  title: string;
  source: string;
  url: string;
}

interface Lesson {
  heading: string;
  body: string[];
  tip?: string;
  links: LearnLink[];
}

const CODING_TRAIN_P5 = "https://thecodingtrain.com/tracks/code-programming-with-p5-js";

const LESSONS: Record<string, Lesson> = {
  number: {
    heading: "Number knobs",
    body: [
      "A number knob holds one value between a smallest and a largest number. The sketch reads it every time it draws, so moving the slider changes the picture right away.",
      "Sketches often use numbers for counts (how many circles), sizes, speeds and how strong an effect is. Whole-number knobs only step by 1, which suits counts.",
    ],
    tip: "Right-click a number knob and choose Animate to make it change over time.",
    links: [
      { title: "Variables and the `map()` function", source: "The Coding Train", url: CODING_TRAIN_P5 },
      { title: "Randomness", source: "The Nature of Code", url: "https://natureofcode.com/random/" },
      { title: "Oscillation, for animating numbers", source: "The Nature of Code", url: "https://natureofcode.com/oscillation/" },
      { title: "`map()`", source: "p5.js reference", url: "https://p5js.org/reference/p5/map/" },
      { title: "`lerp()`", source: "p5.js reference", url: "https://p5js.org/reference/p5/lerp/" },
    ],
  },
  bool: {
    heading: "On and off switches",
    body: [
      "A switch is either on (`true`) or off (`false`). Sketches use it with an `if` statement to turn a part of the drawing on or off, like an outline or a background texture.",
    ],
    links: [
      { title: "Conditional statements", source: "The Coding Train", url: CODING_TRAIN_P5 },
      { title: "`if`", source: "p5.js reference", url: "https://p5js.org/reference/p5/if/" },
      { title: "`Boolean`", source: "p5.js reference", url: "https://p5js.org/reference/p5/Boolean/" },
    ],
  },
  color: {
    heading: "Color knobs",
    body: [
      "A color knob holds one color, written as a hex code like `#1a1917`. The first two digits after `#` are red, the next two green and the last two blue.",
      "Sketches pass it to `fill()` or `stroke()` to paint shapes, or to `background()` to paint the whole canvas.",
    ],
    links: [
      { title: "Color in p5.js", source: "The Coding Train", url: CODING_TRAIN_P5 },
      { title: "`fill()`", source: "p5.js reference", url: "https://p5js.org/reference/p5/fill/" },
      { title: "`color()`", source: "p5.js reference", url: "https://p5js.org/reference/p5/color/" },
    ],
  },
  palette: {
    heading: "Palettes",
    body: [
      "A palette is a short list of colors that belong together. Sketches usually pick one at random for each shape, or blend between them, so the whole picture stays in harmony.",
      "Try a ready-made palette from the list, shuffle the order, or change single colors. Fewer colors often look calmer.",
    ],
    links: [
      { title: "Arrays", source: "The Coding Train", url: CODING_TRAIN_P5 },
      { title: "`random()`", source: "p5.js reference", url: "https://p5js.org/reference/p5/random/" },
      { title: "`lerpColor()`", source: "p5.js reference", url: "https://p5js.org/reference/p5/lerpColor/" },
    ],
  },
  choice: {
    heading: "Choices",
    body: [
      "A choice knob picks one option from a short list, such as a shape or a style. The sketch checks which option is picked and draws something different for each.",
    ],
    links: [
      { title: "Conditional statements", source: "The Coding Train", url: CODING_TRAIN_P5 },
      { title: "`if`", source: "p5.js reference", url: "https://p5js.org/reference/p5/if/" },
    ],
  },
};

function lessonFor(type: string): Lesson {
  if (type === "range" || type === "int") return LESSONS.number;
  return LESSONS[type] || LESSONS.number;
}

export async function openLink(url: string) {
  try {
    if ("__TAURI_INTERNALS__" in window) {
      await openUrl(url);
      return;
    }
  } catch {
    // fall through to the browser
  }
  window.open(url, "_blank", "noopener");
}

function LearnKnobDialog({ onClose, props }: { onClose: () => void; props: Record<string, unknown> }) {
  const key = String(props.knob || "");
  const type = String(props.type || "range");
  const spec = getState().schema[key];
  const lesson = lessonFor(type);
  const numeric = type === "range" || type === "int";

  return (
    <Dialog title={lesson.heading} onClose={onClose} width={480}>
      <div className="learn-knob">
        {spec && (
          <p className="learn-knob-name">
            <span className="dim">Knob</span> {spec.label} <code className="dim">P.{key}</code>
          </p>
        )}
        {lesson.body.map((p) => (
          <p key={p}>
            <CodeText>{p}</CodeText>
          </p>
        ))}
        {lesson.tip && <p className="learn-knob-tip">{lesson.tip}</p>}
        <div>
          <h3 className="learn-knob-sub eyebrow">Learn more</h3>
          <ul className="learn-links">
            {lesson.links.map((l) => (
              <li key={l.title + l.source}>
                <button className="learn-link" onClick={() => openLink(l.url)}>
                  <span>
                    <span className="learn-link-title">
                      <CodeText>{l.title}</CodeText>
                    </span>
                    <span className="learn-link-source">{l.source}</span>
                  </span>
                  <Icon name="external" size={15} />
                </button>
              </li>
            ))}
          </ul>
        </div>
        <p className="learn-credit">
          Lessons by Daniel Shiffman: The Coding Train videos and The Nature of Code book, free to read at natureofcode.com. Reference pages from the p5.js
          project by the Processing Foundation.
        </p>
        {numeric && (
          <div className="dialog-actions">
            <Button
              icon="animate"
              onClick={() => {
                actions.openDialog("animate", { knob: key });
              }}
            >
              Animate this knob
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}

registerDialog("learn-knob", LearnKnobDialog);
