// @vitest-environment happy-dom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { createStore } from "./createStore";

afterEach(cleanup);

describe("createStore", () => {
  test("starts with the initial value and keeps the last one set", () => {
    const store = createStore<number | null>(null);
    expect(store.get()).toBeNull();
    store.set(2);
    expect(store.get()).toBe(2);
  });

  test("tells subscribers once the value has changed, until they unsubscribe", () => {
    const store = createStore(0);
    const seen: number[] = [];
    const unsubscribe = store.subscribe(() => seen.push(store.get()));
    store.set(1);
    store.set(2);
    unsubscribe();
    store.set(3);
    expect(seen).toEqual([1, 2]);
  });

  test("stores don't share values or subscribers", () => {
    const a = createStore(0);
    const b = createStore(0);
    const listener = vi.fn();
    a.subscribe(listener);
    b.set(1);
    expect(a.get()).toBe(0);
    expect(listener).not.toHaveBeenCalled();
  });

  test("use returns the whole value and follows it", () => {
    const store = createStore("a");
    const { result } = renderHook(() => store.use());
    expect(result.current).toBe("a");
    act(() => store.set("b"));
    expect(result.current).toBe("b");
  });

  test("use with a selector renders again only when its pick changes", () => {
    const store = createStore({ picked: 1, other: 1 });
    const render = vi.fn(() => store.use((s) => s.picked));
    const { result } = renderHook(render);
    render.mockClear();
    act(() => store.set({ picked: 1, other: 2 }));
    expect(render).not.toHaveBeenCalled();
    act(() => store.set({ picked: 2, other: 2 }));
    expect(result.current).toBe(2);
  });
});
