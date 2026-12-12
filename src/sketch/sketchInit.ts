import type { Sketch } from "../lib/sketchFormat";
import type { FrameInit } from "./srcdoc";

export type SketchInit = Omit<FrameInit, "frameId" | "mode">;

/** The state a sketch starts from wherever it's drawn: the canvas, thumbnails and exports. */
export function sketchInit({ files, meta }: Pick<Sketch, "files" | "meta">, overrides: Partial<SketchInit> = {}): SketchInit {
  return {
    seed: meta.seed,
    params: meta.params || {},
    animations: meta.animations || {},
    size: meta.size || null,
    data: parseData(files["data.json"]),
    ...overrides,
  };
}

export function parseData(raw: string | undefined): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function jsonForScript(value: unknown) {
  return JSON.stringify(value ?? null).replace(/</g, "\\u003c");
}

/** The data.js a sketch's page loads, made from its data.json. Null without data that can be read. */
export function dataJs(dataJson: string | undefined) {
  const data = parseData(dataJson);
  return data === undefined ? null : `window.TENDRIL_DATA = ${jsonForScript(data)};\n`;
}

export function scriptText(code: string) {
  return code.replace(/<\/(script)/gi, "<\\/$1");
}
