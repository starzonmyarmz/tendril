import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import { CodeText, withoutBackticks } from "./CodeText";

const codeIn = (text: string) => {
  const { container } = render(<CodeText>{text}</CodeText>);
  return { text: container.textContent, code: [...container.querySelectorAll("code")].map((c) => c.textContent) };
};

test("sets the parts between backticks as code", () => {
  expect(codeIn("Pass it to `fill()` or `stroke()`.")).toEqual({ text: "Pass it to fill() or stroke().", code: ["fill()", "stroke()"] });
  expect(codeIn("`map()`")).toEqual({ text: "map()", code: ["map()"] });
});

test("leaves a lone backtick alone", () => {
  expect(codeIn("Unexpected ` here")).toEqual({ text: "Unexpected ` here", code: [] });
});

test("plain text drops the backticks", () => {
  expect(withoutBackticks("like a `for` loop")).toBe("like a for loop");
});
