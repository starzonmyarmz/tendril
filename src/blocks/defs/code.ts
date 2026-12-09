import * as Blockly from "blockly/core";
import { parseExpressionAt, type Expression } from "acorn";
import { Order } from "../generator";
import { styleFor } from "../theme";
import { doInput, statement, type BlockModule } from "./shared";

const style = styleFor("code");

const EXT = "tendril_code_text";
if (!Blockly.Extensions.isRegistered(EXT)) {
  Blockly.Extensions.register(EXT, function (this: Blockly.Block) {
    for (const input of this.inputList) for (const f of input.fieldRow) if (f instanceof Blockly.FieldTextInput) f.maxDisplayLength = 90;
  });
}
const extensions = [EXT];

const codeField = (name: string, text = "") => ({ type: "field_input", name, text, spellcheck: false });

const BINARY_ORDER: Record<string, number> = {
  "**": Order.EXPONENTIATION,
  "*": Order.MULTIPLICATION,
  "/": Order.DIVISION,
  "%": Order.MODULUS,
  "-": Order.SUBTRACTION,
  "+": Order.ADDITION,
  "<<": Order.BITWISE_SHIFT,
  ">>": Order.BITWISE_SHIFT,
  ">>>": Order.BITWISE_SHIFT,
  "<": Order.RELATIONAL,
  "<=": Order.RELATIONAL,
  ">": Order.RELATIONAL,
  ">=": Order.RELATIONAL,
  in: Order.IN,
  instanceof: Order.INSTANCEOF,
  "==": Order.EQUALITY,
  "!=": Order.EQUALITY,
  "===": Order.EQUALITY,
  "!==": Order.EQUALITY,
  "&": Order.BITWISE_AND,
  "^": Order.BITWISE_XOR,
  "|": Order.BITWISE_OR,
  "&&": Order.LOGICAL_AND,
  "||": Order.LOGICAL_OR,
  "??": Order.LOGICAL_OR,
};

/** The precedence of a raw expression, so the generator adds only the parentheses it needs. */
export function orderOf(code: string): number {
  let node: Expression;
  try {
    node = parseExpressionAt(code, 0, { ecmaVersion: "latest" });
    if (node.end !== code.trimEnd().length) return Order.NONE;
  } catch {
    return Order.NONE;
  }
  switch (node.type) {
    case "Identifier":
    case "Literal":
    case "ThisExpression":
    case "ArrayExpression":
    case "TemplateLiteral":
      return Order.ATOMIC;
    case "MemberExpression":
      return Order.MEMBER;
    case "CallExpression":
      return Order.FUNCTION_CALL;
    case "NewExpression":
      return Order.NEW;
    case "UpdateExpression":
      return Order.INCREMENT;
    case "UnaryExpression":
      return node.operator === "-" ? Order.UNARY_NEGATION : node.operator === "+" ? Order.UNARY_PLUS : Order.LOGICAL_NOT;
    case "BinaryExpression":
    case "LogicalExpression":
      return BINARY_ORDER[node.operator] ?? Order.NONE;
    case "ConditionalExpression":
      return Order.CONDITIONAL;
    case "AssignmentExpression":
    case "ArrowFunctionExpression":
      return Order.ASSIGNMENT;
    default:
      return Order.NONE;
  }
}

/**
 * Blocks that hold JavaScript as text. Reading sketch.js into blocks uses them for anything
 * no other block says, so every sketch can be shown as blocks without losing code.
 * The hats only make sense as top-level blocks; compileWorkspace lays them out (see compileProgram).
 */
export const codeModule: BlockModule = {
  key: "code",
  name: "Code",
  blocks: [
    { type: "code_function", message0: "%1", args0: [codeField("HEADER", "function name()")], message1: "%1", args1: [doInput()], extensions, style },
    { type: "code_global", message0: "top of the sketch", message1: "%1", args1: [doInput()], style },
    { type: "code_params", message0: "knobs", message1: "%1", args1: [doInput()], style },
    { type: "code_line", message0: "%1", args0: [codeField("CODE", "noLoop();")], ...statement, extensions, style },
    {
      type: "code_block",
      message0: "%1",
      args0: [codeField("HEADER", "if (true)")],
      message1: "%1",
      args1: [doInput()],
      ...statement,
      extensions,
      style,
    },
    { type: "code_value", message0: "%1", args0: [codeField("CODE", "0")], output: null, extensions, style },
  ],
  generators: {
    code_function: () => "",
    code_global: () => "",
    code_params: () => "",
    code_line: (b) => `${b.getFieldValue("CODE")}\n`,
    code_block: (b, g) => {
      const header = String(b.getFieldValue("HEADER")).trim();
      return `${header ? `${header} ` : ""}{\n${g.body(b)}}\n`;
    },
    code_value: (b) => {
      const code = String(b.getFieldValue("CODE"));
      return [code, orderOf(code)];
    },
  },
  toolbox: [
    { kind: "block", type: "code_line" },
    { kind: "block", type: "code_block" },
    { kind: "block", type: "code_value" },
    { kind: "block", type: "code_function" },
  ],
};
