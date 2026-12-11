import { expect, test } from "vitest";
import { version } from "../../node_modules/p5/package.json";
import { indexHtml, P5_CDN, withCurrentP5 } from "./sketchFormat";

test("a sketch's index.html names the p5.js the app runs", () => {
  expect(P5_CDN).toBe(`https://cdn.jsdelivr.net/npm/p5@${version}/lib/p5.min.js`);
});

test("withCurrentP5 changes only the p5.js it loads", () => {
  expect(withCurrentP5(indexHtml("Rings").replace(/p5@[^/]+/, "p5@1.11.13"))).toBe(indexHtml("Rings"));
  expect(withCurrentP5('<script src="p5.js"></script>')).toBe('<script src="p5.js"></script>');
});
