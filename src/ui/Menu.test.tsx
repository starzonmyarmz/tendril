import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import { Menu, MenuItem } from "./Menu";

const onSelect = vi.fn();

const NAMES = ["One", "Two", "Three"];

function Example({ disabled = [] as string[] }) {
  const [open, setOpen] = useState(false);
  const [removed, setRemoved] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <button>Elsewhere</button>
      {open && (
        <Menu label="Example" onClose={() => setOpen(false)}>
          {NAMES.map((name) => (
            <MenuItem key={name} disabled={disabled.includes(name)} onSelect={() => onSelect(name)}>
              {name}
            </MenuItem>
          ))}
          {!removed && (
            <button role="menuitem" onClick={() => setRemoved(true)}>
              Remove
            </button>
          )}
        </Menu>
      )}
    </>
  );
}

async function open(props = {}) {
  onSelect.mockClear();
  render(<Example {...props} />);
  screen.getByRole("button", { name: "Open" }).focus();
  await userEvent.keyboard("{Enter}");
}

const item = (name: string) => screen.getByRole("menuitem", { name });

describe("Menu", () => {
  test("opens with its first item focused", async () => {
    await open();
    expect(screen.getByRole("menu", { name: "Example" })).toContainElement(item("One"));
    expect(item("One")).toHaveFocus();
  });

  test("the arrow keys move through the items and wrap around", async () => {
    await open();
    await userEvent.keyboard("{ArrowDown}");
    expect(item("Two")).toHaveFocus();
    await userEvent.keyboard("{ArrowUp}{ArrowUp}");
    expect(item("Remove")).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(item("One")).toHaveFocus();
  });

  test("Home and End jump to the first and last items", async () => {
    await open();
    await userEvent.keyboard("{End}");
    expect(item("Remove")).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(item("One")).toHaveFocus();
  });

  test("the arrow keys skip disabled items", async () => {
    await open({ disabled: ["One", "Three"] });
    expect(item("Two")).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(item("Remove")).toHaveFocus();
  });

  test.each(["{Enter}", " "])("%j chooses the focused item, closes the menu and gives focus back", async (key) => {
    await open();
    await userEvent.keyboard(`{ArrowDown}${key}`);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("Two");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toHaveFocus();
  });

  test("Escape closes the menu without reaching the app's own shortcuts", async () => {
    const onKey = vi.fn();
    window.addEventListener("keydown", onKey);
    await open();
    onKey.mockClear();
    await userEvent.keyboard("{Escape}");
    window.removeEventListener("keydown", onKey);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open" })).toHaveFocus();
    expect(onKey).not.toHaveBeenCalled();
  });

  test("Tab closes the menu and moves on from the button that opened it", async () => {
    await open();
    await userEvent.keyboard("{Tab}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Elsewhere" })).toHaveFocus();
  });

  test("a press outside closes the menu", async () => {
    await open();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  test("opens at the pointer, pulled in from the window's edges", () => {
    const menu = (x: number, y: number) => (
      <Menu label="Example" at={{ x, y }} onClose={() => {}}>
        <MenuItem onSelect={() => {}}>One</MenuItem>
      </Menu>
    );
    const { rerender } = render(menu(30, 40));
    expect(screen.getByRole("menu")).toHaveStyle({ left: "30px", top: "40px" });
    Object.defineProperties(screen.getByRole("menu"), { offsetWidth: { value: 200 }, offsetHeight: { value: 40 } });
    rerender(menu(window.innerWidth - 10, window.innerHeight - 10));
    expect(screen.getByRole("menu")).toHaveStyle({
      left: `${window.innerWidth - 208}px`,
      top: `${window.innerHeight - 48}px`,
    });
  });

  test("is already at the pointer when it takes focus", () => {
    let left = "";
    const onFocus = () => (left = screen.getByRole("menu").style.left);
    document.addEventListener("focusin", onFocus, { once: true });
    render(
      <Menu label="Example" at={{ x: 30, y: 40 }} onClose={() => {}}>
        <MenuItem onSelect={() => {}}>One</MenuItem>
      </Menu>,
    );
    expect(item("One")).toHaveFocus();
    expect(left).toBe("30px");
  });

  test("shows an item's shortcut without adding it to the item's name", () => {
    render(
      <Menu label="Example" onClose={() => {}}>
        <MenuItem shortcut="⌘D" onSelect={() => {}}>
          Duplicate
        </MenuItem>
      </Menu>,
    );
    expect(item("Duplicate")).toHaveTextContent("Duplicate⌘D");
  });

  test("the keyboard still works after the focused item goes away", async () => {
    await open();
    await userEvent.click(item("Remove"));
    await userEvent.keyboard("{ArrowDown}");
    expect(item("One")).toHaveFocus();
  });
});
