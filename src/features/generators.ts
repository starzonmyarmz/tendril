import { registerCommands, type Command } from "../app/commands";
import { actions, getState } from "../state/store";
import { canMutate, mutateCurrent } from "../generators/mutate";
import { usesRandomness } from "../lib/usesRandomness";

registerCommands("generators", () => {
  const s = getState();
  if (!s.current) return [];
  const mutable = canMutate(s.schema, s.current.meta.params);
  const cmds: Command[] = [];
  if (mutable) {
    cmds.push({ id: "gen-mutate", title: "Mutate", group: "Variations", keywords: "nudge vary tweak random knobs generators", run: () => mutateCurrent(false) });
  }
  if (mutable || usesRandomness(s.current.files["sketch.js"])) {
    cmds.push({ id: "gen-wild", title: "Wild mutate", group: "Variations", keywords: "big random jump vary seed generators", run: () => mutateCurrent(true) });
  }
  for (const [key, spec] of Object.entries(s.schema)) {
    if (spec.type !== "range" && spec.type !== "int") continue;
    cmds.push({
      id: `animate-${key}`,
      title: `Animate ${spec.label}…`,
      group: "Variations",
      keywords: `animation keyframes oscillate ${key}`,
      run: () => actions.openDialog("animate", { knob: key }),
    });
  }
  return cmds;
});
