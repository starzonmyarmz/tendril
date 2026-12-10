import { useEffect, useRef, useState } from "react";
import type { KnobValues } from "../../runtime/tendril.d.ts";
import { renderThumbnail } from "./offscreen";
import { parseData } from "./LiveFrame";
import type { Sketch } from "../lib/sketchFormat";

const SETTLE_MS = 200;

const cache = new Map<string, string>();

const CACHE_LIMIT = 200;

function remember(key: string, url: string) {
  cache.set(key, url);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
}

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

/**
 * Render a small still of a sketch for a given seed and params, cached. While the sketch changes, its last
 * picture stays up until the new one is drawn. Pass null for the sketch to put off drawing.
 */
export function useThumbnail(sketch: Sketch | null, seed: number, params: KnobValues | undefined, width = 200, time = 0) {
  const key = sketch ? cacheKey(sketch, seed, params ?? {}, width, time) : "";
  const pictured = sketch ? JSON.stringify([sketch.id, seed, params]) : "";
  const [url, setUrl] = useState<string | null>(() => cache.get(key) || null);
  const requested = useRef(false);
  const subject = useRef("");

  useEffect(() => {
    if (!sketch) return;
    const hit = cache.get(key);
    if (hit) {
      subject.current = pictured;
      setUrl(hit);
      return;
    }
    if (subject.current !== pictured) setUrl(null);
    subject.current = pictured;
    const abort = new AbortController();
    const draw = () =>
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
        abort.signal,
      )
        .then((d) => {
          remember(key, d);
          if (!abort.signal.aborted) setUrl(d);
        })
        .catch(() => undefined);
    const timer = setTimeout(draw, requested.current ? SETTLE_MS : 0);
    requested.current = true;
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [key]);

  return url;
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
