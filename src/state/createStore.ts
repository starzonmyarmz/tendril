import { useSyncExternalStore } from "react";

export interface Store<T> {
  get(): T;
  /** Replaces the value and tells every subscriber. */
  set(value: T): void;
  /** Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
  /** Reads the value in a component, or what `select` picks from it. `select` has to return the same reference until the value changes. */
  use(): T;
  use<S>(select: (value: T) => S): S;
}

export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }

  return {
    get: () => value,
    set(next) {
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe,
    use: <S>(select?: (value: T) => S) => useSyncExternalStore<T | S>(subscribe, () => (select ? select(value) : value)) as S,
  };
}
