import type { FieldKind } from "../../data/schema";
import { Order } from "../generator";
import { styleFor } from "../theme";
import { doInput, entry, num, numberInput, statement, variable, varGet, type BlockModule } from "./shared";

const style = styleFor("data");

/** The range a new scale block scales from. */
export const DEFAULT_FROM = [0, 100] as const;

/** `row.field`, or `row["a field"]` when the name isn't a plain identifier. */
export function fieldAccess(row: string, field: string) {
  return /^[A-Za-z_$][\w$]*$/.test(field) ? `${row}.${field}` : `${row}[${JSON.stringify(field)}]`;
}

const column = (name: string, prefers: FieldKind[]) => ({ type: "field_column", name: "FIELD", column: name, prefers });

/** Blocks for loaded data (data.json, see `rows` in generator.ts). */
export const dataModule: BlockModule = {
  key: "data",
  name: "Data",
  blocks: [
    {
      type: "data_each_row",
      message0: "for each %1 in the data",
      args0: [variable("ROW", "row")],
      message1: "%1",
      args1: [doInput()],
      ...statement,
      style,
    },
    {
      type: "data_field",
      message0: "%1 of %2",
      args0: [column("value", ["number", "lat", "lon", "category", "date", "text", "boolean", "array", "object"]), { type: "input_value", name: "ROW" }],
      inputsInline: true,
      output: null,
      style,
    },
    {
      type: "data_map",
      message0: "scale %1 from %2 – %3 to %4 – %5",
      args0: [numberInput("V"), numberInput("A"), numberInput("B"), numberInput("C"), numberInput("D")],
      inputsInline: true,
      output: "Number",
      style,
    },
    { type: "data_count", message0: "number of rows", output: "Number", style },
    {
      type: "data_each_row_numbered",
      message0: "for each %1 number %2 in the data",
      args0: [variable("ROW", "row"), variable("I", "n")],
      message1: "%1",
      args1: [doInput()],
      tooltip: "Repeats once for every row, counting the rows from 0.",
      ...statement,
      style,
    },
    {
      type: "data_category",
      message0: "group number of %1 of %2",
      args0: [column("group", ["category", "boolean"]), { type: "input_value", name: "ROW" }],
      inputsInline: true,
      output: "Number",
      tooltip: "Turns a word like a city’s continent into a number: the first group is 0, the next 1, and so on.",
      style,
    },
    {
      type: "data_days",
      message0: "date %1 of %2 in days",
      args0: [column("date", ["date"]), { type: "input_value", name: "ROW" }],
      inputsInline: true,
      output: "Number",
      tooltip: "Turns a date into a number of days, so it can be mapped to a position.",
      style,
    },
    {
      type: "data_list_length",
      message0: "number of items in %1 of %2",
      args0: [column("items", ["array"]), { type: "input_value", name: "ROW" }],
      inputsInline: true,
      output: "Number",
      tooltip: "How many items a list in a row holds.",
      style,
    },
  ],
  generators: {
    data_each_row: (b, g) => `for (const ${g.loopVar(b, "ROW")} of ${g.rows()}) {\n${g.body(b)}}\n`,
    data_field: (b, g) => [fieldAccess(g.value(b, "ROW", Order.MEMBER, "{}"), b.getFieldValue("FIELD") || "value"), Order.MEMBER],
    data_map: (b, g) =>
      [`map(${g.value(b, "V")}, ${g.value(b, "A")}, ${g.value(b, "B", Order.NONE, "1")}, ${g.value(b, "C")}, ${g.value(b, "D", Order.NONE, "1")})`, Order.FUNCTION_CALL],
    data_count: (_b, g) => [`${g.rows()}.length`, Order.MEMBER],
    data_each_row_numbered: (b, g) => {
      const row = g.loopVar(b, "ROW");
      const i = g.loopVar(b, "I");
      const rows = g.rows();
      return `for (let ${i} = 0; ${i} < ${rows}.length; ${i}++) {\n${g.INDENT}const ${row} = ${rows}[${i}];\n${g.body(b)}}\n`;
    },
    data_category: (b, g) => {
      const fn = g.helper("groupNumber", [
        `function ${g.FUNCTION_NAME_PLACEHOLDER_}(field, value) {`,
        `  const groups = ${g.FUNCTION_NAME_PLACEHOLDER_}.cache[field] ||= [...new Set(${g.rows()}.map((r) => String(r[field])))];`,
        "  return max(0, groups.indexOf(String(value)));",
        "}",
        `${g.FUNCTION_NAME_PLACEHOLDER_}.cache = {};`,
      ]);
      const field = b.getFieldValue("FIELD") || "group";
      return [`${fn}(${JSON.stringify(field)}, ${fieldAccess(g.value(b, "ROW", Order.MEMBER, "{}"), field)})`, Order.FUNCTION_CALL];
    },
    data_days: (b, g) => {
      const fn = g.helper("days", [
        `function ${g.FUNCTION_NAME_PLACEHOLDER_}(date) {`,
        "  return Date.parse(date) / 86400000;",
        "}",
      ]);
      return [`${fn}(${fieldAccess(g.value(b, "ROW", Order.MEMBER, "{}"), b.getFieldValue("FIELD") || "date")})`, Order.FUNCTION_CALL];
    },
    data_list_length: (b, g) =>
      [`(${fieldAccess(g.value(b, "ROW", Order.MEMBER, "{}"), b.getFieldValue("FIELD") || "items")} || []).length`, Order.MEMBER],
  },
  toolbox: [
    entry("data_each_row"),
    entry("data_each_row_numbered"),
    entry("data_field", { ROW: varGet("row") }),
    entry("data_category", { ROW: varGet("row") }),
    entry("data_days", { ROW: varGet("row") }),
    entry("data_list_length", { ROW: varGet("row") }),
    entry("data_count"),
    entry("data_map", { V: num(50), A: num(DEFAULT_FROM[0]), B: num(DEFAULT_FROM[1]), C: num(0), D: num(1080) }),
  ],
};
