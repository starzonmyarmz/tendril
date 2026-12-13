import { createPortal } from "react-dom";
import clsx from "clsx";
import { dismissToast, useStore } from "../state/store";
import { openDialogs } from "../ui/controls";

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dialog = openDialogs.use((d) => d.at(-1));
  const list = (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={clsx("toast", t.tone === "error" && "is-error")}>
          {t.message}
          {t.action && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                dismissToast(t.id);
                t.action!.run();
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
  return dialog ? createPortal(list, dialog) : list;
}
