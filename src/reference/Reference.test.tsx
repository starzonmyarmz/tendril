import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Reference } from "./Reference";
import { RUNTIME } from "./runtime";

const scrolled = vi.fn();
const env = vi.hoisted(() => ({ tauri: false, send: (_name: string) => {} }));

vi.mock("../lib/backend", () => ({
  get inTauri() {
    return env.tauri;
  },
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (_event: string, heard: (e: { payload: string }) => void) => {
    env.send = (payload) => heard({ payload });
    return () => {};
  },
}));

beforeEach(() => {
  scrolled.mockClear();
  Element.prototype.scrollIntoView = function () {
    scrolled(this.id);
  };
});

afterEach(() => {
  env.tauri = false;
  window.location.hash = "";
});

test("explains every function, with an index that links to each", () => {
  render(<Reference />);
  const index = within(screen.getByRole("navigation", { name: "Functions" }));
  for (const { name, signature } of RUNTIME.flatMap((g) => g.entries)) {
    expect(index.getByRole("link", { name: `${name}()` })).toHaveAttribute("href", `#${name}`);
    expect(within(screen.getByRole("article", { name })).getByRole("heading", { name: signature })).toBeInTheDocument();
  }
});

test("says which functions are deprecated, and what to use instead", () => {
  render(<Reference />);
  expect(screen.getByRole("article", { name: "pick" })).toHaveTextContent("pick() is deprecated, and a future version of Tendril will remove it. Use p5.js’s random(list) instead.");
  expect(screen.getByRole("article", { name: "chance" })).not.toHaveTextContent("deprecated");
});

test("opens at the function in the address, and follows it when it changes", () => {
  window.location.hash = "osc";
  render(<Reference />);
  expect(scrolled).toHaveBeenLastCalledWith("osc");
  act(() => {
    window.location.hash = "phase";
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  expect(scrolled).toHaveBeenLastCalledWith("phase");
});

test("keeps its address at the function the app asks for, and shows it again when asked twice", async () => {
  env.tauri = true;
  window.location.hash = "osc";
  render(<Reference />);
  act(() => env.send("phase"));
  expect(window.location.hash).toBe("#phase");
  await vi.waitFor(() => expect(scrolled).toHaveBeenLastCalledWith("phase"));
  scrolled.mockClear();
  act(() => env.send("phase"));
  expect(scrolled).toHaveBeenLastCalledWith("phase");
});
