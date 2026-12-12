import { registerCommands, type Command } from "../app/commands";
import { actions, getState } from "../state/store";
import { blockCatalog } from "./registry";
import { addBlockOfType, canCleanUp, CLEAN_UP_SHORTCUT, cleanUpBlocks, getBlocksUi, setBlocksUi, withWorkspace } from "./workspace";

function addBlock(type: string) {
  if (getState().view !== "blocks") actions.setView("blocks");
  withWorkspace((ws) => addBlockOfType(ws, type));
}

registerCommands("blocks", () => {
  if (!getState().current) return [];
  const { openPanel, showInfo } = getBlocksUi();
  const cmds: Command[] = [
    {
      id: "blocks-toggle-code",
      title: openPanel === "code" ? "Hide code" : "Show code",
      group: "Blocks",
      keywords: "javascript source sketch.js edit teaching",
      run: () => {
        setBlocksUi({ openPanel: openPanel === "code" ? null : "code" });
        if (getState().view !== "blocks") actions.setView("blocks");
      },
    },
    {
      id: "blocks-toggle-info",
      title: showInfo ? "Hide block info" : "Show block info",
      group: "Blocks",
      keywords: "help hint tips card reference",
      run: () => {
        setBlocksUi({ showInfo: !showInfo });
        if (!showInfo && getState().view !== "blocks") actions.setView("blocks");
      },
    },
  ];
  if (canCleanUp()) {
    cmds.push({ id: "blocks-clean-up", title: "Clean up blocks", group: "Blocks", shortcut: CLEAN_UP_SHORTCUT, keywords: "tidy arrange align layout", run: cleanUpBlocks });
  }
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
