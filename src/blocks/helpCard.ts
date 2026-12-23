import { openReference } from "../reference/open";
import type { RuntimeEntry } from "../reference/runtime";
import { openLink } from "../lib/openLink";

export type CodeHelp = { from: "Tendril"; entry: RuntimeEntry } | { from: "p5.js"; label: string; url?: string };

function element(tag: string, className: string, text = "") {
  const el = document.createElement(tag);
  if (className) el.className = className;
  text.split(/`([^`]+)`/).forEach((part, i) => {
    if (i % 2) el.append(element("code", "", part));
    else el.append(part);
  });
  return el;
}

/** The card for a name: where it comes from, and for Tendril's own, what it does and why it's there. */
export function helpCard(help: CodeHelp, { link }: { link: boolean }) {
  const card = element("div", "code-help");
  const head = element("p", "code-help-head");
  const label = help.from === "Tendril" ? help.entry.signature : help.label;
  head.append(element("code", "", label), element("span", "dim", help.from));
  card.append(head);
  if (help.from === "Tendril") {
    card.append(element("p", "", help.entry.summary), element("p", "code-help-why", help.entry.why));
  }
  const open = help.from === "Tendril" ? () => openReference(help.entry.name) : help.url && (() => openLink(help.url!));
  if (link && open) {
    const button = element("button", "link dim", help.from === "Tendril" ? "Open the tendril.js reference" : "Open the p5.js reference") as HTMLButtonElement;
    button.type = "button";
    button.addEventListener("click", open);
    card.append(button);
  }
  return card;
}
