import { parse } from "acorn";
import { expect, test } from "vitest";
import { RUNTIME, runtimeEntry } from "./runtime";

const entries = RUNTIME.flatMap((g) => g.entries);

test.each(entries.map((e) => [e.name, e] as const))("%s has an example that uses it and parses", (name, entry) => {
  expect(entry.signature).toMatch(new RegExp(`^${name}\\(`));
  expect(entry.example).toContain(`${name}(`);
  expect(() => parse(entry.example, { ecmaVersion: "latest" })).not.toThrow();
});

test("the older name for knobs finds its entry", () => {
  expect(runtimeEntry("params")).toBe(runtimeEntry("knobs"));
  expect(runtimeEntry("circle")).toBeUndefined();
  expect(runtimeEntry("constructor")).toBeUndefined();
});
