import { Order } from "../generator";
import { styleFor } from "../theme";
import { canvasValue, entry, num, numberInput, type BlockModule } from "./shared";

/** Blockly's built-in number and logic blocks, with p5-flavored code, and p5's own. */
export const mathModule: BlockModule = {
  key: "math",
  name: "Numbers",
  blocks: [
    {
      type: "math_distance",
      message0: "distance from x %1 y %2 to x %3 y %4",
      args0: ["X1", "Y1", "X2", "Y2"].map(numberInput),
      inputsInline: true,
      output: "Number",
      style: styleFor("math"),
    },
    {
      type: "math_around",
      message0: "%1 around %2 at angle %3 distance %4",
      args0: [
        {
          type: "field_dropdown",
          name: "AXIS",
          options: [
            ["x", "X"],
            ["y", "Y"],
          ],
        },
        numberInput("CENTER"),
        numberInput("ANGLE"),
        numberInput("DISTANCE"),
      ],
      inputsInline: true,
      output: "Number",
      style: styleFor("math"),
    },
  ],
  generators: {
    math_trig: (b, g) => {
      const fn = String(b.getFieldValue("OP")).toLowerCase();
      const value = g.value(b, "NUM");
      if (!fn.startsWith("a")) return [`${fn}(${g.angle(value)})`, Order.FUNCTION_CALL];
      return [g.degrees ? `${fn}(${value})` : `degrees(${fn}(${value}))`, Order.FUNCTION_CALL];
    },
    math_distance: (b, g) => [`dist(${["X1", "Y1", "X2", "Y2"].map((name) => g.value(b, name)).join(", ")})`, Order.FUNCTION_CALL],
    math_around: (b, g) => {
      const fn = b.getFieldValue("AXIS") === "Y" ? "sin" : "cos";
      const center = g.value(b, "CENTER", Order.ADDITION);
      const distance = g.value(b, "DISTANCE", Order.MULTIPLICATION);
      return [`${center} + ${fn}(${g.angle(g.value(b, "ANGLE"))}) * ${distance}`, Order.ADDITION];
    },
    math_change: (b, g) => {
      const v = g.varName(b, "VAR");
      g.assignedVars.add(b.getFieldValue("VAR"));
      return `${v} += ${g.value(b, "DELTA", Order.ASSIGNMENT, "1")};\n`;
    },
    variables_set: (b, g) => {
      g.assignedVars.add(b.getFieldValue("VAR"));
      return `${g.varName(b, "VAR")} = ${g.value(b, "VALUE", Order.ASSIGNMENT)};\n`;
    },
  },
  toolbox: [
    entry("math_number", undefined, { NUM: 10 }),
    entry("math_arithmetic", { A: num(1), B: num(1) }),
    entry("math_modulo", { DIVIDEND: num(7), DIVISOR: num(2) }),
    entry("math_round", { NUM: num(3.6) }),
    entry("math_single", { NUM: num(9) }),
    entry("math_constrain", { VALUE: num(50), LOW: num(0), HIGH: num(100) }),
    entry("math_distance", { X1: num(0), Y1: num(0), X2: canvasValue("cx"), Y2: canvasValue("cy") }),
    entry("math_trig", { NUM: num(45) }),
    entry("math_around", { CENTER: canvasValue("cx"), ANGLE: num(45), DISTANCE: num(200) }),
    entry("controls_if"),
    entry("logic_compare", { A: num(1), B: num(2) }),
    entry("logic_operation"),
    entry("logic_negate"),
    entry("logic_boolean"),
  ],
};
