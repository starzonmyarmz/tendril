import { parse } from "acorn";
import { describe, expect, test, vi } from "vitest";
import { compileWorkspaceJson } from "../blocks/registry";
import { loadDataText, type LoadedData } from "./schema";

vi.hoisted(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined });
});

const { suggestSketches } = await import("./suggest");

const samples = import.meta.glob<string>("../../public/sample-data/*", { query: "?raw", import: "default", eager: true });
const sample = (name: string) => loadDataText(name, samples[`../../public/sample-data/${name}`]);
const load = (rows: unknown[]) => loadDataText("rows.json", JSON.stringify(rows));
const ids = (data: LoadedData) => suggestSketches(data).map((s) => s.id);

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("sample data", () => {
  test("the sample files are found", () => {
    expect(Object.keys(samples).map((k) => k.split("/").pop()).sort()).toEqual(["big-cities.csv", "plant-family.json", "weather-2025.json"]);
  });

  test("cities get a map, a spiral, bubbles and stripes", () => {
    expect(ids(sample("big-cities.csv"))).toEqual(["map", "spiral", "bubbles", "stripes"]);
  });

  test("the plant family tree gets rings and a branching tree", () => {
    const found = ids(sample("plant-family.json"));
    expect(found).toContain("rings");
    expect(found).toContain("branches");
    expect(found).toContain("spiral");
    expect(found).not.toContain("map");
  });

  test("a year of weather gets a timeline and stripes", () => {
    const found = ids(sample("weather-2025.json"));
    expect(found).toContain("timeline");
    expect(found).toContain("stripes");
    expect(found).not.toContain("map");
    expect(found).not.toContain("rings");
  });

  test.each(["big-cities.csv", "plant-family.json", "weather-2025.json"])("every suggestion for %s is complete and compiles", (name) => {
    const found = suggestSketches(sample(name));
    expect(found.length).toBeGreaterThan(0);
    expect(new Set(found.map((s) => s.id)).size).toBe(found.length);
    for (const s of found) {
      expect(s.title).toBeTruthy();
      expect(s.description).toBeTruthy();
      expect(s.code).toContain("function draw");
      expect(() => parse(s.code, { ecmaVersion: "latest" }), s.id).not.toThrow();
    }
  });

  test("each suggestion's code is what its workspace compiles to", () => {
    for (const s of suggestSketches(sample("big-cities.csv"))) expect(s.code).toBe(compileWorkspaceJson(s.workspace));
  });

  test("descriptions name the fields they use", () => {
    const cities = suggestSketches(sample("big-cities.csv"));
    expect(cities.find((s) => s.id === "bubbles")!.description).toContain("population_millions");
    expect(cities.find((s) => s.id === "bubbles")!.description).toContain("continent");
    const weather = suggestSketches(sample("weather-2025.json"));
    expect(weather.find((s) => s.id === "timeline")!.description).toContain("date");
  });

  test("the sketch code refers to the data's own field names", () => {
    const cities = suggestSketches(sample("big-cities.csv"));
    const map = cities.find((s) => s.id === "map")!;
    expect(map.code).toContain("row.lat");
    expect(map.code).toContain("row.lon");
  });
});

describe("edge cases", () => {
  const compiles = (rows: unknown[]) => {
    const found = suggestSketches(load(rows));
    for (const s of found) expect(() => parse(s.code, { ecmaVersion: "latest" }), s.id).not.toThrow();
    return found;
  };

  test("no records means no suggestions", () => {
    expect(suggestSketches(load([]))).toEqual([]);
    expect(suggestSketches(loadDataText("empty.csv", ""))).toEqual([]);
  });

  test("a single record still gets a spiral that compiles", () => {
    const found = compiles([{ name: "only", n: 5 }]);
    expect(found.map((s) => s.id)).toEqual(["spiral", "mosaic"]);
  });

  test("data with no numeric fields gets a spiral and a mosaic", () => {
    const rows = range(20).map((i) => ({ name: `item ${i}`, group: ["a", "b", "c"][i % 3] }));
    const found = compiles(rows);
    expect(found.map((s) => s.id)).toEqual(["spiral", "mosaic"]);
    expect(found[0].description).toBe("Every row is a dot, winding outward from the center in order.");
    expect(found[1].title).toBe("A mosaic of group");
  });

  test("a mosaic without a usable category is titled generically", () => {
    const rows = range(20).map((i) => ({ label: `A long and unique description number ${i}` }));
    const found = compiles(rows);
    expect(found.find((s) => s.id === "mosaic")!.title).toBe("A mosaic of your rows");
  });

  test("a numeric field where every value is equal is not used as a measure", () => {
    const rows = range(20).map((i) => ({ name: `n${i}`, flat: 7 }));
    expect(compiles(rows).map((s) => s.id)).toEqual(["spiral", "mosaic"]);
  });

  test("a numeric field gives bubbles and, from 12 rows, stripes", () => {
    const small = compiles(range(11).map((i) => ({ v: i * 3 + (i % 2) })));
    expect(small.map((s) => s.id)).toEqual(["spiral", "bubbles"]);
    const big = compiles(range(12).map((i) => ({ v: i * 3 + (i % 2) })));
    expect(big.map((s) => s.id)).toEqual(["spiral", "bubbles", "stripes"]);
  });

  test("bubbles are skipped for more than 600 rows", () => {
    const found = compiles(range(601).map((i) => ({ v: i })));
    expect(found.map((s) => s.id)).toEqual(["spiral", "stripes"]);
  });

  test("stripes are skipped when the measure has missing values", () => {
    const rows = range(30).map((i) => ({ v: i % 5 === 0 ? null : i }));
    expect(compiles(rows).map((s) => s.id)).toEqual(["spiral", "bubbles"]);
  });

  test("never returns more than six suggestions", () => {
    const rows = range(40).map((i) => ({ lat: 40 + i / 10, lon: -70 - i / 10, v: i * 2 + (i % 3), when: `2025-01-${String((i % 28) + 1).padStart(2, "0")}`, g: ["a", "b"][i % 2] }));
    expect(suggestSketches(load(rows)).length).toBeLessThanOrEqual(6);
  });

  test("dates give a timeline, with a second measure drawn as a range", () => {
    const rows = range(30).map((i) => ({ day: `2025-02-${String((i % 28) + 1).padStart(2, "0")}`, high: 10 + (i % 17), low: 6 + ((i * 7) % 15) }));
    const found = compiles(rows);
    const timeline = found.find((s) => s.id === "timeline")!;
    expect(timeline).toBeDefined();
    expect(timeline.description).toContain("from low up to high");
  });

  test("dates with no measure give no timeline", () => {
    const rows = range(30).map((i) => ({ day: `2025-02-${String((i % 28) + 1).padStart(2, "0")}`, name: `n${i}` }));
    expect(compiles(rows).map((s) => s.id)).not.toContain("timeline");
  });

  test("numeric years are used as a timeline axis", () => {
    const rows = range(20).map((i) => ({ year: 2000 + i, v: i * i }));
    expect(compiles(rows).map((s) => s.id)).toContain("timeline");
  });

  test("latitude and longitude give a map that compiles, even when all points are close together", () => {
    const rows = range(10).map((i) => ({ lat: 40 + i / 1000, lon: -70 - i / 1000 }));
    const found = compiles(rows);
    expect(found[0].id).toBe("map");
    expect(found[0].description).toBe("Each row sits at its latitude and longitude on a simple flat map.");
  });

  test("a map of points across the whole world compiles", () => {
    const rows = [
      { lat: -90, lon: -180 },
      { lat: 90, lon: 180 },
      { lat: 0, lon: 0 },
    ];
    expect(compiles(rows)[0].id).toBe("map");
  });

  test("list fields of different lengths act as a measure", () => {
    const rows = range(15).map((i) => ({ name: `n${i}`, tags: range(i % 4) }));
    const found = compiles(rows);
    expect(found.map((s) => s.id)).toContain("bubbles");
    expect(found.find((s) => s.id === "bubbles")!.description).toContain("tags");
  });

  test("a tree gets rings and a branching tree, and its bookkeeping fields are not measures", () => {
    const tree = { name: "root", children: [{ name: "a", children: [{ name: "c" }, { name: "d" }] }, { name: "b" }] };
    const found = suggestSketches(loadDataText("tree.json", JSON.stringify(tree)));
    expect(found.map((s) => s.id)).toEqual(["rings", "spiral", "mosaic", "branches"]);
    for (const s of found) expect(() => parse(s.code, { ecmaVersion: "latest" })).not.toThrow();
    expect(found.find((s) => s.id === "branches")!.description).toContain("3 levels deep");
  });

  test("a tree with a numeric size field sizes its nodes by it", () => {
    const tree = { name: "root", children: [{ name: "a", size: 4 }, { name: "b", size: 9 }, { name: "c", size: 1 }] };
    const found = suggestSketches(loadDataText("tree.json", JSON.stringify(tree)));
    expect(found.map((s) => s.id)).toContain("rings");
    for (const s of found) expect(() => parse(s.code, { ecmaVersion: "latest" })).not.toThrow();
  });

  test("a plain list of numbers gets a spiral and bubbles", () => {
    const found = suggestSketches(loadDataText("values.json", JSON.stringify(range(20).map((i) => i * 2 + (i % 3)))));
    expect(found.map((s) => s.id)).toEqual(["spiral", "bubbles", "stripes"]);
    for (const s of found) expect(() => parse(s.code, { ecmaVersion: "latest" })).not.toThrow();
  });

  test("negative numbers still compile", () => {
    const rows = range(20).map((i) => ({ v: i - 10, w: -i * 3 - 1 }));
    compiles(rows);
  });

  test("the same data gives the same suggestions every time", () => {
    const data = sample("big-cities.csv");
    expect(suggestSketches(data)).toEqual(suggestSketches(data));
  });
});
