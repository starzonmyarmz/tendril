import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import type { CompileResult } from "./generator";
import type { CodeError } from "./decompile";
import { inTauri } from "../lib/backend";
import { DataTable } from "../data/DataTable";
import type { LoadedData } from "../data/schema";
import { openDataDialog } from "../data/store";
import { Button } from "../ui/controls";
import { revealCurrentSketch } from "../export";
import { openInEditor, usePreferredEditor } from "../export/editors";
import { CodeEditor, type CodeEditorHandle, type LineMarks } from "./CodeEditor";
import { SuggestionList } from "./SuggestionList";
import { suggest, type Suggestion } from "./suggest";
import { setEditorState, useEditorState, type BlocksPanel } from "./workspace";

interface CodePanelProps {
  /** sketch.js as written. */
  code: string;
  /** Block id → line ranges in `code`. Empty while the code doesn't parse. */
  lineMap: CompileResult["lines"];
  /** Blocks that hold code as text (gray code blocks). */
  codeBlockIds: Set<string>;
  error: CodeError | null;
  revealError: boolean;
  onErrorRevealed: () => void;
  readOnly: boolean;
  litIds: string[];
  onPickBlock: (id: string) => void;
  onCommit: (text: string) => void;
  onUndo: (redo: boolean) => void;
  data: LoadedData | null;
  openPanel: BlocksPanel | null;
  onOpenPanel: (panel: BlocksPanel | null) => void;
}

/** Runs of consecutive lines in `lines`. */
function countRuns(lines: Set<number>) {
  let runs = 0;
  for (const l of lines) if (!lines.has(l - 1)) runs++;
  return runs;
}

function summary(error: CodeError | null, codeParts: number, readOnly: boolean, open: boolean) {
  if (error) return "Fix 1 error to update the blocks.";
  if (codeParts === 1) return "1 part has no matching block, so you edit it as text. It still runs.";
  if (codeParts > 1) return `${codeParts} parts have no matching block, so you edit them as text. They still run.`;
  return open && readOnly ? "Read-only during a lesson." : null;
}

/**
 * A bar along the bottom of the blocks that opens into sketch.js, editable unless in a lesson, or the sketch's data.
 * Lines of the selected or hovered block are lit; lines no block can show are tinted.
 */
export function CodePanel({ code, lineMap, codeBlockIds, error, revealError, onErrorRevealed, readOnly, litIds, onPickBlock, onCommit, onUndo, data, openPanel, onOpenPanel }: CodePanelProps) {
  const open = openPanel === "code";
  const editor = usePreferredEditor();
  const codeEditor = useRef<CodeEditorHandle>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const suggestions = useMemo(() => (open && !readOnly && !error ? suggest(code) : []), [open, readOnly, error, code]);

  const wantedLine = useEditorState((s) => s.wantedLine);
  useEffect(() => {
    if (!open || wantedLine == null) return;
    setEditorState({ wantedLine: null });
    codeEditor.current?.showLine(wantedLine);
  }, [open, wantedLine]);

  function applySuggestion({ fix, from }: Suggestion) {
    if (fix && codeEditor.current?.swap(code, fix.code)) codeEditor.current.show(from, from);
  }

  const innermost = useMemo(() => {
    const best = new Map<number, { id: string; span: number }>();
    for (const [id, ranges] of Object.entries(lineMap)) {
      for (const [a, b] of ranges) {
        for (let i = a; i <= b; i++) {
          const cur = best.get(i);
          if (!cur || b - a < cur.span) best.set(i, { id, span: b - a });
        }
      }
    }
    return new Map([...best].map(([line, { id }]) => [line, id]));
  }, [lineMap]);

  const codeBlockLines = useMemo(() => new Set([...innermost].filter(([, id]) => codeBlockIds.has(id)).map(([line]) => line)), [innermost, codeBlockIds]);

  const marks = useMemo<LineMarks>(() => {
    const lit = new Set<number>();
    for (const id of litIds) for (const [a, b] of lineMap[id] || []) for (let i = a; i <= b; i++) lit.add(i);
    return { lit, linked: new Set(innermost.keys()), codeBlock: codeBlockLines };
  }, [litIds, lineMap, innermost, codeBlockLines]);

  const note = summary(error, countRuns(codeBlockLines), readOnly, open);

  return (
    <div className={clsx("blocks-code", openPanel && "is-open")}>
      <header className="code-view-head">
        <Button variant="ghost" icon="code" aria-pressed={open} onClick={() => onOpenPanel(open ? null : "code")}>
          {open ? "Hide code" : "Show code"}
        </Button>
        {data && (
          <>
            <Button variant="ghost" icon="data" aria-pressed={openPanel === "data"} onClick={() => onOpenPanel(openPanel === "data" ? null : "data")}>
              {openPanel === "data" ? "Hide data" : "Show data"}
            </Button>
            {openPanel === "data" && (
              <span className="code-view-file mono" title={data.fileName}>
                {data.fileName}
              </span>
            )}
          </>
        )}
        {note && <span className={clsx("code-view-note", error ? "is-error" : "dim")}>{note}</span>}
        {suggestions.length > 0 && (
          <Button variant="ghost" aria-expanded={showSuggestions} onClick={() => setShowSuggestions(!showSuggestions)}>
            {suggestions.length === 1 ? "1 suggestion" : `${suggestions.length} suggestions`}
          </Button>
        )}
        {open && inTauri && (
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
        {openPanel === "data" && (
          <span className="code-view-actions">
            <Button variant="ghost" onClick={() => openDataDialog()}>
              Change data…
            </Button>
          </span>
        )}
      </header>
      {openPanel === "data" && data && <DataTable key={data.fileName} data={data} />}
      {open && (
        <section className="blocks-code-body" aria-label="Code">
          {showSuggestions && suggestions.length > 0 && (
            <SuggestionList suggestions={suggestions} onShow={(s) => codeEditor.current?.show(s.from, s.to)} onApply={applySuggestion} />
          )}
          <CodeEditor
            ref={codeEditor}
            value={code}
            readOnly={readOnly}
            marks={marks}
            error={error}
            revealError={revealError}
            onErrorRevealed={onErrorRevealed}
            onCommit={onCommit}
            onUndo={onUndo}
            onPickLine={(line) => {
              const id = innermost.get(line);
              if (id) onPickBlock(id);
            }}
          />
        </section>
      )}
    </div>
  );
}
