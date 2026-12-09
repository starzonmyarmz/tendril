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
  result: CompileResult;
  litIds: string[];
  onPickBlock: (id: string) => void;
}

/** Read-only generated code. Lines of the selected or hovered block are lit. */
export function CodePanel({ result, litIds, onPickBlock }: CodePanelProps) {
  const lines = useMemo(() => result.code.replace(/\n$/, "").split("\n"), [result.code]);
  const rendered = useMemo(() => lines.map((l) => highlightJs(l)), [lines]);
  const preRef = useRef<HTMLPreElement>(null);
  const editor = useEditors()[0];

  const innermost = useMemo(() => {
    const best: Array<{ id: string; span: number } | null> = lines.map(() => null);
    for (const [id, ranges] of Object.entries(result.lines)) {
      for (const [a, b] of ranges) {
        for (let i = a; i <= b; i++) {
          const cur = best[i];
          if (!cur || b - a < cur.span) best[i] = { id, span: b - a };
        }
      }
    }
    return best.map((b) => b?.id ?? null);
  }, [lines, result.lines]);

  const lit = useMemo(() => {
    const set = new Set<number>();
    for (const id of litIds) for (const [a, b] of result.lines[id] || []) for (let i = a; i <= b; i++) set.add(i);
    return set;
  }, [litIds, result.lines]);

  const firstLit = lit.size ? Math.min(...lit) : -1;
  useEffect(() => {
    if (firstLit < 0) return;
    preRef.current?.querySelector(`[data-line="${firstLit}"]`)?.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [firstLit]);

  return (
    <section className="blocks-code" aria-label="Generated code">
      <header className="code-view-head">
        <span className="mono">sketch.js</span>
        <span className="dim code-view-note">Click a line to find its block.</span>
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
  );
}
