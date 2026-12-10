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

  test("credits the sources lessons and blocks draw on, with links", () => {
    render(<About />);
    const sources = screen.getByRole("region", { name: "Built on and learning from" });
    for (const [name, url] of [
      ["p5.js", "https://p5js.org"],
      ["The Coding Train", "https://thecodingtrain.com"],
      ["The Nature of Code", "https://natureofcode.com"],
      ["p5.js reference", "https://p5js.org/reference/"],
    ]) {
      expect(within(sources).getByRole("link", { name })).toHaveAttribute("href", url);
    }
  });

  test("credits the libraries and fonts", () => {
    render(<About />);
    const tools = screen.getByRole("region", { name: "Made with" });
    for (const name of ["Tauri", "React", "CodeMirror", "Acorn", "lil-gui", "p5.js-svg", "FFmpeg"]) {
      expect(within(tools).getByRole("link", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("region", { name: "Fonts" })).toHaveTextContent("SIL Open Font License");
  });
});
