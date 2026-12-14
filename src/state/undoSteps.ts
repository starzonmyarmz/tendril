import type { KnobAnimation, KnobValues } from "../../runtime/tendril.d.ts";
import type { CanvasSize } from "../lib/canvasSize";
import type { HistoryEntry } from "../lib/sketchFormat";

/** Changes to the same thing closer together than this are one step. */
const QUICK_MS = 1000;
const MAX_STEPS = 200;

/** Values set in Play. Only the ones a step touched, so undoing it leaves what changed elsewhere since. */
export interface PlayValues {
  seed?: number;
  params?: KnobValues;
  /** Null for a knob that wasn't animated. */
  animations?: Record<string, KnobAnimation | null>;
  size?: CanvasSize | null;
}

export interface UndoStep {
  values: PlayValues;
  /** What was changed. Null never joins another step. */
  subject: string | null;
  /** Still being changed, in a drag or a dialog, so it takes more changes however long they take. */
  held: boolean;
  at: number;
  /** History as it was before this step added a version to it. */
  history?: HistoryEntry[];
}

/** Undo and redo for what's set in Play: knobs, seeds, animations and the canvas size. `apply` sets values and returns the ones they replaced, or null if nothing changed. */
export class UndoSteps {
  private undos: UndoStep[] = [];
  private redos: PlayValues[] = [];
  private open: UndoStep | null = null;

  constructor(private apply: (values: PlayValues) => PlayValues | null) {}

  /** Call before a change, with the values it's about to replace. */
  add(values: PlayValues, subject: string | null, held = false, now = Date.now()) {
    const last = this.open;
    this.redos = [];
    if (last && subject && last.subject === subject && (last.held || now - last.at < QUICK_MS)) {
      last.at = now;
      last.held = held;
      return;
    }
    this.open = { values, subject, held, at: now };
    this.undos.push(this.open);
    if (this.undos.length > MAX_STEPS) this.undos.shift();
  }

  /** The step that a change would join. */
  get current() {
    return this.open;
  }

  /** Ends the step, so the next change starts another. */
  seal() {
    this.open = null;
  }

  clear() {
    this.undos = [];
    this.redos = [];
    this.open = null;
  }

  get canUndo() {
    return this.undos.length > 0;
  }

  get canRedo() {
    return this.redos.length > 0;
  }

  undo() {
    this.seal();
    for (let step = this.undos.pop(); step; step = this.undos.pop()) {
      const replaced = this.apply(step.values);
      if (!replaced) continue;
      this.redos.push(replaced);
      return;
    }
  }

  redo() {
    this.seal();
    for (let values = this.redos.pop(); values; values = this.redos.pop()) {
      const replaced = this.apply(values);
      if (!replaced) continue;
      this.undos.push({ values: replaced, subject: null, held: false, at: 0 });
      return;
    }
  }
}
