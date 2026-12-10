import { createContext, useContext, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import clsx from "clsx";
import { Icon } from "./Icon";
import { useDismiss } from "./controls";

const CloseContext = createContext<() => void>(() => {});

interface MenuProps {
  label: string;
  onClose: () => void;
  /** The button that toggles the menu, if one does. */
  button?: RefObject<HTMLElement | null>;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/** A popover of actions. Takes focus when it opens and gives it back when it closes. */
export function Menu({ label, onClose, button, className, style, children }: MenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  useDismiss(true, onClose, ref, button);

  useLayoutEffect(() => {
    const menu = ref.current!;
    const opener = button?.current ?? (document.activeElement as HTMLElement | null);
    (enabledItems(menu)[0] ?? menu).focus();
    return () => {
      if (menu.contains(document.activeElement)) opener?.focus({ preventScroll: true });
    };
  }, [button]);

  // Deleting the focused item drops focus to the body, where the arrow keys stop working.
  useLayoutEffect(() => {
    if (document.activeElement === document.body) ref.current!.focus();
  });

  function onKeyDown(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    e.stopPropagation();
    if (e.key === "Escape" || e.key === "Tab") {
      onClose();
      return;
    }
    const items = enabledItems(ref.current!);
    const next = nextItem(e.key, items.indexOf(document.activeElement as HTMLElement), items.length);
    if (next == null) return;
    e.preventDefault();
    items[next]?.focus();
  }

  return (
    <CloseContext value={onClose}>
      <div ref={ref} className={clsx("menu", className)} role="menu" aria-label={label} tabIndex={-1} style={style} onKeyDown={onKeyDown}>
        {children}
      </div>
    </CloseContext>
  );
}

interface MenuItemProps {
  icon?: string;
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}

export function MenuItem({ icon, disabled, onSelect, children }: MenuItemProps) {
  const close = useContext(CloseContext);
  return (
    <button
      type="button"
      role="menuitem"
      className="menu-item"
      disabled={disabled}
      onClick={() => {
        close();
        onSelect();
      }}
    >
      {icon && <Icon name={icon} size={15} />}
      {children}
    </button>
  );
}

function enabledItems(menu: HTMLElement) {
  return [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')];
}

function nextItem(key: string, index: number, count: number) {
  switch (key) {
    case "ArrowDown":
      return (index + 1) % count;
    case "ArrowUp":
      return index <= 0 ? count - 1 : index - 1;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
