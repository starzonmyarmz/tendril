import { useState } from "react";
import { registerDialog } from "../app/registry";
import { actions, getState } from "../state/store";
import { Button, Dialog } from "../ui/controls";

function RenameDialog({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState(getState().current?.meta.title || "");
  return (
    <Dialog title="Rename sketch" onClose={onClose} width={420}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim()) actions.renameSketch(title.trim());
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
