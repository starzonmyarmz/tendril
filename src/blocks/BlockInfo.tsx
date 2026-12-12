import { useEffect, useRef } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { inTauri } from "../lib/backend";
import { CodeText } from "../ui/CodeText";
import { LEARN } from "./learn";
import { categoryOf } from "./registry";
import { categoryColor } from "./theme";
import { drawPreview, hasPreview } from "./preview";

/** Opens a link in the system browser (or a new tab outside the desktop app). */
export function openLink(url: string) {
  if (inTauri) void openUrl(url);
  else window.open(url, "_blank", "noopener");
}

interface BlockInfoProps {
  type: string;
  onHide: () => void;
}

/** The "block info" card: what the selected block does, and where to learn more. */
export function BlockInfo({ type, onHide }: BlockInfoProps) {
  const learn = LEARN[type];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const category = categoryOf(type);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ink = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
    return drawPreview(el, type, ink);
  }, [type]);

  if (!learn) return null;
  return (
    <aside className="block-info" aria-label="Block info">
      {hasPreview(type) && <canvas ref={canvasRef} className="block-info-preview" aria-hidden="true" />}
      <div className="block-info-body">
        <div className="block-info-head">
          <p className="block-info-title">
            {category && <span className="block-info-dot" style={{ background: categoryColor(category) }} />}
            {learn.label}
          </p>
          <button type="button" className="link dim block-info-hide" onClick={onHide}>
            Hide these
          </button>
        </div>
        <p className="block-info-hint">
          <CodeText>{learn.hint}</CodeText>
        </p>
        {learn.links.length > 0 && (
          <ul className="block-info-links" aria-label="Learn more">
            {learn.links.map((l) => (
              <li key={l.url}>
                <button type="button" className="link" onClick={() => openLink(l.url)} title={l.url}>
                  <CodeText>{l.label}</CodeText>
                </button>
                <span className="dim">{l.source}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
