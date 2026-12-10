import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { actions, getState, setState } from "../state/store";
import { startTutorial } from "../tutorials/runner";
import { TUTORIALS } from "../tutorials/tutorials";
import { hasSeenWelcome, Welcome } from "./Welcome";

vi.mock("../tutorials/runner", () => ({ startTutorial: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
  vi.mocked(startTutorial).mockReset();
  setState({ welcomeOpen: true, browsing: false });
});

describe("Welcome", () => {
  test("offers the three ways in, with the first lesson focused", () => {
    render(<Welcome />);
    expect(screen.getByRole("dialog", { name: "Welcome to Tendril" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Take the first lesson/ })).toHaveFocus();
    expect(screen.getByRole("button", { name: /Open an example/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start from a blank canvas/ })).toBeInTheDocument();
  });

  test("the first lesson starts fresh and the screen is marked seen", async () => {
    render(<Welcome />);
    await userEvent.click(screen.getByRole("button", { name: /Take the first lesson/ }));
    expect(startTutorial).toHaveBeenCalledWith(TUTORIALS[0].id, { fresh: true });
    expect(getState().welcomeOpen).toBe(false);
    expect(hasSeenWelcome()).toBe(true);
  });

  test("a blank canvas makes a new sketch", async () => {
    const create = vi.spyOn(actions, "createBlankSketch").mockResolvedValue(undefined as never);
    render(<Welcome />);
    await userEvent.click(screen.getByRole("button", { name: /Start from a blank canvas/ }));
    expect(create).toHaveBeenCalled();
    expect(getState().welcomeOpen).toBe(false);
  });

  test("Escape closes it into the gallery", async () => {
    render(<Welcome />);
    await userEvent.keyboard("{Escape}");
    expect(getState()).toMatchObject({ welcomeOpen: false, browsing: true });
    expect(hasSeenWelcome()).toBe(true);
  });

  test("looking around first opens the gallery", async () => {
    render(<Welcome />);
    await userEvent.click(screen.getByRole("button", { name: "Look around first" }));
    expect(getState()).toMatchObject({ welcomeOpen: false, browsing: true });
    expect(hasSeenWelcome()).toBe(true);
  });
});
