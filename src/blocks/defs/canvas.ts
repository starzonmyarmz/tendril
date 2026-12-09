import { Order } from "../generator";
import { styleFor } from "../theme";
import { colorInput, doInput, entry, hex, statement, type BlockModule } from "./shared";

const style = styleFor("canvas");

export const canvasModule: BlockModule = {
  key: "canvas",
  name: "Canvas",
  blocks: [
    {
      type: "canvas_setup",
      message0: "at start",
      message1: "canvas %1 × %2 as %3",
      args1: [
        { type: "field_number", name: "W", value: 1080, min: 16, max: 8000, precision: 1 },
        { type: "field_number", name: "H", value: 1080, min: 16, max: 8000, precision: 1 },
        {
          type: "field_dropdown",
          name: "MODE",
          options: [
            ["a still image", "still"],
            ["an animation", "animated"],
          ],
        },
      ],
      message2: "%1",
      args2: [doInput()],
      style,
    },
    {
      type: "canvas_draw",
      message0: "draw",
      message1: "%1",
      args1: [doInput()],
      style,
    },
    { type: "canvas_background", message0: "background %1", args0: [colorInput("COLOR")], ...statement, style },
    {
      type: "canvas_loop_length",
      message0: "loop every %1 seconds",
      args0: [{ type: "field_number", name: "SECONDS", value: 6, min: 0.5, max: 600 }],
      ...statement,
      style,
    },
    {
      type: "canvas_value",
      message0: "%1",
      args0: [
        {
          type: "field_dropdown",
          name: "WHICH",
          options: [
            ["center x", "cx"],
            ["center y", "cy"],
            ["width", "width"],
            ["height", "height"],
          ],
        },
      ],
      output: "Number",
      style,
    },
  ],
  generators: {
    canvas_setup: () => "",
    canvas_draw: () => "",
    canvas_background: (b, g) => `background(${g.value(b, "COLOR", Order.NONE, '"#f4f2ee"')});\n`,
    canvas_loop_length: (b) => `loopLength(${Number(b.getFieldValue("SECONDS"))});\n`,
    canvas_value: (b) => {
      const which = b.getFieldValue("WHICH");
      if (which === "cx") return ["width / 2", Order.DIVISION];
      if (which === "cy") return ["height / 2", Order.DIVISION];
      return [which, Order.ATOMIC];
    },
  },
  toolbox: [
    entry("canvas_setup"),
    entry("canvas_draw"),
    entry("canvas_background", { COLOR: hex("#f4f2ee") }),
    entry("canvas_loop_length"),
    entry("canvas_value"),
    entry("canvas_value", undefined, { WHICH: "width" }),
  ],
};
