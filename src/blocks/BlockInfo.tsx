import { useEffect, useRef } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import { inTauri } from "../lib/backend";
import { LEARN } from "./learn";
import { categoryOf } from "./registry";
import { categoryColor } from "./theme";
import { drawPreview, hasPreview } from "./preview";
import { IconButton } from "../ui/controls";

/** Opens a link in the system browser (or a new tab outside the desktop app). */
export function openLink(url: string) {
  if (inTauri) void openUrl(url);
  else window.open(url, "_blank", "noopener");
}

interface BlockInfoProps {
  type: string;
  onClose: () => void;
}

/** The "block info" card: what the selected block does, and where to learn more. */
export function BlockInfo({ type, onClose }: BlockInfoProps) {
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
        <p className="block-info-title">
          {category && <span className="block-info-dot" style={{ background: categoryColor(category) }} />}
          {learn.label}
        </p>
        <p className="block-info-hint">{learn.hint}</p>
        {learn.links.length > 0 && (
          <ul className="block-info-links" aria-label="Learn more">
            {learn.links.map((l) => (
              <li key={l.url}>
                <button type="button" className="link" onClick={() => openLink(l.url)} title={l.url}>
                  {l.label}
                </button>
                <span className="dim"> · {l.source}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <IconButton icon="close" label="Close block info" className="block-info-close" onClick={onClose} />
    </aside>
  );
}
