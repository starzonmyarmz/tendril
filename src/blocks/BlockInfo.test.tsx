import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { BlockInfo, openLink } from "./BlockInfo";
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
    render(<BlockInfo type="shape_circle" onClose={() => {}} />);
    const card = within(screen.getByRole("complementary", { name: "Block info" }));
    expect(card.getByText(LEARN.shape_circle.label)).toBeInTheDocument();
    expect(card.getByText(LEARN.shape_circle.hint)).toBeInTheDocument();
    const links = within(card.getByRole("list", { name: "Learn more" }));
    for (const l of LEARN.shape_circle.links) {
      expect(links.getByRole("button", { name: l.label })).toHaveAttribute("title", l.url);
    }
  });

  test("shows nothing for a block without a learn entry", () => {
    render(<BlockInfo type="not_a_block" onClose={() => {}} />);
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  test("the close button calls onClose", async () => {
    const onClose = vi.fn();
    render(<BlockInfo type="shape_circle" onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "Close block info" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  test("a link opens in a new tab in the browser", async () => {
    render(<BlockInfo type="shape_circle" onClose={() => {}} />);
    const link = LEARN.shape_circle.links[0];
    await userEvent.click(screen.getByRole("button", { name: link.label }));
    expect(open).toHaveBeenCalledWith(link.url, "_blank", "noopener");
  });

  test("a link opens in the system browser in the desktop app", async () => {
    env.tauri = true;
    render(<BlockInfo type="shape_circle" onClose={() => {}} />);
    const link = LEARN.shape_circle.links[0];
    await userEvent.click(screen.getByRole("button", { name: link.label }));
    expect(openUrl).toHaveBeenCalledWith(link.url);
    expect(open).not.toHaveBeenCalled();
  });
});

describe("openLink", () => {
  test("opens the url the way the platform does", () => {
    openLink("https://example.com/");
    expect(open).toHaveBeenCalledWith("https://example.com/", "_blank", "noopener");
  });
});
