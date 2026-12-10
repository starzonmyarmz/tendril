import { useSyncExternalStore } from "react";
import type { Workspace, WorkspaceEvent } from "../blocks/engine/model";
import { categoryOf, compileWorkspaceJson, highlightBlocks, highlightToolboxCategory, onActiveWorkspace, getActiveWorkspace } from "../blocks";
import { actions, getState, setState, subscribe } from "../state/store";
import { newSketchFiles, type SketchMeta } from "../lib/sketchFormat";
import type { KnobValue } from "../../runtime/tendril.d.ts";
import { TUTORIALS, type Tutorial } from "./tutorials";

export interface TutorialProgress {
  step: number;
  done: boolean;
  sketchId?: string;
}

export interface RunnerState {
  tutorial: Tutorial | null;
  step: number;
  sketchId: string | null;
  satisfied: boolean;
}

const PROGRESS_KEY = "tendril.tutorials";
const ADVANCE_DELAY = 1100;

let runner: RunnerState = { tutorial: null, step: 0, sketchId: null, satisfied: false };
const listeners = new Set<() => void>();

function set(patch: Partial<RunnerState>) {
  runner = { ...runner, ...patch };
  listeners.forEach((l) => l());
}

export function useRunner() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => runner,
  );
}

// ---------- progress ----------

export function readProgress(): Record<string, TutorialProgress> {
  try {
    return JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}");
  } catch {
    return {};
  }
}

function saveProgress(id: string, p: Partial<TutorialProgress>) {
  const all = readProgress();
  all[id] = { ...(all[id] ?? { step: 0, done: false }), ...p };
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(all));
  progressVersion++;
  listeners.forEach((l) => l());
}

let progressVersion = 0;
export function useProgress() {
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => progressVersion,
  );
  return readProgress();
}

// ---------- step state ----------

let startSeed = 0;
let baseline = new Map<string, KnobValue>();
let advanceTimer: ReturnType<typeof setTimeout> | null = null;

function knobChanged() {
  const params: SketchMeta["params"] = getState().current?.meta.params || {};
  let changed = false;
  for (const [k, v] of Object.entries(params)) {
    if (!baseline.has(k)) baseline.set(k, v);
    else if (JSON.stringify(baseline.get(k)) !== JSON.stringify(v)) changed = true;
  }
  return changed;
}

function enterStep(step: number) {
  if (advanceTimer) clearTimeout(advanceTimer);
  advanceTimer = null;
  const cur = getState().current;
  startSeed = cur?.meta.seed ?? 0;
  baseline = new Map(Object.entries(cur?.meta.params || {}));
  set({ step, satisfied: false });
  if (runner.tutorial?.steps[step]?.panel) setState({ panelOpen: { blocks: true, canvas: true } });
  if (runner.tutorial) saveProgress(runner.tutorial.id, { step, sketchId: runner.sketchId ?? undefined });
  applyHighlight();
  evaluate();
}

function onLessonSketch() {
  return !!runner.sketchId && getState().current?.id === runner.sketchId;
}

function applyHighlight() {
  const step = runner.tutorial?.steps[runner.step];
  const ws = getActiveWorkspace();
  if (!step || !ws || !onLessonSketch()) {
    highlightToolboxCategory(null);
    highlightBlocks([]);
    return;
  }
  const type = step.highlight?.block;
  const category = step.highlight?.category ?? (type && !hasType(ws, type) ? categoryOf(type) : null);
  highlightToolboxCategory(runner.satisfied ? null : category);
  highlightBlocks(type && !runner.satisfied ? ws.getAllBlocks(false).filter((b) => b.type === type).map((b) => b.id) : []);
}

function hasType(ws: Workspace, type: string) {
  return ws.getAllBlocks(false).some((b) => b.type === type);
}

function evaluate() {
  const t = runner.tutorial;
  const step = t?.steps[runner.step];
  if (!t || !step?.check || runner.satisfied || !onLessonSketch()) return;
  const ws = getState().view === "blocks" ? getActiveWorkspace() : null;
  let ok = false;
  try {
    ok = step.check({ ws, state: getState(), startSeed, knobChanged });
  } catch {
    ok = false;
  }
  if (!ok) return;
  set({ satisfied: true });
  applyHighlight();
  const at = runner.step;
  advanceTimer = setTimeout(() => {
    if (runner.tutorial === t && runner.step === at) next();
  }, ADVANCE_DELAY);
}

let pending: ReturnType<typeof setTimeout> | null = null;
function evaluateSoon() {
  if (pending) return;
  pending = setTimeout(() => {
    pending = null;
    evaluate();
  }, 60);
}

let detachWs: (() => void) | null = null;
onActiveWorkspace((ws) => {
  detachWs?.();
  detachWs = null;
  if (!ws) return;
  const listener = (e: WorkspaceEvent) => {
    if (e.isUiEvent) return;
    evaluateSoon();
    if (runner.tutorial) applyHighlight();
  };
  ws.addChangeListener(listener);
  detachWs = () => ws.removeChangeListener(listener);
  if (runner.tutorial) {
    applyHighlight();
    evaluateSoon();
  }
});

subscribe(() => {
  if (runner.tutorial) evaluateSoon();
});

// ---------- navigation ----------

export function next() {
  const t = runner.tutorial;
  if (!t) return;
  if (runner.step >= t.steps.length - 1) {
    finish();
    return;
  }
  enterStep(runner.step + 1);
}

export function back() {
  if (runner.tutorial && runner.step > 0) enterStep(runner.step - 1);
}

export function exitTutorial() {
  if (advanceTimer) clearTimeout(advanceTimer);
  set({ tutorial: null, step: 0, sketchId: null, satisfied: false });
  highlightToolboxCategory(null);
  highlightBlocks([]);
}

function finish() {
  const t = runner.tutorial;
  if (t) saveProgress(t.id, { done: true, step: 0 });
  exitTutorial();
}

/** Opens the lesson's sketch in the block view, if it's somewhere else. */
export async function returnToLesson() {
  if (!runner.sketchId) return;
  if (getState().current?.id !== runner.sketchId) await actions.openSketch(runner.sketchId);
  actions.setView("blocks");
}

/** Starts a tutorial on a fresh sketch, or resumes it on its sketch if it was left halfway. */
export async function startTutorial(id: string, opts: { fresh?: boolean } = {}) {
  const t = TUTORIALS.find((x) => x.id === id);
  if (!t) return;
  const saved = readProgress()[id];
  if (!opts.fresh && saved && !saved.done && saved.sketchId && getState().library.some((s) => s.id === saved.sketchId)) {
    set({ tutorial: t, sketchId: saved.sketchId, satisfied: false });
    await returnToLesson();
    enterStep(Math.min(saved.step, t.steps.length - 1));
    return;
  }
  const json = t.start();
  const files = {
    ...newSketchFiles(t.sketchTitle, compileWorkspaceJson(json)),
    "blocks.json": JSON.stringify(json, null, 2) + "\n",
  };
  const sketchId = await actions.createSketch(t.sketchTitle, files);
  actions.setView("blocks");
  set({ tutorial: t, sketchId, satisfied: false });
  saveProgress(id, { step: 0, done: false, sketchId });
  enterStep(0);
}
