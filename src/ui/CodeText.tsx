const CODE = /`([^`]+)`/;

interface CodeTextProps {
  children: string;
}

/** Text with the parts between backticks set as code. */
export function CodeText({ children }: CodeTextProps) {
  return children.split(CODE).map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part));
}

/** The same text for places that can't style it, like tooltips. */
export function withoutBackticks(text: string) {
  return text.replaceAll("`", "");
}
