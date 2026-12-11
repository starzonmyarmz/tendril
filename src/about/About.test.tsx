import { render, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { version } from "../../package.json";
import { About } from "./About";

describe("About", () => {
  test("names the app and its version", () => {
    render(<About />);
    expect(screen.getByRole("heading", { level: 1, name: "Tendril" })).toBeInTheDocument();
    expect(screen.getByText(`Version ${version}`)).toBeInTheDocument();
  });

  test("credits the resources lessons and blocks draw on, with links", () => {
    render(<About />);
    const sources = screen.getByRole("region", { name: "Learning resources" });
    for (const [name, url] of [
      ["The Coding Train", "https://thecodingtrain.com"],
      ["The Nature of Code", "https://natureofcode.com"],
      ["p5.js reference", "https://p5js.org/reference/"],
    ]) {
      expect(within(sources).getByRole("link", { name })).toHaveAttribute("href", url);
    }
  });

  test("says how Tendril uses AI, and links to why", () => {
    render(<About />);
    const ai = screen.getByRole("region", { name: "Tendril and AI" });
    expect(ai).toHaveTextContent("Tendril is built with AI, including its examples and lessons. It has no AI features, so what you make is yours.");
    expect(within(ai).getByRole("link", { name: "Why Tendril has no AI features" })).toHaveAttribute(
      "href",
      "https://github.com/starzonmyarmz/tendril#tendril-and-ai",
    );
  });
});
