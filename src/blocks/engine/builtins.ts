import { Order, type CodeGenerator, type GenFn } from "./codegen";
import { defineBlocks, defineSpec, type Part } from "./spec";

const number = (name: string) => ({ type: "input_value", name, check: "Number" });
const bool = (name: string) => ({ type: "input_value", name, check: "Boolean" });
const MATH = "math_blocks";
const LOGIC = "logic_blocks";
const VARS = "variable_blocks";

/** The general-purpose number, logic and variable blocks. */
export function defineBuiltins() {
  defineBlocks([
    { type: "math_number", message0: "%1", args0: [{ type: "field_number", name: "NUM", value: 0 }], output: "Number", style: MATH },
    {
      type: "math_arithmetic",
      message0: "%1 %2 %3",
      args0: [
        number("A"),
        {
          type: "field_dropdown",
          name: "OP",
          options: [
            ["+", "ADD"],
            ["−", "MINUS"],
            ["×", "MULTIPLY"],
            ["÷", "DIVIDE"],
            ["^", "POWER"],
          ],
        },
        number("B"),
      ],
      output: "Number",
      style: MATH,
    },
    {
      type: "math_single",
      message0: "%1 %2",
      args0: [
        {
          type: "field_dropdown",
          name: "OP",
          options: [
            ["square root", "ROOT"],
            ["absolute", "ABS"],
            ["-", "NEG"],
            ["ln", "LN"],
            ["log10", "LOG10"],
            ["e^", "EXP"],
            ["10^", "POW10"],
          ],
        },
        number("NUM"),
      ],
      output: "Number",
      style: MATH,
    },
    {
      type: "math_trig",
      message0: "%1 %2",
      args0: [
        {
          type: "field_dropdown",
          name: "OP",
          options: [
            ["sin", "SIN"],
            ["cos", "COS"],
            ["tan", "TAN"],
            ["asin", "ASIN"],
            ["acos", "ACOS"],
            ["atan", "ATAN"],
          ],
        },
        number("NUM"),
      ],
      output: "Number",
      style: MATH,
    },
    {
      type: "math_round",
      message0: "%1 %2",
      args0: [
        {
          type: "field_dropdown",
          name: "OP",
          options: [
            ["round", "ROUND"],
            ["round up", "ROUNDUP"],
            ["round down", "ROUNDDOWN"],
          ],
        },
        number("NUM"),
      ],
      output: "Number",
      style: MATH,
    },
    { type: "math_modulo", message0: "remainder of %1 ÷ %2", args0: [number("DIVIDEND"), number("DIVISOR")], output: "Number", style: MATH },
    {
      type: "math_constrain",
      message0: "constrain %1 low %2 high %3",
      args0: [number("VALUE"), number("LOW"), number("HIGH")],
      output: "Number",
      style: MATH,
    },
    {
      type: "math_change",
      message0: "change %1 by %2",
      args0: [{ type: "field_variable", name: "VAR", variable: "item" }, number("DELTA")],
      previousStatement: null,
      nextStatement: null,
      style: VARS,
    },
    {
      type: "logic_compare",
      message0: "%1 %2 %3",
      args0: [
        { type: "input_value", name: "A" },
        {
          type: "field_dropdown",
          name: "OP",
          options: [
            ["=", "EQ"],
            ["≠", "NEQ"],
            ["<", "LT"],
            ["≤", "LTE"],
            [">", "GT"],
            ["≥", "GTE"],
          ],
        },
        { type: "input_value", name: "B" },
      ],
      output: "Boolean",
      style: LOGIC,
    },
    {
      type: "logic_operation",
      message0: "%1 %2 %3",
      args0: [
        bool("A"),
        {
          type: "field_dropdown",
          name: "OP",
          options: [
            ["and", "AND"],
            ["or", "OR"],
          ],
        },
        bool("B"),
      ],
      output: "Boolean",
      style: LOGIC,
    },
    { type: "logic_negate", message0: "not %1", args0: [bool("BOOL")], output: "Boolean", style: LOGIC },
    {
      type: "logic_boolean",
      message0: "%1",
      args0: [
        {
          type: "field_dropdown",
          name: "BOOL",
          options: [
            ["true", "TRUE"],
            ["false", "FALSE"],
          ],
        },
      ],
      output: "Boolean",
      style: LOGIC,
    },
    { type: "variables_get", message0: "%1", args0: [{ type: "field_variable", name: "VAR", variable: "item" }], output: null, style: VARS },
    {
      type: "variables_set",
      message0: "set %1 to %2",
      args0: [{ type: "field_variable", name: "VAR", variable: "item" }, { type: "input_value", name: "VALUE" }],
      previousStatement: null,
      nextStatement: null,
      style: VARS,
    },
  ]);

  defineSpec({
    type: "controls_if",
    category: "math",
    rows: [],
    previous: true,
    next: true,
    defaultExtra: () => ({}),
    rowsFor: (extra) => {
      const count = Number(extra.elseIfCount ?? 0) || 0;
      const rows: Part[][] = [
        [
          { kind: "label", text: "if" },
          { kind: "value", name: "IF0", check: ["Boolean"] },
        ],
        [{ kind: "statement", name: "DO0" }],
      ];
      for (let i = 1; i <= count; i++) {
        rows.push([
          { kind: "label", text: "else if" },
          { kind: "value", name: `IF${i}`, check: ["Boolean"] },
        ]);
        rows.push([{ kind: "statement", name: `DO${i}` }]);
      }
      if (extra.hasElse) rows.push([{ kind: "label", text: "else" }], [{ kind: "statement", name: "ELSE" }]);
      return rows;
    },
  });
}

type G = CodeGenerator;

const arithmetic: Record<string, [string | null, number]> = {
  ADD: [" + ", Order.ADDITION],
  MINUS: [" - ", Order.SUBTRACTION],
  MULTIPLY: [" * ", Order.MULTIPLICATION],
  DIVIDE: [" / ", Order.DIVISION],
  POWER: [null, Order.NONE],
};

const single: GenFn<G> = (b, g) => {
  const op = String(b.getFieldValue("OP"));
  if (op === "NEG") {
    let arg = g.valueToCode(b, "NUM", Order.UNARY_NEGATION) || "0";
    if (arg[0] === "-") arg = ` ${arg}`;
    return [`-${arg}`, Order.UNARY_NEGATION];
  }
  const arg = op === "SIN" || op === "COS" || op === "TAN" ? g.valueToCode(b, "NUM", Order.DIVISION) || "0" : g.valueToCode(b, "NUM", Order.NONE) || "0";
  const call: Record<string, string> = {
    ABS: `abs(${arg})`,
    ROOT: `sqrt(${arg})`,
    LN: `Math.log(${arg})`,
    EXP: `Math.exp(${arg})`,
    POW10: `Math.pow(10,${arg})`,
    ROUND: `Math.round(${arg})`,
    ROUNDUP: `Math.ceil(${arg})`,
    ROUNDDOWN: `Math.floor(${arg})`,
    SIN: `Math.sin(${arg} / 180 * Math.PI)`,
    COS: `Math.cos(${arg} / 180 * Math.PI)`,
    TAN: `Math.tan(${arg} / 180 * Math.PI)`,
  };
  if (call[op]) return [call[op], Order.FUNCTION_CALL];
  const div: Record<string, string> = {
    LOG10: `Math.log(${arg}) / Math.log(10)`,
    ASIN: `Math.asin(${arg}) / Math.PI * 180`,
    ACOS: `Math.acos(${arg}) / Math.PI * 180`,
    ATAN: `Math.atan(${arg}) / Math.PI * 180`,
  };
  if (div[op]) return [div[op], Order.DIVISION];
  throw new Error(`Unknown math operator: ${op}`);
};

/** JavaScript for the general-purpose blocks, matching what Blockly generated except where p5 has the function. */
export const builtinGenerators: Record<string, GenFn<G>> = {
  controls_if: (b, g) => {
    let n = 0;
    let code = "";
    do {
      const cond = g.valueToCode(b, `IF${n}`, Order.NONE) || "false";
      const body = g.statementToCode(b, `DO${n}`);
      code += `${n > 0 ? " else " : ""}if (${cond}) {\n${body}}`;
      n++;
    } while (b.getInput(`IF${n}`));
    if (b.getInput("ELSE")) code += ` else {\n${g.statementToCode(b, "ELSE")}}`;
    return `${code}\n`;
  },
  logic_compare: (b, g) => {
    const op = ({ EQ: "==", NEQ: "!=", LT: "<", LTE: "<=", GT: ">", GTE: ">=" } as Record<string, string>)[String(b.getFieldValue("OP"))];
    const order = op === "==" || op === "!=" ? Order.EQUALITY : Order.RELATIONAL;
    const a = g.valueToCode(b, "A", order) || "0";
    const c = g.valueToCode(b, "B", order) || "0";
    return [`${a} ${op} ${c}`, order];
  },
  logic_operation: (b, g) => {
    const op = b.getFieldValue("OP") === "AND" ? "&&" : "||";
    const order = op === "&&" ? Order.LOGICAL_AND : Order.LOGICAL_OR;
    let a = g.valueToCode(b, "A", order);
    let c = g.valueToCode(b, "B", order);
    if (!a && !c) a = c = "false";
    else {
      const dflt = op === "&&" ? "true" : "false";
      a ||= dflt;
      c ||= dflt;
    }
    return [`${a} ${op} ${c}`, order];
  },
  logic_negate: (b, g) => [`!${g.valueToCode(b, "BOOL", Order.LOGICAL_NOT) || "true"}`, Order.LOGICAL_NOT],
  logic_boolean: (b) => [b.getFieldValue("BOOL") === "TRUE" ? "true" : "false", Order.ATOMIC],
  math_number: (b) => {
    const n = Number(b.getFieldValue("NUM"));
    return [String(n), n >= 0 ? Order.ATOMIC : Order.UNARY_NEGATION];
  },
  math_arithmetic: (b, g) => {
    const [op, order] = arithmetic[String(b.getFieldValue("OP"))];
    const a = g.valueToCode(b, "A", order) || "0";
    const c = g.valueToCode(b, "B", order) || "0";
    return op ? [a + op + c, order] : [`Math.pow(${a}, ${c})`, Order.FUNCTION_CALL];
  },
  math_single: single,
  math_round: single,
  math_trig: single,
  math_modulo: (b, g) => {
    const a = g.valueToCode(b, "DIVIDEND", Order.MODULUS) || "0";
    const c = g.valueToCode(b, "DIVISOR", Order.MODULUS) || "0";
    return [`${a} % ${c}`, Order.MODULUS];
  },
  math_constrain: (b, g) => {
    const v = g.valueToCode(b, "VALUE", Order.NONE) || "0";
    const lo = g.valueToCode(b, "LOW", Order.NONE) || "0";
    const hi = g.valueToCode(b, "HIGH", Order.NONE) || "Infinity";
    return [`constrain(${v}, ${lo}, ${hi})`, Order.FUNCTION_CALL];
  },
  math_change: (b, g) => {
    const d = g.valueToCode(b, "DELTA", Order.ADDITION) || "0";
    const v = g.getVariableName(String(b.getFieldValue("VAR")));
    return `${v} = (typeof ${v} === 'number' ? ${v} : 0) + ${d};\n`;
  },
  variables_get: (b, g) => [g.getVariableName(String(b.getFieldValue("VAR"))), Order.ATOMIC],
  variables_set: (b, g) => {
    const v = g.valueToCode(b, "VALUE", Order.ASSIGNMENT) || "0";
    return `${g.getVariableName(String(b.getFieldValue("VAR")))} = ${v};\n`;
  },
};
