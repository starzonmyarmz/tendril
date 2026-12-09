import { useEffect, useState } from "react";
import type { ParamValues } from "../../runtime/tendril.d.ts";
import { renderThumbnail } from "./offscreen";
import { parseData } from "./LiveFrame";
import type { Sketch } from "../lib/sketchFormat";

const cache = new Map<string, string>();

/** Render a small still of a sketch for a given seed and params, cached. */
export function useThumbnail(sketch: Sketch | null, seed: number, params: ParamValues | undefined, width = 200, time = 0) {
  const sketchJs = sketch?.files["sketch.js"] || "";
  const key = sketch ? `${sketch.id}|${hash(sketchJs)}|${seed}|${JSON.stringify(params || {})}|${width}|${time}` : "";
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
      { sketchJs, styleCss: sketch.files["style.css"] },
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

export function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
