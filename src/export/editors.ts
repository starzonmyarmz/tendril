import { useEffect, useState } from "react";
import { invoke, inTauri } from "../lib/backend";
import { errorMessage, getState, toast } from "../state/store";

export interface Editor {
  id: string;
  name: string;
}

const PREF_KEY = "tendril.editor";

let editorsPromise: Promise<Editor[]> | null = null;

export function listEditors(): Promise<Editor[]> {
  if (!inTauri) return Promise.resolve([]);
  editorsPromise ??= invoke<Editor[]>("list_editors").catch(() => []);
  return editorsPromise;
}

/** Installed editors, with the one used last first. */
export function useEditors() {
  const [editors, setEditors] = useState<Editor[]>([]);
  useEffect(() => {
    listEditors().then((list) => setEditors(sortByPreference(list)));
  }, []);
  return editors;
}

function sortByPreference(list: Editor[]) {
  const pref = localStorage.getItem(PREF_KEY);
  return [...list].sort((a, b) => Number(b.id === pref) - Number(a.id === pref));
}

export async function openInEditor(editor?: Editor) {
  const cur = getState().current;
  if (!cur) return;
  try {
    const opened = await invoke<string>("open_in_editor", { id: cur.id, editor: editor?.id ?? localStorage.getItem(PREF_KEY) });
    if (opened === "folder") toast("No code editor was found, so the sketch folder opened instead.");
    else localStorage.setItem(PREF_KEY, opened);
  } catch (e) {
    toast(errorMessage(e), "error");
  }
}

export async function preferredEditor(): Promise<Editor | null> {
  return sortByPreference(await listEditors())[0] ?? null;
}
