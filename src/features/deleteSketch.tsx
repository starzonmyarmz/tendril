import { useState } from "react";
import { registerDialog } from "../app/registry";
import { registerCommands } from "../app/commands";
import { actions, errorMessage, getState, toast } from "../state/store";
import { Button, Dialog } from "../ui/controls";

interface DeleteSketchDialogProps {
  onClose: () => void;
  props: Record<string, unknown>;
}

function DeleteSketchDialog({ onClose, props }: DeleteSketchDialogProps) {
  const id = String(props.id);
  const title = String(props.title);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title="Delete sketch" onClose={onClose} width={420}>
      <div className="stack">
        <p>
          Delete “{title}” and its folder? This can’t be undone.
        </p>
        <div className="dialog-actions">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            autoFocus
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await actions.deleteSketch(id);
                toast(`Deleted “${title}”`);
                onClose();
              } catch (e) {
                toast(`Couldn’t delete: ${errorMessage(e)}`, "error");
                setBusy(false);
              }
            }}
          >
            Delete
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

registerDialog("delete-sketch", DeleteSketchDialog);

registerCommands("delete-sketch", () => {
  const cur = getState().current;
  if (!cur) return [];
  return [
    {
      id: "delete-sketch",
      title: "Delete sketch…",
      group: "Sketch",
      keywords: "remove trash",
      run: () => actions.openDialog("delete-sketch", { id: cur.id, title: cur.meta.title }),
    },
  ];
});
