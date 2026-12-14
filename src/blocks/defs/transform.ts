import type { Block } from "../engine/model";
import { Order } from "../generator";
import { styleFor } from "../theme";
import { doInput, entry, num, numberInput, statement, type BlockModule } from "./shared";

const style = styleFor("transform");

/** Block types whose output changes with the random number sequence. */
export const RANDOM_TYPES = new Set(["random_between", "random_int", "random_pick", "random_chance", "color_random_from_palette", "repeat_split"]);

function usesRandomInside(block: Block) {
  const first = block.getInputTargetBlock("DO");
  if (!first) return false;
  return first.getDescendants(false).some((d) => RANDOM_TYPES.has(d.type));
}

export const transformModule: BlockModule = {
  key: "transform",
  name: "Move and turn",
  blocks: [
    { type: "transform_move", message0: "move by x %1 y %2", args0: [numberInput("X"), numberInput("Y")], inputsInline: true, ...statement, style },
    { type: "transform_rotate", message0: "turn by %1 degrees", args0: [numberInput("ANGLE")], inputsInline: true, ...statement, style },
    { type: "transform_scale", message0: "scale by %1", args0: [numberInput("S")], inputsInline: true, ...statement, style },
    {
      type: "transform_mirror",
      message0: "mirror %1",
      args0: [
        {
          type: "field_dropdown",
          name: "AXIS",
          options: [
            ["left and right", "x"],
            ["top and bottom", "y"],
            ["four ways", "xy"],
          ],
        },
      ],
      message1: "%1",
      args1: [doInput()],
      ...statement,
      style,
    },
    { type: "transform_saved", message0: "with saved position", message1: "%1", args1: [doInput()], ...statement, style },
  ],
  generators: {
    transform_move: (b, g) => `translate(${g.value(b, "X")}, ${g.value(b, "Y")});\n`,
    transform_rotate: (b, g) => `rotate(${g.angle(g.value(b, "ANGLE"))});\n`,
    transform_scale: (b, g) => `scale(${g.value(b, "S", Order.NONE, "1")});\n`,
    transform_saved: (b, g) => `push();\n${g.body(b)}pop();\n`,
    transform_mirror: (b, g) => {
      const axis = b.getFieldValue("AXIS") as "x" | "y" | "xy";
      const seeded = usesRandomInside(b);
      const seedVar = seeded ? g.distinct("mirrorSeed") : "";
      const fx = axis === "y" ? "1" : g.distinct("flipX");
      const fy = axis === "x" ? "1" : g.distinct("flipY");
      const inner =
        (seeded ? `randomSeed(${seedVar});\n` : "") +
        `push();\ntranslate(width / 2, height / 2);\nscale(${fx}, ${fy});\ntranslate(-width / 2, -height / 2);\n` +
        g.body(b).replace(/^ {2}/gm, "") +
        "pop();\n";
      const pre = seeded ? `const ${seedVar} = random(100000);\n` : "";
      if (axis === "xy") {
        return `${pre}for (const ${fx} of [1, -1]) {\n${g.indent(`for (const ${fy} of [1, -1]) {\n${g.indent(inner)}}\n`)}}\n`;
      }
      const flip = axis === "x" ? fx : fy;
      return `${pre}for (const ${flip} of [1, -1]) {\n${g.indent(inner)}}\n`;
    },
  },
  toolbox: [
    entry("transform_saved"),
    entry("transform_move", { X: num(100), Y: num(0) }),
    entry("transform_rotate", { ANGLE: num(45) }),
    entry("transform_scale", { S: num(0.5) }),
    entry("transform_mirror"),
  ],
};
