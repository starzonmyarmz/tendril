import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { getState, setState } from "../state/store";
import type { ExportResult, VideoJob, VideoOptions } from "./exporters";
import ExportDialog from "./ExportDialog";

const flags = vi.hoisted(() => ({ tauri: true }));

vi.mock("../lib/backend", () => ({
  backend: {},
  get inTauri() {
    return flags.tauri;
  },
}));
vi.mock("../app/commands", () => ({ isMac: true }));
vi.mock("./exporters", async () => {
  const actual = await vi.importActual<typeof import("./exporters")>("./exporters");
  return {
    usesPixelFeatures: actual.usesPixelFeatures,
    isWindows: false,
    exportPng: vi.fn(),
    exportSvg: vi.fn(),
    exportVideo: vi.fn(),
    exportFolder: vi.fn(),
    exportSingleHtml: vi.fn(),
    exportCodePen: vi.fn(),
    findFfmpeg: vi.fn(),
    revealPath: vi.fn(async () => {}),
  };
});
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/path", () => ({ join: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn(), save: vi.fn() }));
vi.mock("@tauri-apps/plugin-opener", () => ({ revealItemInDir: vi.fn() }));

const exporters = vi.mocked(await import("./exporters"));
const onClose = vi.fn();

function show(props: Record<string, unknown> = {}, sketchJs = "circle(10, 10, 10);", loopSeconds = 0) {
  setState({
    current: { id: "sketch", path: "", files: { "sketch.js": sketchJs }, meta: { title: "Sketch", seed: 7 } },
    runtime: { ...getState().runtime, width: 800, height: 600, loopSeconds },
    toasts: [],
  });
  return render(<ExportDialog onClose={onClose} props={props} />);
}

const messages = () => getState().toasts.map((t) => t.message);

function pick(name: string) {
  return userEvent.click(screen.getByRole("radio", { name: new RegExp(`^${name}`) }));
}

beforeEach(() => {
  vi.resetAllMocks();
  flags.tauri = true;
  exporters.revealPath.mockResolvedValue(undefined);
  exporters.findFfmpeg.mockResolvedValue("/usr/bin/ffmpeg");
});

describe("ExportDialog", () => {
  test("starts on PNG, or on the format it was opened with", () => {
    show();
    expect(screen.getByRole("radio", { name: /^PNG image/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Save PNG" })).toBeInTheDocument();
  });

  test("opens on the requested format", () => {
    show({ format: "codepen" });
    expect(screen.getByRole("radio", { name: /^CodePen/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Open in CodePen" })).toBeInTheDocument();
  });

  test("PNG size options update the pixel dimensions and what gets exported", async () => {
    exporters.exportPng.mockResolvedValue({ path: "/art/piece.png" });
    show();
    expect(screen.getByText("3200 × 2400 px")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "2×" }));
    expect(screen.getByText("1600 × 1200 px")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save PNG" }));
    expect(exporters.exportPng).toHaveBeenCalledWith(2);
    expect(messages()).toEqual(["Saved piece.png."]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("names a Windows path by its file", async () => {
    exporters.exportPng.mockResolvedValue({ path: "C:\\art\\piece.png" });
    show();
    await userEvent.click(screen.getByRole("button", { name: "Save PNG" }));
    expect(messages()).toEqual(["Saved piece.png."]);
  });

  test("cancelling the save dialog leaves the export dialog open and quiet", async () => {
    exporters.exportPng.mockResolvedValue(null);
    show();
    await userEvent.click(screen.getByRole("button", { name: "Save PNG" }));
    expect(onClose).not.toHaveBeenCalled();
    expect(messages()).toEqual([]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  test("a failed export shows its error, and picking another format clears it", async () => {
    exporters.exportPng.mockRejectedValue(new Error("Disk is full"));
    show();
    await userEvent.click(screen.getByRole("button", { name: "Save PNG" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Disk is full");
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Save PNG" })).toBeEnabled();

    await pick("SVG");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  test("other formats are locked while an export is running", async () => {
    let finish!: (r: ExportResult) => void;
    exporters.exportPng.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    show();
    await userEvent.click(screen.getByRole("button", { name: "Save PNG" }));
    expect(screen.getByRole("button", { name: "Rendering…" })).toBeDisabled();
    expect(screen.getByRole("radio", { name: /^SVG/ })).toBeDisabled();
    expect(screen.getByRole("radio", { name: /^PNG image/ })).toBeEnabled();

    finish({ path: "/art/a.png" });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  test("SVG says what it leaves out", () => {
    show({ format: "svg" });
    expect(screen.getByText(/won't come through/)).toBeInTheDocument();
  });

  test("SVG warns more specifically when the sketch uses pixel effects", () => {
    show({ format: "svg" }, "loadPixels();");
    expect(screen.getByText(/This sketch seems to use pixel effects/)).toBeInTheDocument();
  });

  test("saving SVG calls the SVG exporter", async () => {
    exporters.exportSvg.mockResolvedValue({ path: "/art/piece.svg" });
    show({ format: "svg" });
    await userEvent.click(screen.getByRole("button", { name: "Save SVG" }));
    expect(exporters.exportSvg).toHaveBeenCalled();
    expect(messages()).toEqual(["Saved piece.svg."]);
  });

  test("a single HTML export that downloads says so", async () => {
    exporters.exportSingleHtml.mockResolvedValue({ downloaded: true });
    show({ format: "html" });
    await userEvent.click(screen.getByRole("button", { name: "Save HTML file" }));
    expect(messages()).toEqual(["Downloaded."]);
    expect(onClose).toHaveBeenCalled();
  });

  test("CodePen opens without a toast", async () => {
    exporters.exportCodePen.mockResolvedValue(undefined);
    show({ format: "codepen" });
    await userEvent.click(screen.getByRole("button", { name: "Open in CodePen" }));
    expect(exporters.exportCodePen).toHaveBeenCalled();
    expect(messages()).toEqual([]);
    expect(onClose).toHaveBeenCalled();
  });

  test("a web folder export reveals the folder it wrote", async () => {
    exporters.exportFolder.mockResolvedValue({ path: "/art/folder" });
    show({ format: "folder" });
    await userEvent.click(screen.getByRole("button", { name: "Choose a folder…" }));
    expect(exporters.exportFolder).toHaveBeenCalled();
    expect(exporters.revealPath).toHaveBeenCalledWith("/art/folder");
    expect(messages()).toEqual(["Saved folder."]);
  });

  test("a web folder can't be exported outside the desktop app", () => {
    flags.tauri = false;
    show({ format: "folder" });
    expect(screen.getByRole("button", { name: "Choose a folder…" })).toBeDisabled();
  });

  describe("video", () => {
    test("needs the desktop app", () => {
      flags.tauri = false;
      show({ format: "video" });
      expect(screen.getByText("Video export needs the Tendril desktop app.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Export video" })).not.toBeInTheDocument();
    });

    test("explains how to install ffmpeg when it is missing, and checks again", async () => {
      exporters.findFfmpeg.mockResolvedValue(null);
      show({ format: "video" });
      expect(await screen.findByText("brew install ffmpeg")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Export video" })).toBeDisabled();

      exporters.findFfmpeg.mockResolvedValue("/usr/bin/ffmpeg");
      await userEvent.click(screen.getByRole("button", { name: "Check again" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Export video" })).toBeEnabled());
      expect(screen.queryByText("brew install ffmpeg")).not.toBeInTheDocument();
    });

    test("PNG frames work without ffmpeg", async () => {
      exporters.findFfmpeg.mockResolvedValue(null);
      show({ format: "video" });
      await screen.findByText("brew install ffmpeg");
      await userEvent.click(screen.getByRole("radio", { name: "PNG frames" }));
      expect(screen.queryByText("brew install ffmpeg")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Choose a folder…" })).toBeEnabled();
    });

    test("exports with the chosen length, frame rate and size", async () => {
      exporters.exportVideo.mockResolvedValue({ path: "/art/piece.mp4" });
      show({ format: "video" });
      expect(screen.getByText("800 × 600 px · 150 frames")).toBeInTheDocument();

      const length = screen.getByRole("spinbutton");
      await userEvent.clear(length);
      await userEvent.type(length, "2");
      await userEvent.click(screen.getByRole("radio", { name: "60 fps" }));
      await userEvent.click(screen.getByRole("radio", { name: "2×" }));
      expect(screen.getByText("1600 × 1200 px · 120 frames")).toBeInTheDocument();

      await waitFor(() => expect(screen.getByRole("button", { name: "Export video" })).toBeEnabled());
      await userEvent.click(screen.getByRole("button", { name: "Export video" }));
      const [opts] = exporters.exportVideo.mock.calls[0] as [VideoOptions, VideoJob];
      expect(opts).toEqual({ format: "mp4", seconds: 2, fps: 60, scale: 2 });
      expect(messages()).toEqual(["Saved piece.mp4."]);
      expect(exporters.revealPath).not.toHaveBeenCalled();
    });

    test("the length starts at one full loop when the sketch loops", () => {
      show({ format: "video" }, "", 8);
      expect(screen.getByRole("spinbutton")).toHaveValue(8);
      expect(screen.getByText("800 × 600 px · 240 frames")).toBeInTheDocument();
    });

    test("GIFs always play at 30 fps", async () => {
      show({ format: "video" });
      await userEvent.click(screen.getByRole("radio", { name: "GIF" }));
      expect(screen.getByText("GIFs play at 30 fps.")).toBeInTheDocument();
      expect(screen.queryByRole("radio", { name: "60 fps" })).not.toBeInTheDocument();
    });

    test("shows progress while rendering and can cancel the job", async () => {
      let job!: VideoJob;
      let finish!: (r: ExportResult) => void;
      exporters.exportVideo.mockImplementation((_opts, j) => {
        job = j;
        return new Promise((resolve) => (finish = resolve));
      });
      show({ format: "video" });
      await waitFor(() => expect(screen.getByRole("button", { name: "Export video" })).toBeEnabled());
      await userEvent.click(screen.getByRole("button", { name: "Export video" }));

      expect(screen.getByRole("progressbar", { name: "Export progress" })).toHaveAttribute("aria-valuenow", "0");
      expect(screen.getByText("Frame 0 of 150")).toBeInTheDocument();

      await waitFor(() => expect(job).toBeDefined());
      job.onProgress?.(40, 150);
      expect(await screen.findByText("Frame 40 of 150")).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(job.cancelled).toBe(true);

      finish(null);
      await waitFor(() => expect(screen.queryByRole("progressbar")).not.toBeInTheDocument());
      expect(onClose).not.toHaveBeenCalled();
    });

    test("a failed render returns to the options with the error", async () => {
      exporters.exportVideo.mockRejectedValue(new Error("ffmpeg exited with code 1"));
      show({ format: "video" });
      await waitFor(() => expect(screen.getByRole("button", { name: "Export video" })).toBeEnabled());
      await userEvent.click(screen.getByRole("button", { name: "Export video" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("ffmpeg exited with code 1");
      expect(screen.getByRole("button", { name: "Export video" })).toBeEnabled();
    });

    test("PNG frames reveal the folder they were written to", async () => {
      exporters.exportVideo.mockResolvedValue({ path: "/art/frames" });
      show({ format: "video" });
      await userEvent.click(screen.getByRole("radio", { name: "PNG frames" }));
      await userEvent.click(screen.getByRole("button", { name: "Choose a folder…" }));
      expect(exporters.exportVideo.mock.calls[0][0]).toMatchObject({ format: "png-sequence" });
      expect(exporters.revealPath).toHaveBeenCalledWith("/art/frames");
    });
  });
});
