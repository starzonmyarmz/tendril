import { useEffect, useRef, useState, type ReactNode } from "react";
import clsx from "clsx";
import { inTauri } from "../lib/backend";
import { errorMessage, getState, toast, useStore } from "../state/store";
import { Button, Dialog, Segmented } from "../ui/controls";
import { isMac } from "../app/commands";
import {
  exportCodePen,
  exportFolder,
  exportPng,
  exportSingleHtml,
  exportSvg,
  exportVideo,
  findFfmpeg,
  isWindows,
  revealPath,
  usesPixelFeatures,
  type ExportResult,
  type VideoFormat,
  type VideoJob,
} from "./exporters";
import "./export.css";

export type ExportFormat = "png" | "svg" | "video" | "folder" | "html" | "codepen";

const FORMATS: { value: ExportFormat; label: string; hint: string }[] = [
  { value: "png", label: "PNG image", hint: "This frame, sharp enough to print" },
  { value: "svg", label: "SVG", hint: "Vector paths for plotters" },
  { value: "video", label: "Video", hint: "MP4, WebM, GIF or frames" },
  { value: "folder", label: "Web folder", hint: "A plain p5.js project" },
  { value: "html", label: "Single HTML file", hint: "One file that works offline" },
  { value: "codepen", label: "CodePen", hint: "Open it as a new pen" },
];

function savedMessage(result: ExportResult) {
  if (!result) return null;
  if ("downloaded" in result) return "Downloaded.";
  const name = result.path.split(/[\\/]/).pop();
  return `Saved ${name}.`;
}

interface ExportDialogProps {
  onClose: () => void;
  props: Record<string, unknown>;
}

function ExportDialog({ onClose, props }: ExportDialogProps) {
  const [format, setFormat] = useState<ExportFormat>((props.format as ExportFormat) || "png");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const jobRef = useRef<VideoJob | null>(null);

  useEffect(
    () => () => {
      if (jobRef.current) jobRef.current.cancelled = true;
    },
    [],
  );

  async function run(task: () => Promise<ExportResult | void>, opts: { close?: boolean; reveal?: boolean } = {}) {
    setBusy(true);
    setError(null);
    try {
      const result = await task();
      if (result === null) return;
      const msg = result ? savedMessage(result) : null;
      if (msg) toast(msg);
      if (opts.reveal && result && "path" in result) await revealPath(result.path).catch(() => undefined);
      if (opts.close !== false) onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title="Export" onClose={onClose} width={640}>
      <div className="export">
        <div className="export-formats" role="radiogroup" aria-label="Format">
          {FORMATS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={f.value === format}
              disabled={busy && f.value !== format}
              className={clsx("export-format", f.value === format && "is-active")}
              onClick={() => {
                setFormat(f.value);
                setError(null);
              }}
            >
              <span className="export-format-label">{f.label}</span>
              <span className="export-format-hint">{f.hint}</span>
            </button>
          ))}
        </div>
        <div className="export-pane">
          {format === "png" && <PngPane busy={busy} run={run} />}
          {format === "svg" && <SvgPane busy={busy} run={run} />}
          {format === "video" && <VideoPane busy={busy} run={run} jobRef={jobRef} />}
          {format === "folder" && (
            <Pane
              text="Copies the sketch as a plain web folder: index.html, sketch.js, style.css and tendril.js. Open index.html in a browser, or put the folder on any web host. It starts from your current seed and settings."
              note="p5.js loads from the internet, so the page needs a connection."
              action={
                <Button variant="primary" disabled={busy || !inTauri} onClick={() => run(exportFolder, { reveal: true })}>
                  Choose a folder…
                </Button>
              }
            />
          )}
          {format === "html" && (
            <Pane
              text="One HTML file with p5.js, the Tendril runtime, your data and your sketch inside. It works offline and is easy to email or share."
              action={
                <Button variant="primary" disabled={busy} onClick={() => run(exportSingleHtml)}>
                  Save HTML file
                </Button>
              }
            />
          )}
          {format === "codepen" && (
            <Pane
              text="Opens a new pen on CodePen in your browser, with your sketch, style and data filled in. It starts from your current seed and settings."
              note="Nothing is saved on CodePen until you save the pen there."
              action={
                <Button variant="primary" disabled={busy} onClick={() => run(exportCodePen)}>
                  Open in CodePen
                </Button>
              }
            />
          )}
          {error && (
            <p className="export-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>
    </Dialog>
  );
}

type RunFn = (task: () => Promise<ExportResult | void>, opts?: { close?: boolean; reveal?: boolean }) => Promise<void>;

interface PaneProps {
  text: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
  action: ReactNode;
}

function Pane({ text, note, children, action }: PaneProps) {
  return (
    <>
      <p className="export-text">{text}</p>
      {children}
      {note && <p className="export-note">{note}</p>}
      <div className="dialog-actions export-actions">{action}</div>
    </>
  );
}

interface PngPaneProps {
  busy: boolean;
  run: RunFn;
}

function PngPane({ busy, run }: PngPaneProps) {
  const [scale, setScale] = useState("4");
  const width = useStore((s) => s.runtime.width);
  const height = useStore((s) => s.runtime.height);
  const n = Number(scale);
  return (
    <Pane
      text="Saves the frame you see now, at a higher resolution if you like."
      action={
        <Button variant="primary" disabled={busy} onClick={() => run(() => exportPng(n))}>
          {busy ? "Rendering…" : "Save PNG"}
        </Button>
      }
    >
      <div className="export-field">
        <span className="export-label">Size</span>
        <Segmented
          label="Size"
          value={scale}
          onChange={setScale}
          options={[
            { value: "1", label: "1×" },
            { value: "2", label: "2×" },
            { value: "4", label: "4×" },
          ]}
        />
        {width > 0 && (
          <span className="export-dims mono">
            {width * n} × {height * n} px
          </span>
        )}
      </div>
    </Pane>
  );
}

interface SvgPaneProps {
  busy: boolean;
  run: RunFn;
}

function SvgPane({ busy, run }: SvgPaneProps) {
  const sketchJs = useStore((s) => s.current?.files["sketch.js"] || "");
  const pixels = usesPixelFeatures(sketchJs);
  return (
    <Pane
      text="Redraws this frame as vector paths, for pen plotters, laser cutters and apps like Inkscape or Illustrator. Shapes, lines and text come through; colors stay as they are."
      note={
        pixels
          ? "This sketch seems to use pixel effects, such as pixels, filter(), images or WebGL. SVG only holds shapes, so those parts will be missing or look different."
          : "SVG only holds shapes. Pixel effects, such as filter(), images or WebGL, won't come through."
      }
      action={
        <Button variant="primary" disabled={busy} onClick={() => run(exportSvg)}>
          {busy ? "Drawing…" : "Save SVG"}
        </Button>
      }
    />
  );
}

interface VideoPaneProps {
  busy: boolean;
  run: RunFn;
  jobRef: React.RefObject<VideoJob | null>;
}

const FFMPEG_INSTALL = (() => {
  if (isMac) return { command: "brew install ffmpeg", where: "Terminal" };
  if (isWindows) return { command: "winget install ffmpeg", where: "PowerShell" };
  return { command: "sudo apt install ffmpeg", where: "a terminal" };
})();

function VideoPane({ busy, run, jobRef }: VideoPaneProps) {
  const loopSeconds = useStore((s) => s.runtime.loopSeconds);
  const width = useStore((s) => s.runtime.width);
  const height = useStore((s) => s.runtime.height);
  const [kind, setKind] = useState<VideoFormat>("mp4");
  const [seconds, setSeconds] = useState(() => String(getState().runtime.loopSeconds || 5));
  const [fps, setFps] = useState("30");
  const [scale, setScale] = useState("1");
  const [ffmpeg, setFfmpeg] = useState<string | null | undefined>(undefined);
  const [progress, setProgress] = useState<[number, number] | null>(null);

  function checkFfmpeg() {
    setFfmpeg(undefined);
    findFfmpeg()
      .then(setFfmpeg)
      .catch(() => setFfmpeg(null));
  }

  useEffect(checkFfmpeg, []);

  const effectiveFps = kind === "gif" ? 30 : Number(fps);
  const secs = Math.min(600, Math.max(0.1, Number(seconds) || 0));
  const frames = Math.max(1, Math.round(secs * effectiveFps));
  const n = Number(scale);
  const needsFfmpeg = kind !== "png-sequence";
  const missing = needsFfmpeg && ffmpeg === null;

  function start() {
    const job: VideoJob = { cancelled: false, onProgress: (done, total) => setProgress([done, total]) };
    jobRef.current = job;
    setProgress([0, frames]);
    run(() => exportVideo({ format: kind, seconds: secs, fps: effectiveFps, scale: n }, job), {
      reveal: kind === "png-sequence",
    }).finally(() => {
      jobRef.current = null;
      setProgress(null);
    });
  }

  if (!inTauri) {
    return <Pane text="Video export needs the Tendril desktop app." action={null} />;
  }

  if (progress) {
    const pct = (progress[0] / progress[1]) * 100;
    return (
      <div className="export-progress">
        <p className="export-text">Rendering frame by frame, so every frame comes out smooth.</p>
        <div className="export-bar" role="progressbar" aria-label="Export progress" aria-valuemin={0} aria-valuemax={progress[1]} aria-valuenow={progress[0]}>
          <div className="export-bar-fill" style={{ width: `${pct.toFixed(2)}%` }} />
        </div>
        <div className="export-progress-row">
          <span className="mono dim">
            Frame {progress[0]} of {progress[1]}
          </span>
          <Button
            onClick={() => {
              if (jobRef.current) jobRef.current.cancelled = true;
            }}
          >
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Pane
      text={
        loopSeconds
          ? "Renders the animation offline, frame by frame. The length starts at one full loop, so the video repeats seamlessly."
          : "Renders the animation offline, frame by frame, so it plays smoothly even if the sketch is slow."
      }
      action={
        <Button variant="primary" disabled={busy || missing || (needsFfmpeg && ffmpeg === undefined)} onClick={start}>
          {kind === "png-sequence" ? "Choose a folder…" : "Export video"}
        </Button>
      }
    >
      <div className="export-fields">
        <div className="export-field">
          <span className="export-label">Format</span>
          <Segmented
            label="Format"
            value={kind}
            onChange={setKind}
            options={[
              { value: "mp4", label: "MP4" },
              { value: "webm", label: "WebM" },
              { value: "gif", label: "GIF" },
              { value: "png-sequence", label: "PNG frames" },
            ]}
          />
        </div>
        <label className="export-field">
          <span className="export-label">Length</span>
          <input
            className="text-input export-seconds mono"
            type="number"
            min={0.1}
            max={600}
            step={0.1}
            value={seconds}
            onChange={(e) => setSeconds(e.target.value)}
          />
          <span className="dim">seconds</span>
        </label>
        <div className="export-field">
          <span className="export-label">Frame rate</span>
          {kind === "gif" ? (
            <span className="dim">GIFs play at 30 fps.</span>
          ) : (
            <Segmented
              label="Frame rate"
              value={fps}
              onChange={setFps}
              options={[
                { value: "30", label: "30 fps" },
                { value: "60", label: "60 fps" },
              ]}
            />
          )}
        </div>
        <div className="export-field">
          <span className="export-label">Size</span>
          <Segmented
            label="Size"
            value={scale}
            onChange={setScale}
            options={[
              { value: "1", label: "1×" },
              { value: "2", label: "2×" },
            ]}
          />
        </div>
        <p className="export-dims mono">
          {width > 0 ? `${width * n} × ${height * n} px · ${frames} frames` : `${frames} frames`}
        </p>
      </div>
      {missing && (
        <div className="export-ffmpeg">
          <p>
            MP4, WebM and GIF need ffmpeg, a free video tool. To install it, run this in {FFMPEG_INSTALL.where}, then check again:
          </p>
          <code className="export-command">{FFMPEG_INSTALL.command}</code>
          <p className="dim">PNG frames, PNG and SVG work without it.</p>
          <div>
            <Button onClick={checkFfmpeg}>Check again</Button>
          </div>
        </div>
      )}
    </Pane>
  );
}

export default ExportDialog;
