import { Order } from "../generator";
import { entry, num, type BlockModule } from "./shared";

/** Blockly's built-in number and logic blocks, with p5-flavored code. */
export const mathModule: BlockModule = {
  key: "math",
  name: "Numbers",
  blocks: [],
  generators: {
    math_trig: (b, g) => {
      const fn = String(b.getFieldValue("OP")).toLowerCase();
      return [`${fn}(${g.value(b, "NUM")})`, Order.FUNCTION_CALL];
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
    entry("math_trig", { NUM: num(45) }),
    entry("logic_compare", { A: num(1), B: num(2) }),
    entry("logic_operation"),
    entry("logic_negate"),
    entry("logic_boolean"),
  ],
};
