import { useEffect, useState } from "react";
import type { KnobValues } from "../../runtime/tendril.d.ts";
import { renderThumbnail } from "./offscreen";
import { parseData } from "./LiveFrame";
import type { Sketch } from "../lib/sketchFormat";

const cache = new Map<string, string>();

const DRAWN_FILES = ["sketch.js", "style.css", "data.json"];
const fileHashes = new WeakMap<Sketch["files"], string>();

function hashFiles(files: Sketch["files"]) {
  let key = fileHashes.get(files);
  if (key == null) {
    key = DRAWN_FILES.map((name) => hash(files[name] ?? "")).join("-");
    fileHashes.set(files, key);
  }
  return key;
}

function cacheKey(sketch: Sketch, ...request: unknown[]) {
  const { animations = {}, size = null } = sketch.meta;
  return `${sketch.id}|${hashFiles(sketch.files)}|${JSON.stringify([animations, size, ...request])}`;
}

/** Render a small still of a sketch for a given seed and params, cached. */
export function useThumbnail(sketch: Sketch | null, seed: number, params: KnobValues | undefined, width = 200, time = 0) {
  const key = sketch ? cacheKey(sketch, seed, params ?? {}, width, time) : "";
  const [url, setUrl] = useState<string | null>(() => cache.get(key) || null);

  useEffect(() => {
    if (!sketch) return;
    const hit = cache.get(key);
    if (hit) {
      setUrl(hit);
      return;
    }
    setUrl(null);
    let alive = true;
    renderThumbnail(
      { sketchJs: sketch.files["sketch.js"] || "", styleCss: sketch.files["style.css"] },
      {
        seed,
        params: params || {},
        animations: sketch.meta.animations || {},
        size: sketch.meta.size || null,
        data: parseData(sketch.files["data.json"]),
        time,
      },
      width,
    )
      .then((d) => {
        cache.set(key, d);
        if (alive) setUrl(d);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [key]);

  return url;
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
