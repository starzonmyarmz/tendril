import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { LEARN } from "../blocks";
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

const first = TUTORIALS.find((t) => t.id === "first-piece")!;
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
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, text: async () => "/* runtime */" })));
  setState({ current: null, library: [], view: "canvas", dialog: null, dialogProps: {} });
});

afterEach(() => {
  exitTutorial();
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
    expect(screen.getByText(first.steps[0].body)).toBeInTheDocument();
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
    await begin("first-piece");
    await pressNext(first.steps.findIndex((s) => s.title === "Try another seed"));
    expect(screen.getByRole("button", { name: "Skip" })).toBeInTheDocument();

    setState((s) => ({ current: { ...s.current!, meta: { ...s.current!.meta, seed: s.current!.meta.seed + 1 } } }));
    expect(await screen.findByLabelText("Done")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeInTheDocument();
  });

  test("moving a knob completes the knob step", async () => {
    await begin("first-piece");
    await pressNext(first.steps.findIndex((s) => s.title === "Turn the knob"));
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
    await begin("first-piece");
    setState({ panelOpen: { blocks: false, canvas: false } });
    const knobStep = first.steps.findIndex((s) => s.panel);
    await pressNext(knobStep);
    expect(getState().panelOpen).toEqual({ blocks: true, canvas: true });

    setState({ view: "canvas" });
    expect(await screen.findByRole("heading", { name: first.steps[knobStep].title })).toBeInTheDocument();
  });

  test("a data step has an Open data button that opens the data dialog on its picker", async () => {
    setLoadedData(null);
    await begin("your-data");
    expect(screen.getByRole("heading", { name: data.steps[0].title })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Open data" }));
    expect(getState().dialog).toBe("data");
  });

  test("a step is done once the learner does what it asks", async () => {
    await begin("your-data");
    expect(screen.queryByRole("img", { name: "Done" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip" })).toBeInTheDocument();

    setState((s) => ({ current: { ...s.current!, files: { ...s.current!.files, "data.json": '[{"a":1}]' } } }));
    expect(await screen.findByLabelText("Done")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeInTheDocument();
  });

  test("a finished step stays until Next is clicked", async () => {
    await begin("your-data");
    vi.useFakeTimers();
    try {
      setState((s) => ({ current: { ...s.current!, files: { ...s.current!.files, "data.json": '[{"a":1}]' } } }));
      act(() => vi.advanceTimersByTime(5000));
      expect(screen.getByText(`1 / ${data.steps.length}`)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      expect(screen.getByRole("heading", { name: data.steps[1].title })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
