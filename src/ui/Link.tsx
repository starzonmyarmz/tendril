import type { MouseEvent, ReactNode } from "react";
import { inTauri } from "../lib/backend";
import { openLink } from "../lib/openLink";

interface LinkProps {
  href: string;
  children: ReactNode;
}

/** A link to a website, opened in the system browser. */
export function Link({ href, children }: LinkProps) {
  function open(e: MouseEvent) {
    if (!inTauri) return;
    e.preventDefault();
    openLink(href);
  }
  return (
    <a className="link" href={href} target="_blank" rel="noreferrer" onClick={open}>
      {children}
    </a>
  );
}
