import type { Workspace, WorkspaceEvent } from "../blocks/engine/model";
import { categoryOf, compileWorkspaceJson, highlightBlocks, highlightToolboxBlock, highlightToolboxCategory, matchesPick, onActiveWorkspace, getActiveWorkspace } from "../blocks";
import { getBlocksUi, setBlocksUi } from "../blocks/workspace";
import { loadSample, tidyRecords } from "../data/store";
import { createStore } from "../state/createStore";
import { actions, getState, setState, subscribe } from "../state/store";
import { jsonFile } from "../lib/jsonFile";
import { sameValue } from "../lib/sameValue";
import { newSketchFiles, type SketchMeta } from "../lib/sketchFormat";
import type { KnobValue } from "../../runtime/tendril.d.ts";
import { TUTORIALS, type CheckResult, type StepPick, type Tutorial, type TutorialStep } from "./tutorials";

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
  /** What the step still needs, once the learner is partway there. */
  missing: string | null;
}

const PROGRESS_KEY = "tendril.tutorials";

const runner = createStore<RunnerState>({ tutorial: null, step: 0, sketchId: null, satisfied: false, missing: null });

function set(patch: Partial<RunnerState>) {
  runner.set({ ...runner.get(), ...patch });
}

export function useRunner() {
  return runner.use();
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
  progressVersion.set(progressVersion.get() + 1);
}

const progressVersion = createStore(0);
export function useProgress() {
  progressVersion.use();
  return readProgress();
}

// ---------- step state ----------

let startSeed = 0;
let baseline = new Map<string, KnobValue>();

function knobChanged() {
  const params: SketchMeta["params"] = getState().current?.meta.params || {};
  let changed = false;
  for (const [k, v] of Object.entries(params)) {
    if (!baseline.has(k)) baseline.set(k, v);
    else if (!sameValue(baseline.get(k), v)) changed = true;
  }
  return changed;
}

function enterStep(step: number) {
  const cur = getState().current;
  startSeed = cur?.meta.seed ?? 0;
  baseline = new Map(Object.entries(cur?.meta.params || {}));
  const { tutorial, sketchId, step: left } = runner.get();
  set({ step, satisfied: false, missing: null });
  if (tutorial?.steps[step]?.panel) setState({ panelOpen: { blocks: true, canvas: true } });
  if (tutorial?.steps[step]?.table) setBlocksUi({ openPanel: "data" });
  else if (tutorial?.steps[left]?.table && getBlocksUi().openPanel === "data") setBlocksUi({ openPanel: null });
  if (tutorial) saveProgress(tutorial.id, { step, sketchId: sketchId ?? undefined });
  applyHighlight();
  evaluate();
}

function onLessonSketch() {
  const { sketchId } = runner.get();
  return !!sketchId && getState().current?.id === sketchId;
}

function applyHighlight() {
  const { tutorial, step: index, satisfied } = runner.get();
  const step = tutorial?.steps[index];
  const ws = getActiveWorkspace();
  if (!step || !ws || !onLessonSketch()) {
    highlightToolboxCategory(null);
    highlightToolboxBlock(null);
    highlightBlocks([]);
    return;
  }
  const type = step.highlight?.block;
  const pick = satisfied ? null : nextPick(ws, step);
  const gone = !satisfied && !step.highlight?.pick && type && !hasType(ws, type) ? type : null;
  highlightToolboxCategory(toolboxCategoryOf(pick?.type ?? gone));
  highlightToolboxBlock(pick);
  highlightBlocks(type && !satisfied ? ws.getAllBlocks(false).filter((b) => b.type === type).map((b) => b.id) : []);
}

/** The first of the step's blocks that hasn't been dragged out of the toolbox yet. */
function nextPick(ws: Workspace, step: TutorialStep) {
  const blocks = ws.getAllBlocks(false);
  const isOut = (p: StepPick) => blocks.filter((b) => matchesPick(p, b.type, (name) => b.getFieldValue(name))).length > (p.already ?? 0);
  return step.highlight?.pick?.find((p) => !isOut(p)) ?? null;
}

function toolboxCategoryOf(type: string | null) {
  if (!type) return null;
  return type === "variables_get" ? "variables" : categoryOf(type);
}

function hasType(ws: Workspace, type: string) {
  return ws.getAllBlocks(false).some((b) => b.type === type);
}

function evaluate() {
  const { tutorial, step: index, satisfied, missing } = runner.get();
  const step = tutorial?.steps[index];
  if (!step?.check || satisfied || !onLessonSketch()) return;
  const ws = getState().view === "blocks" ? getActiveWorkspace() : null;
  let result: CheckResult = false;
  try {
    result = step.check({ ws, state: getState(), startSeed, knobChanged });
  } catch {
    result = false;
  }
  if (result !== true) {
    const stillMissing = result || null;
    if (stillMissing !== missing) set({ missing: stillMissing });
    return;
  }
  set({ satisfied: true, missing: null });
  applyHighlight();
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
    if (runner.get().tutorial) applyHighlight();
  };
  ws.addChangeListener(listener);
  detachWs = () => ws.removeChangeListener(listener);
  if (runner.get().tutorial) {
    applyHighlight();
    evaluateSoon();
  }
});

subscribe(() => {
  if (runner.get().tutorial) evaluateSoon();
});

// ---------- navigation ----------

export function next() {
  const { tutorial, step } = runner.get();
  if (!tutorial) return;
  if (step >= tutorial.steps.length - 1) {
    finish();
    return;
  }
  enterStep(step + 1);
}

export function back() {
  const { tutorial, step } = runner.get();
  if (tutorial && step > 0) enterStep(step - 1);
}

export function exitTutorial() {
  set({ tutorial: null, step: 0, sketchId: null, satisfied: false, missing: null });
  highlightToolboxCategory(null);
  highlightToolboxBlock(null);
  highlightBlocks([]);
}

function finish() {
  const t = runner.get().tutorial;
  if (t) saveProgress(t.id, { done: true, step: 0 });
  exitTutorial();
}

/** Opens the lesson's sketch in the block view, if it's somewhere else. */
export async function returnToLesson() {
  const { sketchId } = runner.get();
  if (!sketchId) return;
  if (getState().current?.id !== sketchId) await actions.openSketch(sketchId);
  actions.setView("blocks");
}

/** Starts a tutorial on a fresh sketch, or resumes it on its sketch if it was left halfway. */
export async function startTutorial(id: string, opts: { fresh?: boolean } = {}) {
  const t = TUTORIALS.find((x) => x.id === id);
  if (!t) return;
  const saved = readProgress()[id];
  if (!opts.fresh && saved && !saved.done && saved.sketchId && getState().library.some((s) => s.id === saved.sketchId)) {
    set({ tutorial: t, sketchId: saved.sketchId, satisfied: false, missing: null });
    await returnToLesson();
    // A sketch from when the data lesson began by loading the data can be without any.
    if (!t.sampleData || getState().current?.files["data.json"]) {
      enterStep(Math.min(saved.step, t.steps.length - 1));
      return;
    }
    exitTutorial();
  }
  const data = t.sampleData ? await loadSample(t.sampleData) : null;
  if (t.sampleData && !data) return;
  const json = t.start();
  const files: Record<string, string> = {
    ...newSketchFiles(t.sketchTitle, compileWorkspaceJson(json), data ? { dataFile: data.fileName } : {}),
    "blocks.json": jsonFile(json),
  };
  if (data) files["data.json"] = JSON.stringify(tidyRecords(data.records));
  const sketchId = await actions.createSketch(t.sketchTitle, files);
  actions.setView("blocks");
  set({ tutorial: t, sketchId, satisfied: false, missing: null });
  saveProgress(id, { step: 0, done: false, sketchId });
  enterStep(0);
}
