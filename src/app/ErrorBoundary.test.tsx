import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { getState, setState, useStore } from "../state/store";
import { App } from "./App";

vi.mock("./Stage", () => ({
  Stage: function Stage() {
    const code = useStore((s) => s.current?.files["sketch.js"]);
    if (code === "broken") throw new Error("Too many re-renders.");
    return <p>The canvas</p>;
  },
}));
vi.mock("../ui/GrowingTendril", () => ({
  GrowingTendril: () => {
    throw new Error("No tendril.");
  },
}));
vi.mock("./BrowseView", () => ({ BrowseView: () => <p>The gallery</p> }));

const LIBRARY_KEY = "tendril.browserLibrary";

function saveSketch(code: string) {
  const files = { "sketch.js": code, "tendril.json": JSON.stringify({ title: "Rosette", seed: 1 }) };
  localStorage.setItem(LIBRARY_KEY, JSON.stringify({ rosette: { files, modified: 1, thumb: null } }));
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("tendril.welcomed", "1");
  localStorage.setItem("tendril.lastSketch", "rosette");
  setState({ current: null, browsing: false, view: "canvas", dialog: null, libraryLoaded: false, welcomeOpen: false });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

test("closing a sketch that breaks the app at launch gets back to the library", async () => {
  saveSketch("broken");
  render(<App />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Too many re-renders.");

  await userEvent.click(screen.getByRole("button", { name: "Close sketch" }));
  expect(await screen.findByText("The gallery")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Rosette" })).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(getState().current).toBeNull();
});

test("trying again reads the sketch from disk, so fixing its code brings it back", async () => {
  saveSketch("broken");
  render(<App />);
  await screen.findByRole("alert");

  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("alert")).toBeInTheDocument();

  saveSketch("fixed");
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("The canvas")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("a welcome screen that breaks can be skipped, and stays skipped", async () => {
  localStorage.removeItem("tendril.welcomed");
  saveSketch("fine");
  const { unmount } = render(<App />);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Tendril couldn’t show the welcome screen");
  expect(alert).toHaveTextContent("No tendril.");
  expect(screen.getByRole("button", { name: "Skip" })).toHaveFocus();

  await userEvent.click(screen.getByRole("button", { name: "Skip" }));
  expect(await screen.findByText("The gallery")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();

  unmount();
  render(<App />);
  expect(await screen.findByRole("button", { name: "Rosette" })).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("Escape skips a broken welcome screen, as it does a working one", async () => {
  localStorage.removeItem("tendril.welcomed");
  render(<App />);
  await screen.findByRole("alert");

  await userEvent.keyboard("{Escape}");
  expect(await screen.findByText("The gallery")).toBeInTheDocument();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});
