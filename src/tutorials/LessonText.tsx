import { CodeText } from "../ui/CodeText";

const ON_SCREEN = /“([^”]+)”/;

interface LessonTextProps {
  children: string;
}

/** Lesson copy: names in quotes, such as a block's, are set bold instead, and the parts between backticks as code. */
export function LessonText({ children }: LessonTextProps) {
  return children.split(ON_SCREEN).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : <CodeText key={i}>{part}</CodeText>));
}
