import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { block, ensureBlocks, LEARN } from "../blocks";
import { Workspace } from "../blocks/engine/model";
import { setActiveWorkspace } from "../blocks/workspace";
import { setLoadedData } from "../data/store";
import { getState, setState } from "../state/store";
import { withoutBackticks } from "../ui/CodeText";
import { Coach } from "./Coach";
import { exitTutorial, readProgress, startTutorial } from "./runner";
import { TUTORIALS } from "./tutorials";

vi.mock("../lib/backend", () => ({
  inTauri: false,
  backend: {
    writeSketchFiles: vi.fn(async () => {}),
    createSketch: vi.fn(async () => "lesson-sketch"),
    listSketches: vi.fn(async () => []),
    readSketch: vi.fn(async (id: string) => ({ id, path: "", files: { "tendril.json": JSON.stringify({ title: "Lesson" }) } })),
  },
}));

ensureBlocks();

const first = TUTORIALS.find((t) => t.id === "first-piece")!;
const knobs = TUTORIALS.find((t) => t.id === "knobs-and-seeds")!;
const data = TUTORIALS.find((t) => t.id === "your-data")!;

async function begin(id: string) {
  render(<Coach />);
  await startTutorial(id, { fresh: true });
  return screen.findByRole("region", { name: /^Lesson:/ });
}

async function pressNext(times: number) {
  for (let i = 0; i < times; i++) await userEvent.click(screen.getByRole("button", { name: /^(Next|Skip)$/ }));
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, text: async () => (url.endsWith(".json") ? '[{"high":1}]' : "/* runtime */") })));
  setState({ current: null, library: [], view: "canvas", dialog: null, dialogProps: {} });
});

afterEach(() => {
  exitTutorial();
  act(() => setActiveWorkspace(null));
  vi.restoreAllMocks();
});

describe("Coach", () => {
  test("shows nothing when no lesson is running", () => {
    render(<Coach />);
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });

  test("starting a lesson opens its sketch in the block view and shows the first step", async () => {
    const card = await begin("first-piece");
    expect(card).toHaveAccessibleName(`Lesson: ${first.title}`);
    expect(getState()).toMatchObject({ view: "blocks", current: { id: "lesson-sketch" } });
    expect(screen.getByText(`1 / ${first.steps.length}`)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: first.steps[0].title })).toBeInTheDocument();
    expect(card).toHaveTextContent(first.steps[0].body.replace(/[“”`]/g, ""));
    expect(screen.getByRole("button", { name: "Back" })).toBeDisabled();
  });

  test("Next and Back walk through the steps", async () => {
    await begin("first-piece");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: first.steps[1].title })).toBeInTheDocument();
    expect(screen.getByText(`2 / ${first.steps.length}`)).toBeInTheDocument();
    expect(readProgress()["first-piece"]).toMatchObject({ step: 1, done: false, sketchId: "lesson-sketch" });

    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { name: first.steps[0].title })).toBeInTheDocument();
  });

  test("a step that waits for the learner offers Skip instead of Next", async () => {
    await begin("first-piece");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(first.steps[1].check).toBeDefined();
    expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip" })).toBeInTheDocument();
  });

  test("rolling a new seed completes the seed step", async () => {
    await begin("knobs-and-seeds");
    await pressNext(knobs.steps.findIndex((s) => s.title === "Try another seed"));
    expect(screen.getByRole("button", { name: "Skip" })).toBeInTheDocument();

    setState((s) => ({ current: { ...s.current!, meta: { ...s.current!.meta, seed: s.current!.meta.seed + 1 } } }));
    expect(await screen.findByLabelText("Done")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeInTheDocument();
  });

  test("moving a knob completes the knob step", async () => {
    await begin("knobs-and-seeds");
    await pressNext(knobs.steps.findIndex((s) => s.title === "Turn the knob"));
    setState((s) => ({ current: { ...s.current!, meta: { ...s.current!.meta, params: { size: 10 } } } }));
    await new Promise((resolve) => setTimeout(resolve, 100));
    setState((s) => ({ current: { ...s.current!, meta: { ...s.current!.meta, params: { size: 20 } } } }));
    expect(await screen.findByLabelText("Done")).toBeInTheDocument();
  });

  test("the last step finishes the lesson, saves it as done and closes the card", async () => {
    await begin("first-piece");
    await pressNext(first.steps.length - 1);
    expect(screen.getByText(`${first.steps.length} / ${first.steps.length}`)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^(Finish|Skip)$/ }));
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(readProgress()["first-piece"]).toMatchObject({ done: true, step: 0 });
  });

  test("Leave the lesson closes the card but keeps the progress", async () => {
    await begin("first-piece");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await userEvent.click(screen.getByRole("button", { name: "Leave the lesson" }));
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
    expect(readProgress()["first-piece"]).toMatchObject({ step: 1, done: false });
  });

  test("a step's learn link opens its reference", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    await begin("first-piece");
    const link = LEARN.shape_circle.links[0];
    await userEvent.click(screen.getByRole("button", { name: withoutBackticks(link.label) }));
    expect(open).toHaveBeenCalledWith(link.url, "_blank", "noopener");
  });

  test("switching to Play during a block step offers a way back to Edit", async () => {
    await begin("first-piece");
    setState({ view: "canvas" });
    expect(await screen.findByText("This step happens in Edit, with the blocks.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Back to Edit" }));
    expect(getState().view).toBe("blocks");
    expect(await screen.findByRole("heading", { name: first.steps[0].title })).toBeInTheDocument();
  });

  test("leaving the lesson's sketch offers a way back to it", async () => {
    await begin("first-piece");
    setState((s) => ({ current: s.current && { ...s.current, id: "another-sketch" } }));
    expect(await screen.findByText("This lesson happens in its own sketch.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to the lesson" })).toBeInTheDocument();
  });

  test("a knobs panel step carries on in Play and opens the panel in both views", async () => {
    await begin("knobs-and-seeds");
    setState({ panelOpen: { blocks: false, canvas: false } });
    const knobStep = knobs.steps.findIndex((s) => s.panel);
    await pressNext(knobStep);
    expect(getState().panelOpen).toEqual({ blocks: true, canvas: true });

    setState({ view: "canvas" });
    expect(await screen.findByRole("heading", { name: knobs.steps[knobStep].title })).toBeInTheDocument();
  });

  test("a data step has an Open data button that opens the data dialog on its picker", async () => {
    setLoadedData(null);
    await begin("your-data");
    await pressNext(data.steps.length - 1);
    await userEvent.click(screen.getByRole("button", { name: "Open data" }));
    expect(getState().dialog).toBe("data");
  });

  test("says what a step still needs, until it's done", async () => {
    await begin("your-data");
    await pressNext(1);
    const ws = new Workspace();
    ws.load(data.start() as never);
    act(() => setActiveWorkspace(ws));
    const loop = () => ws.getAllBlocks().find((b) => b.type === "data_each_row_numbered")!;
    const draw = ws.getAllBlocks().find((b) => b.type === "canvas_draw")!;

    act(() => ws.attachInput(draw, "DO", ws.append(block("data_each_row_numbered", { ROW: "row", I: "n" }))));
    const missing = await screen.findByText(/is in place\. Now drag a circle from Shapes into its gap\.$/);
    expect(missing).toHaveTextContent(/^for each is in place/);
    expect(within(missing).getByText("for each").tagName).toBe("STRONG");
    expect(screen.getByRole("button", { name: "Skip" })).toBeInTheDocument();

    act(() => ws.attachInput(loop(), "DO", ws.append(block("shape_circle"))));
    expect(await screen.findByLabelText("Done")).toBeInTheDocument();
    expect(screen.queryByText(/is in place/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeInTheDocument();
  });

  test("a finished step stays until Next is clicked", async () => {
    await begin("knobs-and-seeds");
    const step = knobs.steps.findIndex((s) => s.title === "Try another seed");
    await pressNext(step);
    setState((s) => ({ current: { ...s.current!, meta: { ...s.current!.meta, seed: s.current!.meta.seed + 1 } } }));
    await screen.findByLabelText("Done");
    vi.useFakeTimers();
    try {
      act(() => vi.advanceTimersByTime(5000));
      expect(screen.getByText(`${step + 1} / ${knobs.steps.length}`)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      expect(screen.getByRole("heading", { name: knobs.steps[step + 1].title })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
