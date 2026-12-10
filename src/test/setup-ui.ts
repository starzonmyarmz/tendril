import "@testing-library/jest-dom/vitest";
import { act, cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(cleanup);

vi.stubGlobal(
  "IntersectionObserver",
  class {
    constructor(private callback: (entries: { isIntersecting: boolean }[]) => void) {}
    observe() {
      queueMicrotask(() => act(() => this.callback([{ isIntersecting: true }])));
    }
    disconnect() {}
  },
);
