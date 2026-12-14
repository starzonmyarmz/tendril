import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";
import { acceptCompletion, autocompletion } from "@codemirror/autocomplete";
import { defaultKeymap, indentWithTab } from "@codemirror/commands";
import { javascript, javascriptLanguage } from "@codemirror/lang-javascript";
import { bracketMatching, HighlightStyle, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { Annotation, Compartment, EditorState, Prec, StateEffect, StateField, type Range } from "@codemirror/state";
import { Decoration, drawSelection, EditorView, keymap, lineNumbers, WidgetType, type DecorationSet } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { codeHelp } from "./codeHelp";
import { sketchCompletions } from "./completions";
import type { CodeError } from "./decompile";

/** Per-line marks, by 0-based line: lit (the selected block's lines), linked (made by a block) and code-block lines. */
export interface LineMarks {
  lit: Set<number>;
  linked: Set<number>;
  codeBlock: Set<number>;
}

export interface CodeEditorHandle {
  /** Selects the code from `from` to `to`, as far as its line goes, and scrolls to it. */
  show: (from: number, to: number) => void;
  /** Selects the code on a line, counted from 1, and scrolls to it. */
  showLine: (line: number) => void;
  /** Hands over `next` in place of `code`, unless something else has been typed since. */
  swap: (code: string, next: string) => boolean;
}

interface CodeEditorProps {
  ref?: Ref<CodeEditorHandle>;
  value: string;
  readOnly: boolean;
  marks: LineMarks;
  error: CodeError | null;
  /** True while the error should be scrolled to and the cursor put on it; `onErrorRevealed` clears it. */
  revealError: boolean;
  onErrorRevealed: () => void;
  /** Called with the text once typing pauses, on blur, and before undo. */
  onCommit: (text: string) => void;
  /** A line (0-based) was clicked. */
  onPickLine: (line: number) => void;
  onUndo: (redo: boolean) => void;
}

const PAUSE = 450;

const fromProps = Annotation.define<boolean>();
const setMarks = StateEffect.define<{ marks: LineMarks; error: CodeError | null }>();

class ErrorWidget extends WidgetType {
  constructor(readonly message: string) {
    super();
  }

  override eq(other: ErrorWidget) {
    return other.message === this.message;
  }

  toDOM() {
    const el = document.createElement("div");
    el.className = "code-error-message";
    el.textContent = this.message;
    return el;
  }
}

function decorate(state: EditorState, marks: LineMarks, error: CodeError | null): DecorationSet {
  const doc = state.doc;
  const out: Range<Decoration>[] = [];
  for (let i = 0; i < doc.lines; i++) {
    const classes = [marks.lit.has(i) && "is-lit", marks.linked.has(i) && "is-linked", marks.codeBlock.has(i) && "is-code-block"].filter(Boolean);
    if (!classes.length) continue;
    const attributes: Record<string, string> = { class: classes.join(" ") };
    if (marks.codeBlock.has(i)) attributes.title = "No block matches this, so you edit it as text. It still runs.";
    out.push(Decoration.line({ attributes }).range(doc.line(i + 1).from));
  }
  if (error && error.line <= doc.lines) {
    const line = doc.line(error.line);
    const from = Math.min(error.from, doc.length);
    const to = Math.min(error.to, doc.length);
    if (to > from) out.push(Decoration.mark({ class: "code-error" }).range(from, to));
    out.push(Decoration.widget({ widget: new ErrorWidget(`Line ${error.line}: ${error.message}`), block: true, side: 1 }).range(line.to));
  }
  return Decoration.set(out, true);
}

const marksField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects) if (e.is(setMarks)) return decorate(tr.state, e.value.marks, e.value.error);
    return tr.docChanged ? Decoration.none : deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

const highlight = HighlightStyle.define([
  { tag: tags.comment, class: "tok-comment" },
  { tag: [tags.string, tags.special(tags.string)], class: "tok-string" },
  { tag: [tags.number, tags.bool, tags.null], class: "tok-number" },
  { tag: [tags.keyword, tags.definitionKeyword, tags.controlKeyword, tags.moduleKeyword, tags.operatorKeyword], class: "tok-keyword" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], class: "tok-call" },
]);

/** Replaces only the part of the document that changed, so the cursor stays put. */
function replaceDoc(view: EditorView, text: string) {
  const old = view.state.doc.toString();
  if (old === text) return;
  let start = 0;
  while (start < old.length && start < text.length && old[start] === text[start]) start++;
  let endOld = old.length;
  let endNew = text.length;
  while (endOld > start && endNew > start && old[endOld - 1] === text[endNew - 1]) {
    endOld--;
    endNew--;
  }
  view.dispatch({ changes: { from: start, to: endOld, insert: text.slice(start, endNew) }, annotations: fromProps.of(true) });
}

/** sketch.js in an editor. Text typed here is handed to `onCommit` once typing pauses. */
export function CodeEditor({ ref, value, readOnly, marks, error, revealError, onErrorRevealed, onCommit, onPickLine, onUndo }: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readOnlyConf = useRef(new Compartment());
  const callbacks = useRef({ onCommit, onPickLine, onUndo });
  callbacks.current = { onCommit, onPickLine, onUndo };

  const flush = useRef(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const view = viewRef.current;
    if (!view || !dirty.current) return;
    dirty.current = false;
    callbacks.current.onCommit(view.state.doc.toString());
  });

  useLayoutEffect(() => {
    const undoKey = (redo: boolean) => () => {
      flush.current();
      callbacks.current.onUndo(redo);
      return true;
    };
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          javascript(),
          javascriptLanguage.data.of({ autocomplete: sketchCompletions }),
          autocompletion({ icons: false }),
          codeHelp,
          syntaxHighlighting(highlight),
          marksField,
          readOnlyConf.current.of(EditorState.readOnly.of(readOnly)),
          Prec.highest(
            keymap.of([
              { key: "Mod-z", run: undoKey(false), shift: undoKey(true) },
              { key: "Mod-y", run: undoKey(true) },
            ]),
          ),
          keymap.of([{ key: "Tab", run: acceptCompletion }, ...defaultKeymap, indentWithTab]),
          EditorView.contentAttributes.of({ "aria-label": "sketch.js" }),
          EditorView.domEventHandlers({ blur: () => void flush.current() }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && u.transactions.some((t) => t.docChanged && !t.annotation(fromProps))) {
              dirty.current = true;
              if (timer.current) clearTimeout(timer.current);
              timer.current = setTimeout(flush.current, PAUSE);
            }
            if (!dirty.current && u.transactions.some((t) => t.isUserEvent("select.pointer"))) {
              callbacks.current.onPickLine(u.state.doc.lineAt(u.state.selection.main.head).number - 1);
            }
          }),
        ],
      }),
    });
    viewRef.current = view;
    const flushNow = flush.current;
    return () => {
      flushNow();
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      show(from, to) {
        const view = viewRef.current;
        if (!view) return;
        const anchor = Math.min(from, view.state.doc.length);
        const head = Math.max(anchor, Math.min(to, view.state.doc.lineAt(anchor).to));
        view.dispatch({ selection: { anchor, head }, effects: EditorView.scrollIntoView(anchor, { y: "center" }) });
        view.focus();
      },
      showLine(number) {
        const doc = viewRef.current?.state.doc;
        if (!doc) return;
        const line = doc.line(Math.min(number, doc.lines));
        this.show(line.from + line.text.search(/\S|$/), line.to);
      },
      swap(code, next) {
        const view = viewRef.current;
        if (!view || !view.state.doc.eq(view.state.toText(code))) return false;
        flush.current();
        callbacks.current.onCommit(next);
        return true;
      },
    }),
    [],
  );

  useEffect(() => {
    viewRef.current?.dispatch({ effects: readOnlyConf.current.reconfigure(EditorState.readOnly.of(readOnly)) });
  }, [readOnly]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || dirty.current) return;
    replaceDoc(view, value);
    view.dispatch({ effects: setMarks.of({ marks, error }) });
  }, [value, marks, error]);

  const firstLit = marks.lit.size ? Math.min(...marks.lit) : -1;
  const last = useRef({ firstLit: -1, value });
  useEffect(() => {
    const view = viewRef.current;
    const moved = firstLit !== last.current.firstLit;
    const edited = value !== last.current.value;
    last.current = { firstLit, value };
    if (!view || firstLit < 0 || !moved || dirty.current || firstLit >= view.state.doc.lines) return;
    if (edited && view.hasFocus) return;
    view.dispatch({ effects: EditorView.scrollIntoView(view.state.doc.line(firstLit + 1).from, { y: "nearest" }) });
  }, [firstLit, value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !revealError) return;
    onErrorRevealed();
    if (!error) return;
    const at = Math.min(error.from, view.state.doc.length);
    view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: "center" }) });
    view.focus();
  }, [revealError, error, onErrorRevealed]);

  return <div ref={host} className="code-editor" />;
}
