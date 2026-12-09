import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { allCommands } from "../app/commands";
import { getState, setState } from "../state/store";
import "./index";
import { exitTutorial } from "./runner";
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

const command = (id: string) => allCommands().find((c) => c.id === id)!;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, text: async () => "/* runtime */" })));
  setState({ current: null, library: [], view: "canvas" });
});

afterEach(() => {
  exitTutorial();
});

describe("tutorials", () => {
  test("every lesson can be started from the command palette", () => {
    for (const t of TUTORIALS) expect(command(`tutorial-${t.id}`)).toMatchObject({ title: `Start tutorial: ${t.title}`, group: "Learn" });
  });

  test("starting a lesson shows the coach card, and Leave the lesson command hides it", async () => {
    await command("tutorial-first-piece").run();
    expect(await screen.findByRole("region", { name: `Lesson: ${TUTORIALS[0].title}` })).toBeInTheDocument();
    expect(getState().view).toBe("blocks");

    command("tutorial-exit").run();
    await vi.waitFor(() => expect(screen.queryByRole("region")).not.toBeInTheDocument());
  });
});
