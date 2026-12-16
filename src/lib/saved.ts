import { createStore, type Store } from "../state/createStore";

export interface Codec<T> {
  parse(raw: string): T;
  format(value: T): string;
}

export const flag: Codec<boolean> = { parse: (raw) => raw === "1", format: (on) => (on ? "1" : "0") };
export const text: Codec<string> = { parse: (raw) => raw, format: (s) => s };
export const number: Codec<number> = { parse: Number, format: String };
export const json = <T>(): Codec<T> => ({ parse: (raw) => JSON.parse(raw) as T, format: (v) => JSON.stringify(v) });

export interface Saved<T> {
  /** The saved value, or the fallback when there's none or it can't be read. */
  get(): T;
  /** Throws when localStorage is full. */
  set(value: T): void;
}

/** A value kept in the webview's localStorage under `key`. */
export function saved<T>(key: string, fallback: T, codec: Codec<T>): Saved<T> {
  // A copy each time, because callers change what they read before saving it.
  const fallbackCopy = () => structuredClone(fallback);
  return {
    get() {
      try {
        const raw = localStorage.getItem(key);
        return raw == null ? fallbackCopy() : codec.parse(raw);
      } catch {
        return fallbackCopy();
      }
    },
    set: (value) => localStorage.setItem(key, codec.format(value)),
  };
}

/** A store that starts from a saved value and saves every value set. */
export function savedStore<T>(key: string, fallback: T, codec: Codec<T>): Store<T> {
  const value = saved(key, fallback, codec);
  const store = createStore(value.get());
  return {
    ...store,
    set(next) {
      value.set(next);
      store.set(next);
    },
  };
}
