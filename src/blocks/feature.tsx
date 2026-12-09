import { registerCommands, type Command } from "../app/commands";
import { actions, getState } from "../state/store";
import { blockCatalog } from "./registry";
import { addBlockOfType, getBlocksUi, setBlocksUi, withWorkspace } from "./workspace";

function addBlock(type: string) {
  if (getState().view !== "blocks") actions.setView("blocks");
  withWorkspace((ws) => addBlockOfType(ws, type));
}

registerCommands("blocks", () => {
  if (!getState().current) return [];
  const showCode = getBlocksUi().showCode;
  const cmds: Command[] = [
    {
      id: "blocks-toggle-code",
      title: showCode ? "Hide generated code" : "Show generated code",
      group: "Blocks",
      keywords: "javascript source teaching",
      run: () => {
        setBlocksUi({ showCode: !showCode });
        if (getState().view !== "blocks") actions.setView("blocks");
      },
    },
  ];
  for (const b of blockCatalog()) {
    cmds.push({
      id: `blocks-add-${b.type}`,
      title: `Add block: ${b.label}`,
      group: "Blocks",
      keywords: `${b.categoryName} ${b.type.replace(/_/g, " ")}`,
      run: () => addBlock(b.type),
    });
  }
  return cmds;
});
