import { useState } from "react";
import { Button, Dialog } from "../../ui/controls";

export interface PromptState {
  title: string;
  initial: string;
  multiline: boolean;
  resolve: (v: string | null) => void;
}

interface TextPromptProps {
  prompt: PromptState;
  onDone: (v: string | null) => void;
}

export function TextPrompt({ prompt, onDone }: TextPromptProps) {
  const [value, setValue] = useState(prompt.initial);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onDone(value);
  };
  return (
    <Dialog title={prompt.title} onClose={() => onDone(null)} width={360}>
      <form className="prompt-form" onSubmit={submit}>
        {prompt.multiline ? (
          <textarea
            className="text-input"
            aria-label={prompt.title}
            rows={4}
            value={value}
            autoFocus
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit(e);
            }}
          />
        ) : (
          <input className="text-input" aria-label={prompt.title} value={value} autoFocus spellCheck={false} onChange={(e) => setValue(e.target.value)} />
        )}
        <div className="prompt-actions">
          <Button variant="ghost" type="button" onClick={() => onDone(null)}>
            Cancel
          </Button>
          <Button variant="primary" type="submit">
            OK
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
