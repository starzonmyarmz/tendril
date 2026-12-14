import { open } from "@tauri-apps/plugin-dialog";
import { createStore } from "../state/createStore";
import { actions, errorMessage, getState, toast, useStore } from "../state/store";
import { backend, inTauri } from "../lib/backend";
import { jsonFile } from "../lib/jsonFile";
import { indexHtml, newSketchFiles, p5Version, serializeMeta } from "../lib/sketchFormat";
import { describeRows, loadDataText, type LoadedData } from "./schema";
import type { Suggestion } from "./suggest";

export interface SampleDataset {
  file: string;
  title: string;
  description: string;
}

export const SAMPLES: SampleDataset[] = [
  { file: "weather-2025.json", title: "A year of weather", description: "365 days of highs, lows, rain and sky." },
  { file: "big-cities.csv", title: "Big cities", description: "Large cities with their continent, location and population." },
  { file: "plant-family.json", title: "A plant family tree", description: "A small nested tree of plant groups." },
];

const loaded = createStore<LoadedData | null>(null);

export function setLoadedData(data: LoadedData | null) {
  loaded.set(data);
}

export function useLoadedData() {
  return loaded.use();
}

let lastRead: { text: string; fileName: string; data: LoadedData | null } | null = null;

/** The data attached to the open sketch, read back from data.json. The same object until the data changes. */
export function sketchData(): LoadedData | null {
  const cur = getState().current;
  const text = cur?.files["data.json"];
  if (!cur || !text) return null;
  const fileName = cur.meta.dataFile || "data.json";
  if (lastRead?.text !== text || lastRead.fileName !== fileName) lastRead = { text, fileName, data: readBack(fileName, text) };
  return lastRead.data;
}

export function useSketchData() {
  return useStore(sketchData);
}

/** Opens the data dialog, starting from the open sketch's data when it has some. */
export function openDataDialog(step?: "suggest") {
  const fromSketch = sketchData();
  if (fromSketch) setLoadedData(fromSketch);
  actions.openDialog("data", step ? { step } : {});
}

/** Opens the data dialog where it asks for a file or a sample. */
export function openDataPicker() {
  setLoadedData(null);
  actions.openDialog("data");
}

function readBack(fileName: string, text: string): LoadedData | null {
  try {
    return describeRows(fileName, JSON.parse(text)) ?? { ...loadDataText("data.json", text), fileName };
  } catch {
    return null;
  }
}

function parse(fileName: string, text: string): LoadedData | null {
  try {
    const data = loadDataText(fileName, text);
    if (!data.records.length) {
      toast("That file has no rows Tendril can read. Try a JSON list or a CSV with a header row.", "error");
      return null;
    }
    return data;
  } catch (e) {
    toast(`Couldn’t read ${fileName}: ${errorMessage(e)}`, "error");
    return null;
  }
}

function pickInBrowser(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,.csv,.tsv,application/json,text/csv";
    input.addEventListener("change", () => resolve(input.files?.[0] ?? null));
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

/** Asks for a JSON, CSV or TSV file and parses it. */
export async function chooseDataFile(): Promise<LoadedData | null> {
  if (inTauri) {
    const path = await open({ multiple: false, directory: false, filters: [{ name: "Data", extensions: ["json", "csv", "tsv"] }] });
    if (typeof path !== "string") return null;
    try {
      const text = await backend.readTextFile(path);
      return parse(path.split(/[\\/]/).pop() || path, text);
    } catch (e) {
      toast(`Couldn’t open that file: ${errorMessage(e)}`, "error");
      return null;
    }
  }
  const file = await pickInBrowser();
  if (!file) return null;
  return parse(file.name, await file.text());
}

export async function loadSample(file: string): Promise<LoadedData | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}sample-data/${file}`);
    if (!res.ok) throw new Error(res.statusText);
    return parse(file, await res.text());
  } catch (e) {
    toast(`Couldn’t load the sample: ${errorMessage(e)}`, "error");
    return null;
  }
}

/** Gives every record every field (null where it was missing), so sketches can read any field from any row. */
export function tidyRecords(records: Record<string, unknown>[]) {
  const keys = [...new Set(records.flatMap((r) => Object.keys(r)))];
  return records.map((r) => Object.fromEntries(keys.map((k) => [k, r[k] ?? null])));
}

/** data.json contents. */
export function dataJson({ records }: LoadedData) {
  return JSON.stringify(tidyRecords(records));
}

/** Saves the records as the open sketch's data.json, which reloads the canvas. */
export async function attachData(data: LoadedData) {
  const cur = getState().current;
  if (!cur) return;
  const meta = { ...cur.meta, dataFile: data.fileName };
  await actions.updateFiles({
    "data.json": dataJson(data),
    "index.html": indexHtml(cur.meta.title, { data: true, p5: p5Version(cur.files["index.html"]) }),
    "tendril.json": serializeMeta(meta),
  });
  toast(`${data.fileName} is now part of “${cur.meta.title}”.`);
}

/** Creates a new sketch from a suggestion, with the data attached. */
export async function createFromSuggestion(s: Suggestion, data: LoadedData) {
  const files = {
    ...newSketchFiles(s.title, s.code, { dataFile: data.fileName }),
    "blocks.json": jsonFile(s.workspace),
    "data.json": dataJson(data),
  };
  await actions.createSketch(s.title, files);
  actions.setView("blocks");
}
