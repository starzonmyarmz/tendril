import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { open } from "@tauri-apps/plugin-dialog";
import { beforeEach, describe, expect, test, vi } from "vitest";
import cities from "../../public/sample-data/big-cities.csv?raw";
import plants from "../../public/sample-data/plant-family.json?raw";
import weather from "../../public/sample-data/weather-2025.json?raw";
import { getBlocksUi } from "../blocks/workspace";
import { backend } from "../lib/backend";
import { getState, setState } from "../state/store";
import { DataDialog } from "./DataDialog";
import { loadDataText } from "./schema";
import { setLoadedData } from "./store";
import { suggestSketches } from "./suggest";

vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
vi.mock("../lib/backend", () => ({
  inTauri: true,
  backend: {
    readTextFile: vi.fn(),
    writeSketchFiles: vi.fn(async () => {}),
    createSketch: vi.fn(async () => "new-sketch"),
    listSketches: vi.fn(async () => []),
    readSketch: vi.fn(async (id: string) => ({
      id,
      path: "",
      files: { "tendril.json": JSON.stringify({ title: "Opened" }) },
    })),
  },
}));
vi.mock("../sketch/offscreen", () => ({ renderThumbnail: vi.fn(async () => "data:image/png;base64,AAAA") }));

const runner = vi.hoisted(() => ({ current: { tutorial: null as { id: string } | null, sketchId: null as string | null } }));
vi.mock("../tutorials/runner", () => ({ useRunner: () => runner.current }));

const files: Record<string, string> = {
  "weather-2025.json": weather,
  "big-cities.csv": cities,
  "plant-family.json": plants,
  "tendril.js": "/* runtime */",
};

const onClose = vi.fn();

function show(props: Record<string, unknown> = {}, sketch = true, attached?: { dataFile: string }) {
  setState({
    current: sketch
      ? { id: "sketch", path: "", files: attached ? { "data.json": "[]" } : {}, meta: { title: "Sketch", seed: 7, ...attached } }
      : null,
    toasts: [],
    view: "canvas",
  });
  return render(<DataDialog onClose={onClose} props={props} />);
}

const messages = () => getState().toasts.map((t) => t.message);

function sample(title: RegExp) {
  return userEvent.click(screen.getByRole("button", { name: title }));
}

beforeEach(() => {
  vi.clearAllMocks();
  setLoadedData(null);
  runner.current = { tutorial: null, sketchId: null };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const text = files[url.split("/").pop()!];
      return text == null ? { ok: false, statusText: "Not Found" } : { ok: true, text: async () => text };
    }),
  );
});

describe("DataDialog", () => {
  test("starts by offering a file and the sample datasets", () => {
    show();
    expect(screen.getByRole("dialog", { name: "Data" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose a file…" })).toBeEnabled();
    expect(screen.getByRole("button", { name: /A year of weather/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Big cities/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /A plant family tree/ })).toBeInTheDocument();
  });

  test("loading a sample shows its rows and what each field holds", async () => {
    show();
    await sample(/Big cities/);
    const rows = loadDataText("big-cities.csv", cities).schema.rows;
    expect(await screen.findByText(`${rows} rows`)).toBeInTheDocument();
    expect(screen.getByText("5 fields")).toBeInTheDocument();

    const table = screen.getByRole("table");
    expect(within(within(table).getByRole("row", { name: /^lat / })).getByText("latitude")).toBeInTheDocument();
    expect(within(within(table).getByRole("row", { name: /^lon / })).getByText("longitude")).toBeInTheDocument();
    expect(within(within(table).getByRole("row", { name: /^population_millions/ })).getByText("number")).toBeInTheDocument();
  });

  test("a tree sample says how deep it goes", async () => {
    show();
    await sample(/A plant family tree/);
    expect(await screen.findByText(/a tree \d+ levels deep, laid out as one row per branch/)).toBeInTheDocument();
  });

  test("a sample that can't be fetched shows an error toast and stays on the picker", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, statusText: "Not Found" })));
    show();
    await sample(/Big cities/);
    expect(await screen.findByRole("button", { name: "Choose a file…" })).toBeInTheDocument();
    expect(messages()).toEqual(["Couldn’t load the sample: Not Found"]);
    expect(getState().toasts[0].tone).toBe("error");
  });

  test("choosing a file reads it from disk", async () => {
    vi.mocked(open).mockResolvedValue("/home/me/data/trips.csv");
    vi.mocked(backend.readTextFile).mockResolvedValue("city,visits\nOslo,3\nRome,9\n");
    show();
    await userEvent.click(screen.getByRole("button", { name: "Choose a file…" }));
    expect(await screen.findByText("trips.csv")).toBeInTheDocument();
    expect(screen.getByText("2 rows")).toBeInTheDocument();
    expect(screen.getByRole("row", { name: /^visits/ })).toBeInTheDocument();
  });

  test("canceling the file chooser stays on the picker", async () => {
    vi.mocked(open).mockResolvedValue(null);
    show();
    await userEvent.click(screen.getByRole("button", { name: "Choose a file…" }));
    expect(screen.getByRole("button", { name: "Choose a file…" })).toBeEnabled();
    expect(messages()).toEqual([]);
  });

  test("a file with no readable rows is explained", async () => {
    vi.mocked(open).mockResolvedValue("/data/empty.json");
    vi.mocked(backend.readTextFile).mockResolvedValue("[]");
    show();
    await userEvent.click(screen.getByRole("button", { name: "Choose a file…" }));
    expect(await screen.findByRole("button", { name: "Choose a file…" })).toBeInTheDocument();
    expect(messages()).toEqual(["That file has no rows Tendril can read. Try a JSON list or a CSV with a header row."]);
  });

  test("a file that isn't valid data names the file in the error", async () => {
    vi.mocked(open).mockResolvedValue("/data/broken.json");
    vi.mocked(backend.readTextFile).mockResolvedValue("{ not json");
    show();
    await userEvent.click(screen.getByRole("button", { name: "Choose a file…" }));
    await screen.findByRole("button", { name: "Choose a file…" });
    expect(messages()[0]).toMatch(/^Couldn’t read broken\.json: /);
  });

  test("a file that can't be opened shows an error toast", async () => {
    vi.mocked(open).mockResolvedValue("/data/locked.csv");
    vi.mocked(backend.readTextFile).mockRejectedValue(new Error("permission denied"));
    show();
    await userEvent.click(screen.getByRole("button", { name: "Choose a file…" }));
    await screen.findByRole("button", { name: "Choose a file…" });
    expect(messages()).toEqual(["Couldn’t open that file: permission denied"]);
  });

  test("Choose other data goes back to the picker", async () => {
    show();
    await sample(/Big cities/);
    await userEvent.click(await screen.findByRole("button", { name: "Choose other data" }));
    expect(screen.getByRole("button", { name: "Choose a file…" })).toBeInTheDocument();
  });

  test("opens straight on the schema when data is already loaded", () => {
    setLoadedData(loadDataText("big-cities.csv", cities));
    show();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Choose a file…" })).not.toBeInTheDocument();
  });

  test("says which data file the sketch already uses", () => {
    setLoadedData(loadDataText("big-cities.csv", cities));
    show({}, true, { dataFile: "cities.csv" });
    expect(screen.getByText("cities.csv")).toBeInTheDocument();
  });

  test("Use with this sketch saves the rows as the sketch's data and closes", async () => {
    show();
    await sample(/Big cities/);
    await userEvent.click(await screen.findByRole("button", { name: "Use with this sketch" }));

    const [id, written] = vi.mocked(backend.writeSketchFiles).mock.calls[0];
    expect(id).toBe("sketch");
    const records = JSON.parse(written["data.json"]);
    expect(records[0]).toMatchObject({ city: "Tokyo", continent: "Asia" });
    expect(JSON.parse(written["tendril.json"])).toMatchObject({ dataFile: "big-cities.csv" });
    expect(getState().current!.files["data.json"]).toBe(written["data.json"]);
    expect(messages()).toEqual(["big-cities.csv is now part of “Sketch”."]);
    expect(getBlocksUi().openPanel).toBe("data");
    expect(onClose).toHaveBeenCalled();
  });

  test("in a lesson, the main button keeps you on the lesson's sketch", async () => {
    const { rerender } = show();
    await sample(/Big cities/);
    const main = () => screen.getAllByRole("button").at(-1);
    await screen.findByRole("button", { name: "Suggest sketches" });
    expect(main()).toHaveAccessibleName("Suggest sketches");

    runner.current = { tutorial: { id: "your-data" }, sketchId: "sketch" };
    rerender(<DataDialog onClose={onClose} props={{}} />);
    expect(main()).toHaveAccessibleName("Use with this sketch");
    expect(main()).toHaveClass("btn-primary");
    expect(screen.getByRole("button", { name: "Suggest sketches" })).not.toHaveClass("btn-primary");
  });

  test("with no sketch open there is nothing to attach the data to", async () => {
    show({}, false);
    await sample(/Big cities/);
    await screen.findByRole("button", { name: "Suggest sketches" });
    expect(screen.queryByRole("button", { name: "Use with this sketch" })).not.toBeInTheDocument();
  });

  describe("sketch ideas", () => {
    test("Suggest sketches lists ideas for the data, and Back returns to it", async () => {
      show();
      await sample(/Big cities/);
      await userEvent.click(await screen.findByRole("button", { name: "Suggest sketches" }));

      expect(screen.getByRole("dialog", { name: "Sketch ideas from your data" })).toBeInTheDocument();
      const expected = suggestSketches(loadDataText("big-cities.csv", cities));
      expect(expected.length).toBeGreaterThan(0);
      for (const s of expected) expect(screen.getByRole("button", { name: new RegExp(s.title) })).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Back to the data" }));
      expect(screen.getByRole("table")).toBeInTheDocument();
    });

    test("opened for ideas, loading a sample skips straight to them", async () => {
      show({ step: "suggest" });
      await sample(/A year of weather/);
      expect(await screen.findByRole("dialog", { name: "Sketch ideas from your data" })).toBeInTheDocument();
    });

    test("picking an idea closes the dialog and opens it as a new sketch in the blocks view", async () => {
      setLoadedData(loadDataText("big-cities.csv", cities));
      show({ step: "suggest" });
      const [first] = suggestSketches(loadDataText("big-cities.csv", cities));
      await userEvent.click(await screen.findByRole("button", { name: new RegExp(first.title) }));

      expect(onClose).toHaveBeenCalled();
      await vi.waitFor(() => expect(getState().view).toBe("blocks"));
      const [name, created] = vi.mocked(backend.createSketch).mock.calls[0];
      expect(name).toBe(first.title);
      expect(created["sketch.js"]).toBe(first.code);
      expect(JSON.parse(created["blocks.json"])).toEqual(first.workspace);
      expect(JSON.parse(created["data.json"])[0]).toMatchObject({ city: "Tokyo" });
      expect(JSON.parse(created["tendril.json"])).toMatchObject({ dataFile: "big-cities.csv" });
      expect(getState().current!.id).toBe("new-sketch");
    });

    test("every record gets every field in the new sketch's data", async () => {
      const data = loadDataText("mixed.json", JSON.stringify([{ a: 1, b: 2 }, { a: 3 }, { a: 5, b: 6 }]));
      setLoadedData(data);
      show({ step: "suggest" });
      const [first] = suggestSketches(data);
      await userEvent.click(await screen.findByRole("button", { name: new RegExp(first.title) }));
      await vi.waitFor(() => expect(backend.createSketch).toHaveBeenCalled());
      const created = vi.mocked(backend.createSketch).mock.calls[0][1];
      expect(JSON.parse(created["data.json"])).toEqual([
        { a: 1, b: 2 },
        { a: 3, b: null },
        { a: 5, b: 6 },
      ]);
    });
  });
});
