import { registerCommands, type Command } from "../app/commands";
import { registerDialog } from "../app/registry";
import { actions, getState, toast } from "../state/store";
import { DataDialog } from "./DataDialog";
import { chooseDataFile, setLoadedData, sketchData } from "./store";

registerDialog("data", DataDialog);

/** Opens the data dialog, starting from the open sketch's data when it has some. */
export function openDataDialog(step?: "suggest") {
  const fromSketch = sketchData();
  if (fromSketch) setLoadedData(fromSketch);
  actions.openDialog("data", step ? { step } : {});
}

registerCommands("data", () => {
  const cur = getState().current;
  const cmds: Command[] = [
    {
      id: "data-load",
      title: "Load data file…",
      group: "Data",
      keywords: "csv json tsv import bring your own spreadsheet",
      run: async () => {
        const data = await chooseDataFile();
        if (!data) return;
        setLoadedData(data);
        actions.openDialog("data");
      },
    },
    { id: "data-samples", title: "Try a sample dataset", group: "Data", keywords: "weather cities tree", run: () => actions.openDialog("data") },
    { id: "data-suggest", title: "Suggest sketches from data", group: "Data", keywords: "ideas visualize chart", run: () => openDataDialog("suggest") },
  ];
  if (cur) {
    cmds.push({
      id: "data-show",
      title: "Show data",
      group: "Data",
      keywords: "fields schema attached",
      run: () => {
        if (!cur.files["data.json"]) toast("This sketch has no data yet. Load a file or try a sample.");
        openDataDialog();
      },
    });
  }
  return cmds;
});
