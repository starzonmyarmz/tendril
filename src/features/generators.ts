import { registerCommands, type Command } from "../app/commands";
import { actions, getState } from "../state/store";
import { keepAsPreset, mutateCurrent } from "../generators/mutate";

registerCommands("generators", () => {
  const s = getState();
  if (!s.current) return [];
  const cmds: Command[] = [
    { id: "gen-mutate", title: "Mutate", group: "Variations", keywords: "nudge vary tweak random parameters generators", run: () => mutateCurrent(false) },
    { id: "gen-wild", title: "Wild mutate", group: "Variations", keywords: "big random jump vary seed generators", run: () => mutateCurrent(true) },
    { id: "gen-keep", title: "Save as preset", group: "Variations", keywords: "keep save favourite favorite", run: keepAsPreset },
  ];
  for (const [key, spec] of Object.entries(s.schema)) {
    if (spec.type !== "range" && spec.type !== "int") continue;
    cmds.push({
      id: `animate-${key}`,
      title: `Animate ${spec.label}…`,
      group: "Variations",
      keywords: `animation keyframes oscillate ${key}`,
      run: () => actions.openDialog("animate", { param: key }),
    });
  }
  return cmds;
});
