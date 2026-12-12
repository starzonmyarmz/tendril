import { CodeText } from "../ui/CodeText";
import { Button } from "../ui/controls";
import type { Suggestion } from "./suggest";

interface SuggestionListProps {
  suggestions: Suggestion[];
  onShow: (suggestion: Suggestion) => void;
  onApply: (suggestion: Suggestion) => void;
}

export function SuggestionList({ suggestions, onShow, onApply }: SuggestionListProps) {
  return (
    <ul className="code-suggestions" aria-label="Suggestions">
      {suggestions.map((s) => (
        <li key={`${s.from}:${s.message}`}>
          <Button variant="ghost" className="mono" onClick={() => onShow(s)}>
            Line {s.line}
          </Button>
          <span className="code-suggestion-message">
            <CodeText>{s.message}</CodeText>
            {s.short && (
              <>
                {" "}
                <code>{s.short}</code>
              </>
            )}
          </span>
          {s.fix && (
            <Button onClick={() => onApply(s)}>
              <CodeText>{s.fix.label}</CodeText>
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}
