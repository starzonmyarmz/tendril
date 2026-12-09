import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ParamSchema } from "../../runtime/tendril.d.ts";
import { dialogs } from "../app/registry";
import { getState, setState } from "../state/store";
import "./learnParam";

vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

const onClose = vi.fn();

const schema: ParamSchema = {
  size: { type: "range", min: 0, max: 100, step: 1, value: 50, label: "Size" },
  wavy: { type: "bool", value: false, label: "Wavy" },
};

function show(param: string, type: string) {
  setState({ schema, dialog: null, dialogProps: {} });
  const Learn = dialogs["learn-param"];
  return render(<Learn onClose={onClose} props={{ param, type }} />);
}

const open = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(window, "open").mockImplementation(open);
});

afterEach(() => {
  Reflect.deleteProperty(window, "__TAURI_INTERNALS__");
  vi.restoreAllMocks();
});

describe("LearnParamDialog", () => {
  test("explains number knobs and names the parameter", () => {
    show("size", "range");
    expect(screen.getByRole("dialog", { name: "Number parameters" })).toBeInTheDocument();
    expect(screen.getByText("P.size").parentElement).toHaveTextContent("Parameter Size P.size");
    expect(screen.getByText(/A number knob holds one value/)).toBeInTheDocument();
    expect(screen.getByText(/Right-click a number knob and choose Animate/)).toBeInTheDocument();
  });

  test("whole-number knobs get the number lesson", () => {
    show("size", "int");
    expect(screen.getByRole("dialog", { name: "Number parameters" })).toBeInTheDocument();
  });

  test.each([
    ["bool", "On and off switches"],
    ["color", "Colour parameters"],
    ["palette", "Palettes"],
    ["choice", "Choices"],
  ])("a %s knob gets its own lesson", (type, heading) => {
    show("wavy", type);
    expect(screen.getByRole("dialog", { name: heading })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Animate this parameter" })).not.toBeInTheDocument();
  });

  test("an unknown knob type falls back to the number lesson", () => {
    show("size", "mystery");
    expect(screen.getByRole("dialog", { name: "Number parameters" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Animate this parameter" })).not.toBeInTheDocument();
  });

  test("leaves out the parameter name when the sketch no longer has it", () => {
    show("gone", "range");
    expect(screen.queryByText("P.gone")).not.toBeInTheDocument();
    expect(screen.queryByText("Parameter")).not.toBeInTheDocument();
  });

  test("learn links open in a new browser tab", async () => {
    show("size", "range");
    await userEvent.click(screen.getByRole("button", { name: /^map\(\) p5\.js reference/ }));
    expect(open).toHaveBeenCalledWith("https://p5js.org/reference/p5/map/", "_blank", "noopener");
  });

  test("learn links open in the system browser in the desktop app", async () => {
    Reflect.set(window, "__TAURI_INTERNALS__", {});
    show("size", "range");
    await userEvent.click(screen.getByRole("button", { name: /^lerp\(\) p5\.js reference/ }));
    expect(openUrl).toHaveBeenCalledWith("https://p5js.org/reference/p5/lerp/");
    expect(open).not.toHaveBeenCalled();
  });

  test("falls back to the browser when the system browser won't open", async () => {
    Reflect.set(window, "__TAURI_INTERNALS__", {});
    vi.mocked(openUrl).mockRejectedValue(new Error("no opener"));
    show("size", "range");
    await userEvent.click(screen.getByRole("button", { name: /^lerp\(\) p5\.js reference/ }));
    expect(open).toHaveBeenCalledWith("https://p5js.org/reference/p5/lerp/", "_blank", "noopener");
  });

  test("number lessons can jump to animating the parameter", async () => {
    show("size", "range");
    await userEvent.click(screen.getByRole("button", { name: "Animate this parameter" }));
    expect(getState()).toMatchObject({ dialog: "animate", dialogProps: { param: "size" } });
  });
});
