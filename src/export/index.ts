import { registerCommands } from "../app/commands";
import { registerDialog } from "../app/registry";
import { actions, errorMessage, getState, toast } from "../state/store";
import ExportDialog, { type ExportFormat } from "./ExportDialog";
import { exportCodePen, exportFolder, exportSingleHtml, revealLabel, revealPath, revealSketch } from "./exporters";
import { listEditors, openInEditor } from "./editors";
import "./watch";

registerDialog("export", ExportDialog);

function openExport(format: ExportFormat) {
  actions.openDialog("export", { format });
}

async function attempt(task: () => Promise<unknown>) {
  try {
    await task();
  } catch (e) {
    toast(errorMessage(e), "error");
  }
}

listEditors().then((editors) =>
  registerCommands("editors", () =>
    getState().current
      ? editors.map((e) => ({
          id: `sketch.editor.${e.id}`,
          title: `Open in ${e.name}`,
          group: "Sketch",
          keywords: "editor code edit folder",
          run: () => openInEditor(e),
        }))
      : [],
  ),
);

export function revealCurrentSketch() {
  return attempt(revealSketch);
}

registerCommands("export", () => {
  if (!getState().current) return [];
  const group = "Export";
  return [
    { id: "export.png", title: "Export PNG", group, keywords: "image picture save render print", run: () => openExport("png") },
    { id: "export.svg", title: "Export SVG", group, keywords: "vector plotter pen plot", run: () => openExport("svg") },
    { id: "export.video", title: "Export video", group, keywords: "mp4 webm gif movie animation frames", run: () => openExport("video") },
    {
      id: "export.codepen",
      title: "Export to CodePen",
      group,
      keywords: "share web pen",
      run: () => attempt(exportCodePen),
    },
    {
      id: "export.folder",
      title: "Export folder",
      group,
      keywords: "web p5 project index html standalone",
      run: () =>
        attempt(async () => {
          const res = await exportFolder();
          if (res && "path" in res) {
            toast("Exported the sketch folder.");
            await revealPath(res.path);
          }
        }),
    },
    {
      id: "export.html",
      title: "Export single HTML file",
      group,
      keywords: "web page offline share standalone",
      run: () =>
        attempt(async () => {
          const res = await exportSingleHtml();
          if (res) toast("Saved the HTML file.");
        }),
    },
    { id: "sketch.reveal", title: revealLabel(), group: "Sketch", keywords: "folder files open show", run: revealCurrentSketch },
  ];
});
