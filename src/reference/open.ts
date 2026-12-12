import { inTauri, invoke } from "../lib/backend";

/** The reference window, at one function's entry if it's named. */
export const referenceUrl = (name?: string) => (name ? `reference.html#${name}` : "reference.html");

/** The function a `referenceUrl` is for. Null for any other address. */
export const referenceName = (url: string) => /^reference\.html#(\w+)$/.exec(url)?.[1] ?? null;

/** Opens the tendril.js reference in its own window, or brings it forward if it's already open. */
export function openReference(name?: string) {
  if (inTauri) void invoke("open_reference", { name });
  else window.open(referenceUrl(name), "tendril-reference");
}
