import { render } from "@testing-library/react";
import { expect, test } from "vitest";
import { LessonText } from "./LessonText";

test("sets quoted names bold, without the quotes, and backticks as code", () => {
  const { container } = render(<LessonText>Drop “high of row” on the circle, then choose `rain`.</LessonText>);
  expect(container.innerHTML).toBe("Drop <strong>high of row</strong> on the circle, then choose <code>rain</code>.");
});
