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
});
