// @vitest-environment happy-dom
import { afterEach, describe, expect, test, vi } from "vitest";
import { flag, json, number, saved, savedStore, text } from "./saved";

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("saved", () => {
  test("gives the fallback until a value is saved", () => {
    const value = saved("t.flag", true, flag);
    expect(value.get()).toBe(true);
    value.set(false);
    expect(localStorage.getItem("t.flag")).toBe("0");
    expect(value.get()).toBe(false);
  });

  test("reads back each codec's values", () => {
    const n = saved("t.n", 0, number);
    n.set(42.5);
    expect(n.get()).toBe(42.5);
    const s = saved<string | null>("t.s", null, text);
    s.set("vscode");
    expect(s.get()).toBe("vscode");
    const j = saved<Record<string, number>>("t.j", {}, json());
    j.set({ a: 1 });
    expect(j.get()).toEqual({ a: 1 });
  });

  test("gives a fresh copy of the fallback each time", () => {
    const value = saved<Record<string, number>>("t.j", {}, json());
    value.get().a = 1;
    expect(value.get()).toEqual({});
  });

  test("gives the fallback for a value it can't parse", () => {
    localStorage.setItem("t.j", "{nope");
    expect(saved("t.j", { ok: true }, json()).get()).toEqual({ ok: true });
  });

  test("gives the fallback when localStorage can't be read", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(saved("t.flag", true, flag).get()).toBe(true);
  });
});

describe("savedStore", () => {
  test("starts from the saved value and saves every value set", () => {
    localStorage.setItem("t.store", "1");
    const store = savedStore("t.store", false, flag);
    expect(store.get()).toBe(true);
    const listener = vi.fn();
    store.subscribe(listener);
    store.set(false);
    expect(store.get()).toBe(false);
    expect(localStorage.getItem("t.store")).toBe("0");
    expect(listener).toHaveBeenCalledOnce();
  });
});
