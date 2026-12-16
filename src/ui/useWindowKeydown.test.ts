// @vitest-environment happy-dom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { useEscape, useWindowKeydown } from "./useWindowKeydown";

afterEach(cleanup);

const press = (key: string) => window.dispatchEvent(new KeyboardEvent("keydown", { key }));

describe("useWindowKeydown", () => {
  test("calls the latest handler, and stops once unmounted", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender, unmount } = renderHook(({ onKey }) => useWindowKeydown(onKey), { initialProps: { onKey: first } });
    rerender({ onKey: second });
    press("a");
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
    unmount();
    press("a");
    expect(second).toHaveBeenCalledOnce();
  });

  test("listens only while enabled", () => {
    const onKey = vi.fn();
    const { rerender } = renderHook(({ enabled }) => useWindowKeydown(onKey, enabled), { initialProps: { enabled: false } });
    press("a");
    expect(onKey).not.toHaveBeenCalled();
    rerender({ enabled: true });
    press("a");
    expect(onKey).toHaveBeenCalledOnce();
  });
});

describe("useEscape", () => {
  test("calls back only for Escape", () => {
    const onEscape = vi.fn();
    renderHook(() => useEscape(onEscape));
    press("Enter");
    press("Escape");
    expect(onEscape).toHaveBeenCalledOnce();
  });
});
