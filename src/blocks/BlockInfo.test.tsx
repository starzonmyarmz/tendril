import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { withoutBackticks } from "../ui/CodeText";
import { invoke } from "../lib/backend";
import { openLink } from "../lib/openLink";
import { BlockInfo } from "./BlockInfo";
import { LEARN } from "./learn";
import { ensureBlocks } from "./registry";

const env = vi.hoisted(() => ({ tauri: false }));

vi.mock("../lib/backend", () => ({
  get inTauri() {
    return env.tauri;
  },
  invoke: vi.fn(),
  backend: {},
}));
vi.mock("@tauri-apps/plugin-opener", () => ({ openUrl: vi.fn() }));

const open = vi.spyOn(window, "open").mockImplementation(() => null);

beforeEach(() => {
  ensureBlocks();
  env.tauri = false;
  open.mockClear();
  vi.mocked(openUrl).mockClear();
});

afterEach(() => {
  env.tauri = false;
});

describe("BlockInfo", () => {
  test("describes the block and lists where to learn more", () => {
    render(<BlockInfo type="shape_circle" onHide={() => {}} />);
    const card = within(screen.getByRole("complementary", { name: "Block info" }));
    expect(card.getByText(LEARN.shape_circle.label)).toBeInTheDocument();
    expect(card.getByText(LEARN.shape_circle.hint)).toBeInTheDocument();
    const links = within(card.getByRole("list", { name: "Learn more" }));
    for (const l of LEARN.shape_circle.links) {
      expect(links.getByRole("button", { name: withoutBackticks(l.label) })).toHaveAttribute("title", l.url);
    }
  });

  test("sets function names in the code font", () => {
    render(<BlockInfo type="shape_circle" onHide={() => {}} />);
    expect(screen.getByText("circle()").tagName).toBe("CODE");
  });

  test("only functions get parentheses", () => {
    render(<BlockInfo type="canvas_loop_length" onHide={() => {}} />);
    expect(screen.getByRole("button", { name: "frameCount" })).toBeInTheDocument();
  });

  test("shows nothing for a block without a learn entry", () => {
    render(<BlockInfo type="not_a_block" onHide={() => {}} />);
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  test("Hide these calls onHide", async () => {
    const onHide = vi.fn();
    render(<BlockInfo type="shape_circle" onHide={onHide} />);
    await userEvent.click(screen.getByRole("button", { name: "Hide these" }));
    expect(onHide).toHaveBeenCalledOnce();
  });

  test("a link opens in a new tab in the browser", async () => {
    render(<BlockInfo type="shape_circle" onHide={() => {}} />);
    const link = LEARN.shape_circle.links[0];
    await userEvent.click(screen.getByRole("button", { name: withoutBackticks(link.label) }));
    expect(open).toHaveBeenCalledWith(link.url, "_blank", "noopener");
  });

  test("a link opens in the system browser in the desktop app", async () => {
    env.tauri = true;
    render(<BlockInfo type="shape_circle" onHide={() => {}} />);
    const link = LEARN.shape_circle.links[0];
    await userEvent.click(screen.getByRole("button", { name: withoutBackticks(link.label) }));
    expect(openUrl).toHaveBeenCalledWith(link.url);
    expect(open).not.toHaveBeenCalled();
  });
});

describe("openLink", () => {
  test("opens the tendril.js reference in its own window", () => {
    openLink(LEARN.time_osc.links.at(-1)!.url);
    expect(open).toHaveBeenCalledWith("reference.html#osc", "tendril-reference");
  });

  test("asks the desktop app for the reference window", () => {
    env.tauri = true;
    openLink(LEARN.time_osc.links.at(-1)!.url);
    expect(invoke).toHaveBeenCalledWith("open_reference", { name: "osc" });
    expect(openUrl).not.toHaveBeenCalled();
  });

  test("opens the url the way the platform does", () => {
    openLink("https://example.com/");
    expect(open).toHaveBeenCalledWith("https://example.com/", "_blank", "noopener");
  });
});
