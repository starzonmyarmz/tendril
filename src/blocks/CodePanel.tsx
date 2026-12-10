import { useEffect, useMemo, useRef } from "react";
import clsx from "clsx";
import { highlightJs } from "../lib/highlight";
import type { CompileResult } from "./generator";
import { inTauri } from "../lib/backend";
import { prefersReducedMotion } from "../lib/motion";
import { Button } from "../ui/controls";
import { revealCurrentSketch } from "../export";
import { openInEditor, useEditors } from "../export/editors";

interface CodePanelProps {
  result: CompileResult | null;
  litIds: string[];
  onPickBlock: (id: string) => void;
  open: boolean;
  onToggle: () => void;
  fromCode: boolean;
}

const EMPTY: CompileResult["lines"] = {};

/**
 * A bar along the bottom of the blocks that opens into the read-only generated code.
 * Lines of the selected or hovered block are lit.
 */
export function CodePanel({ result, litIds, onPickBlock, open, onToggle, fromCode }: CodePanelProps) {
  const code = result?.code ?? "";
  const lineMap = result?.lines ?? EMPTY;
  const lines = useMemo(() => code.replace(/\n$/, "").split("\n"), [code]);
  const rendered = useMemo(() => lines.map((l) => highlightJs(l)), [lines]);
  const preRef = useRef<HTMLPreElement>(null);
  const editor = useEditors()[0];
  const showsCode = open && !!result;

  const innermost = useMemo(() => {
    const best: Array<{ id: string; span: number } | null> = lines.map(() => null);
    for (const [id, ranges] of Object.entries(lineMap)) {
      for (const [a, b] of ranges) {
        for (let i = a; i <= b; i++) {
          const cur = best[i];
          if (!cur || b - a < cur.span) best[i] = { id, span: b - a };
        }
      }
    }
    return best.map((b) => b?.id ?? null);
  }, [lines, lineMap]);

  const lit = useMemo(() => {
    const set = new Set<number>();
    for (const id of litIds) for (const [a, b] of lineMap[id] || []) for (let i = a; i <= b; i++) set.add(i);
    return set;
  }, [litIds, lineMap]);

  const firstLit = lit.size ? Math.min(...lit) : -1;
  useEffect(() => {
    if (firstLit < 0) return;
    preRef.current?.querySelector(`[data-line="${firstLit}"]`)?.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [firstLit]);

  return (
    <div className={clsx("blocks-code", showsCode && "is-open")}>
      <header className="code-view-head">
        <Button variant="ghost" icon="code" aria-pressed={open} onClick={onToggle}>
          {open ? "Hide code" : "Show code"}
        </Button>
        {showsCode && <span className="mono">sketch.js</span>}
        {fromCode && <span className="dim code-view-note">Read from sketch.js. Changing a block rewrites the file.</span>}
        {showsCode && !fromCode && <span className="dim code-view-note">Click a line to find its block.</span>}
        {inTauri && (
          <span className="code-view-actions">
            <Button variant="ghost" icon="folder" onClick={revealCurrentSketch}>
              Open folder
            </Button>
            {editor && (
              <Button variant="ghost" icon="external" onClick={() => openInEditor(editor)}>
                Open in {editor.name}
              </Button>
            )}
          </span>
        )}
      </header>
      {showsCode && (
        <section className="blocks-code-body" aria-label="Generated code">
          <pre ref={preRef} className="code-block">
            <code>
              {rendered.map((nodes, i) => (
                <span
                  key={i}
                  data-line={i}
                  className={clsx("code-line", lit.has(i) && "is-lit", innermost[i] && "is-linked")}
                  onClick={() => {
                    const id = innermost[i];
                    if (id) onPickBlock(id);
                  }}
                >
                  <span className="code-line-number" aria-hidden="true">
                    {i + 1}
                  </span>
                  {nodes}
                </span>
              ))}
            </code>
          </pre>
        </section>
      )}
    </div>
  );
}
