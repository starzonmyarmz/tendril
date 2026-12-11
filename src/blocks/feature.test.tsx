import { beforeEach, expect, test, vi } from "vitest";
import { allCommands } from "../app/commands";
import { getState, setState } from "../state/store";
import { getBlocksUi, setBlocksUi } from "./workspace";
import "./feature";

vi.mock("../lib/backend", () => ({ inTauri: false, invoke: vi.fn(), backend: {} }));

const toggleInfo = () => allCommands().find((c) => c.id === "blocks-toggle-info")!;

beforeEach(() => {
  setBlocksUi({ showInfo: true });
  setState({ current: { id: "sketch", path: "", files: {}, meta: { title: "Sketch", seed: 1 } }, view: "canvas" });
});

test("hiding block info stays in the current view, and showing it opens the blocks", () => {
  expect(toggleInfo().title).toBe("Hide block info");
  void toggleInfo().run();
  expect(getBlocksUi().showInfo).toBe(false);
  expect(getState().view).toBe("canvas");

  expect(toggleInfo().title).toBe("Show block info");
  void toggleInfo().run();
  expect(getBlocksUi().showInfo).toBe(true);
  expect(getState().view).toBe("blocks");
});
