import { useState } from "react";
import { registerDialog } from "../app/registry";
import { actions, getState } from "../state/store";
import { Button, Dialog } from "../ui/controls";

interface RenameDialogProps {
  onClose: () => void;
  /** `id` and `title` of the sketch to rename. Left out, it's the open one. */
  props: Record<string, unknown>;
}

function RenameDialog({ onClose, props }: RenameDialogProps) {
  const current = getState().current;
  const id = props.id == null ? current?.id : String(props.id);
  const [title, setTitle] = useState(String(props.title ?? current?.meta.title ?? ""));
  return (
    <Dialog title="Rename sketch" onClose={onClose} width={420}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) void actions.renameSketch(title.trim(), id);
          onClose();
        }}
      >
        <input className="text-input" autoFocus aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="dialog-actions">
          <Button type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            Rename
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

registerDialog("rename", RenameDialog);
