import { useState } from "react";
import { registerDialog } from "../app/registry";
import { registerCommands } from "../app/commands";
import { isWindows } from "../export/exporters";
import { actions, errorMessage, getState, toast } from "../state/store";
import { Button, Dialog } from "../ui/controls";

interface DeleteSketchDialogProps {
  onClose: () => void;
  props: Record<string, unknown>;
}

const COPY = isWindows
  ? {
      ask: (title: string) => `“${title}” and its folder will move to the Recycle Bin.`,
      button: "Move to Recycle Bin",
      done: (title: string) => `Moved “${title}” to the Recycle Bin`,
    }
  : {
      ask: (title: string) => `“${title}” and its folder will move to the Trash.`,
      button: "Move to Trash",
      done: (title: string) => `Moved “${title}” to the Trash`,
    };

function DeleteSketchDialog({ onClose, props }: DeleteSketchDialogProps) {
  const id = String(props.id);
  const title = String(props.title);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title="Delete sketch" onClose={onClose} width={420}>
      <div className="stack">
        <p>{COPY.ask(title)}</p>
        <div className="dialog-actions">
          <Button autoFocus onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await actions.deleteSketch(id);
                toast(COPY.done(title));
                onClose();
              } catch (e) {
                toast(`Couldn’t delete: ${errorMessage(e)}`, "error");
                setBusy(false);
              }
            }}
          >
            {COPY.button}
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
