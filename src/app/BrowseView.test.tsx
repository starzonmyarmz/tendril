import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { backend } from "../lib/backend";
import type { Sketch } from "../lib/sketchFormat";
import { actions, setState } from "../state/store";
import { TUTORIALS } from "../tutorials/tutorials";
import { BrowseView } from "./BrowseView";

const { startTutorial } = vi.hoisted(() => ({ startTutorial: vi.fn() }));

vi.mock("../lib/backend", () => ({
  backend: {
    createSketch: vi.fn(),
    listSketches: vi.fn(),
    readSketch: vi.fn(),
    writeSketchFiles: vi.fn(async () => {}),
  },
}));
const { useThumbnail } = vi.hoisted(() => ({ useThumbnail: vi.fn<(sketch: Sketch | null) => string | null>(() => null) }));
vi.mock("../sketch/useThumbnail", () => ({ useThumbnail }));
vi.mock("../tutorials/runner", async (original) => ({ ...(await original<typeof import("../tutorials/runner")>()), startTutorial }));

const files: Record<string, string> = {
  "index.json": JSON.stringify(["spiral", "grid"]),
  "spiral/tendril.json": JSON.stringify({ title: "Spiral Galaxy", description: "Arms of dots", techniques: ["noise", "rotation"] }),
  "spiral/sketch.js": "// spiral",
  "grid/tendril.json": JSON.stringify({ title: "Tidy Grid" }),
  "grid/sketch.js": "// grid",
  "tendril.js": "// runtime",
  "weather-2025.json": JSON.stringify([{ high: 21, sky: "clear" }]),
};

vi.stubGlobal(
  "fetch",
  vi.fn(async (url: string) => {
    const key = Object.keys(files).find((k) => url.endsWith(k));
    return key ? new Response(files[key]) : new Response("", { status: 404 });
  }),
);

function show(library: { id: string }[] = []) {
  setState({
    library: library.map((s) => ({ id: s.id, path: "", meta: { title: s.id }, modified: 0, thumb: null })),
    current: null,
    browsing: true,
  });
  return render(<BrowseView />);
}

beforeEach(() => {
  useThumbnail.mockReset().mockReturnValue(null);
  startTutorial.mockReset();
  vi.mocked(backend.createSketch).mockReset().mockResolvedValue("spiral-galaxy");
  vi.mocked(backend.listSketches).mockReset().mockResolvedValue([]);
  vi.mocked(backend.readSketch).mockReset().mockRejectedValue(new Error("not needed"));
  localStorage.clear();
});

describe("BrowseView", () => {
  test("a first-time visitor gets a welcome with the first lesson and a blank canvas", async () => {
    show();
    expect(screen.getByRole("heading", { level: 1, name: "Make something that grows." })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Start the first lesson" }));
    expect(startTutorial).toHaveBeenCalledWith("first-piece");
  });

  test("once there are sketches it's a plain heading with New sketch", async () => {
    const create = vi.spyOn(actions, "createBlankSketch").mockResolvedValue("new");
    show([{ id: "a" }]);
    expect(screen.getByRole("heading", { level: 1, name: "Examples and lessons" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start the first lesson" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "New sketch" }));
    expect(create).toHaveBeenCalledOnce();
    create.mockRestore();
  });

  test("lists every lesson in order with its length", () => {
    show();
    const lessons = within(screen.getByRole("region", { name: "Lessons" })).getAllByRole("listitem");
    expect(lessons).toHaveLength(TUTORIALS.length);
    TUTORIALS.forEach((t, i) => {
      expect(lessons[i]).toHaveTextContent(String(i + 1).padStart(2, "0"));
      expect(within(lessons[i]).getByRole("button", { name: new RegExp(t.title) })).toHaveTextContent(`${t.minutes} min`);
    });
  });

  test("each lesson card is topped with a decorative picture of its finished piece", async () => {
    useThumbnail.mockReturnValue("data:image/gif;base64,R0lGODlhAQABAAAAACw=");
    show();
    const lessons = within(screen.getByRole("region", { name: "Lessons" })).getAllByRole("listitem");
    for (const [i, t] of TUTORIALS.entries()) {
      const card = within(lessons[i]).getByRole("button", { name: new RegExp(t.title) });
      await vi.waitFor(() => expect(card.querySelector("img")).toHaveAttribute("alt", ""));
    }
  });

  test("a lesson's picture is drawn from its finished program and any sample data", async () => {
    show();
    await vi.waitFor(() => {
      const ids = useThumbnail.mock.calls.map(([sketch]) => sketch?.id);
      for (const t of TUTORIALS) expect(ids).toContain(`lesson-${t.id}`);
    });
    const drawn = (id: string) => useThumbnail.mock.calls.map(([sketch]) => sketch).filter((sketch) => sketch?.id === `lesson-${id}`).at(-1)!;
    expect(drawn("first-piece").files["sketch.js"]).toContain("function draw");
    expect(drawn("first-piece").files["data.json"]).toBeUndefined();
    expect(drawn("your-data").files["data.json"]).toBe(files["weather-2025.json"]);
  });

  test("a lesson whose sample data won't load is still drawn, without the data", async () => {
    const serve = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (String(url).endsWith("weather-2025.json")) throw new TypeError("offline");
      return serve(url, init);
    });
    try {
      show();
      await vi.waitFor(() => expect(useThumbnail.mock.calls.map(([sketch]) => sketch?.id)).toContain("lesson-your-data"));
      const drawn = useThumbnail.mock.calls.map(([sketch]) => sketch).find((sketch) => sketch?.id === "lesson-your-data")!;
      expect(drawn.files["data.json"]).toBeUndefined();
    } finally {
      vi.mocked(fetch).mockImplementation(serve);
    }
  });

  test("clicking a lesson starts it", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: new RegExp(TUTORIALS[0].title) }));
    expect(startTutorial).toHaveBeenCalledWith(TUTORIALS[0].id, { fresh: false });
  });

  test("a finished lesson restarts fresh", async () => {
    localStorage.setItem("tendril.tutorials", JSON.stringify({ [TUTORIALS[0].id]: { step: 3, done: true, sketchId: "x" } }));
    show();
    await userEvent.click(screen.getByRole("button", { name: new RegExp(TUTORIALS[0].title) }));
    expect(startTutorial).toHaveBeenCalledWith(TUTORIALS[0].id, { fresh: true });
  });

  test("a lesson in progress shows which step it's on", () => {
    localStorage.setItem("tendril.tutorials", JSON.stringify({ [TUTORIALS[0].id]: { step: 2, done: false, sketchId: "a" } }));
    show([{ id: "a" }]);
    expect(screen.getByRole("button", { name: new RegExp(TUTORIALS[0].title) })).toHaveTextContent(`step 3 of ${TUTORIALS[0].steps.length}`);
  });

  test("progress is ignored once the lesson's sketch has been deleted", () => {
    localStorage.setItem("tendril.tutorials", JSON.stringify({ [TUTORIALS[0].id]: { step: 2, done: false, sketchId: "gone" } }));
    show([{ id: "a" }]);
    expect(screen.getByRole("button", { name: new RegExp(TUTORIALS[0].title) })).not.toHaveTextContent("step");
  });

  test("shows the examples with their techniques", async () => {
    show();
    const spiral = await screen.findByRole("button", { name: /Spiral Galaxy/ });
    expect(spiral).toHaveTextContent("noise · rotation");
    expect(spiral).toHaveAttribute("title", "Arms of dots");
    expect(screen.getByRole("button", { name: "Tidy Grid" })).toBeInTheDocument();
    expect(screen.getByText("Each one opens as a copy you can change.")).toBeInTheDocument();
  });

  test("opening an example creates a copy of it in the library", async () => {
    show();
    await userEvent.click(await screen.findByRole("button", { name: /Spiral Galaxy/ }));
    await vi.waitFor(() => expect(backend.createSketch).toHaveBeenCalled());
    const [name, created] = vi.mocked(backend.createSketch).mock.calls[0];
    expect(name).toBe("Spiral Galaxy");
    expect(created["sketch.js"]).toBe("// spiral");
    expect(created["tendril.js"]).toBe("// runtime");
  });
});
