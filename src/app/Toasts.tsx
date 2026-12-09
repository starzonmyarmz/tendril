import clsx from "clsx";
import { useStore } from "../state/store";

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={clsx("toast", t.tone === "error" && "is-error")}>
          {t.message}
        </div>
      ))}
    </div>
  );
}
