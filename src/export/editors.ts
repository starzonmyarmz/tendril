import { useEffect, useState } from "react";
import { invoke, inTauri } from "../lib/backend";
import { createStore } from "../state/createStore";
import { errorMessage, getState, toast } from "../state/store";

export interface Editor {
  id: string;
  name: string;
}

const PREF_KEY = "tendril.editor";

const preference = createStore(localStorage.getItem(PREF_KEY));

let editorsPromise: Promise<Editor[]> | null = null;

export function listEditors(): Promise<Editor[]> {
  if (!inTauri) return Promise.resolve([]);
  editorsPromise ??= invoke<Editor[]>("list_editors").catch(() => []);
  return editorsPromise;
}

export function useEditors() {
  const [editors, setEditors] = useState<Editor[]>([]);
  useEffect(() => {
    listEditors().then(setEditors);
  }, []);
  return editors;
}

/** The editor chosen in Settings, or the first one installed. */
export function usePreferredEditor(): Editor | undefined {
  const editors = useEditors();
  const id = preference.use();
  return editors.find((e) => e.id === id) ?? editors[0];
}

export function setPreferredEditor(id: string) {
  localStorage.setItem(PREF_KEY, id);
  preference.set(id);
}

export async function openInEditor(editor: Editor) {
  const cur = getState().current;
  if (!cur) return;
  try {
    const opened = await invoke<string>("open_in_editor", { id: cur.id, editor: editor.id });
    if (opened === "folder") toast("No code editor was found, so the sketch folder opened instead.");
  } catch (e) {
    toast(errorMessage(e), "error");
  }
}
