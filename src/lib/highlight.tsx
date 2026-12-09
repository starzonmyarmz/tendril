import type { ReactNode } from "react";

const KEYWORDS = new Set(
  "const let var function return if else for while of in new true false null undefined this class extends break continue switch case default typeof".split(" "),
);

const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)/g;

/** A tiny JS highlighter that returns React nodes (no innerHTML). */
export function highlightJs(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of code.matchAll(TOKEN)) {
    const idx = m.index!;
    if (idx > last) out.push(code.slice(last, idx));
    const [text, comment, str, num, word] = m;
    let cls: string | null = null;
    if (comment) cls = "tok-comment";
    else if (str) cls = "tok-string";
    else if (num) cls = "tok-number";
    else if (word && KEYWORDS.has(word)) cls = "tok-keyword";
    else if (word && code[idx + word.length] === "(") cls = "tok-call";
    out.push(cls ? <span key={i++} className={cls}>{text}</span> : text);
    last = idx + text.length;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}
