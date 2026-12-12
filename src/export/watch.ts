import { listen } from "@tauri-apps/api/event";
import { backend, inTauri, invoke } from "../lib/backend";
import { actions, getState, refreshDataJs, subscribe } from "../state/store";

const RELOADABLE = ["sketch.js", "style.css", "data.json", "blocks.json"];

let watchedId: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

async function reloadFromDisk(id: string) {
  const cur = getState().current;
  if (!cur || cur.id !== id) return;
  const res = await backend.readSketch(id);
  const changed: Record<string, string> = {};
  for (const name of RELOADABLE) {
    const text = res.files[name];
    if (text != null && text !== cur.files[name]) changed[name] = text;
  }
  if (Object.keys(changed).length) await actions.updateFiles(changed, { persist: false });
  if (changed["data.json"] != null) await refreshDataJs(id, res.files);
}

if (inTauri) {
  subscribe(() => {
    const id = getState().current?.id ?? null;
    if (id === watchedId) return;
    watchedId = id;
    invoke("watch_sketch", { id }).catch(() => undefined);
  });

  listen<{ id: string; file: string }>("sketch-changed", (ev) => {
    const { id } = ev.payload;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      reloadFromDisk(id).catch(() => undefined);
    }, 50);
  });
}
