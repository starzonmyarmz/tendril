import { describe, expect, test } from "vitest";
import { dependencies } from "../../package.json";
import { frameSource, indexHtml, newSketchFiles, P5_VERSIONS, p5Version, SCRIPT_NOTES, withDataScript, withKnownP5 } from "./sketchFormat";

test("P5_VERSIONS are the ones package.json installs, the newest as p5 and the rest under names like p5-2.4.0", () => {
  const installed = Object.entries(dependencies).filter(([name]) => /^p5(-\d|$)/.test(name));
  const [newest, ...older] = P5_VERSIONS;
  expect(Object.fromEntries(installed)).toEqual({ p5: newest, ...Object.fromEntries(older.map((v) => [`p5-${v}`, `npm:p5@${v}`])) });
});

describe("a sketch's p5.js", () => {
  const versions = ["2.9.0", "2.4.0"];
  const on = (p5: string) => indexHtml("Rings", { p5 });

  test("is the newest for a new sketch", () => {
    expect(newSketchFiles("Rings", "")["index.html"]).toContain(`/p5@${P5_VERSIONS[0]}/`);
    expect(frameSource({ files: {} }).p5).toBe(P5_VERSIONS[0]);
  });

  test("stays what it was after Tendril gets a newer one", () => {
    expect(p5Version(on("2.4.0"), versions)).toBe("2.4.0");
    expect(withKnownP5(on("2.4.0"), versions)).toBe(on("2.4.0"));
  });

  test("becomes the newest when Tendril doesn't have it", () => {
    expect(p5Version(on("1.11.13"), versions)).toBe("2.9.0");
    expect(withKnownP5(on("1.11.13"), versions)).toBe(on("2.9.0"));
  });

  test("is left alone in a page that loads its own copy", () => {
    const page = '<script src="p5.js"></script>';
    expect(p5Version(page, versions)).toBe("2.9.0");
    expect(withKnownP5(page, versions)).toBe(page);
  });
});

test("a sketch's page says what each script is for, and loads them in the order they need", () => {
  const page = indexHtml("Rings", { data: true, init: "start()" });
  const order = [SCRIPT_NOTES.p5, "/lib/p5.min.js", SCRIPT_NOTES.init, "start()", SCRIPT_NOTES.runtime, '"tendril.js"', SCRIPT_NOTES.data, '"data.js"', SCRIPT_NOTES.sketch, '"sketch.js"'].map((s) => page.indexOf(s));
  expect(order).not.toContain(-1);
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(indexHtml("Rings")).not.toContain(SCRIPT_NOTES.init);
  expect(indexHtml("Rings")).not.toContain(SCRIPT_NOTES.data);
});

describe("loading data.js", () => {
  test("is added to a page that doesn't do it yet", () => {
    expect(withDataScript(indexHtml("Rings"))).toBe(indexHtml("Rings", { data: true }));
  });

  test("isn't added twice", () => {
    const page = indexHtml("Rings", { data: true });
    expect(withDataScript(page)).toBe(page);
  });

  test("is added to a page that loads a data.js from another folder", () => {
    const own = '<script src="lib/data.js"></script>\n';
    expect(withDataScript(own + indexHtml("Rings"))).toBe(own + indexHtml("Rings", { data: true }));
  });

  test("is left out of a page with its own setup", () => {
    const page = '<script src="bundle.js"></script>';
    expect(withDataScript(page)).toBe(page);
  });
});
