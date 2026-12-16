import { useEffect, useRef } from "react";

/** Calls the latest `onKey` for every keydown in the window while `enabled`. */
export function useWindowKeydown(onKey: (e: KeyboardEvent) => void, enabled = true) {
  const latest = useRef(onKey);
  useEffect(() => {
    latest.current = onKey;
  });
  useEffect(() => {
    if (!enabled) return;
    const listener = (e: KeyboardEvent) => latest.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [enabled]);
}

/** Calls the latest `onEscape` when Escape is pressed anywhere in the window while `enabled`. */
export function useEscape(onEscape: () => void, enabled = true) {
  useWindowKeydown((e) => {
    if (e.key === "Escape") onEscape();
  }, enabled);
}
