import { parse } from "acorn";
import { calleeOf, isNode, walk, type AnyNode } from "../blocks/ast";
import { editSavedBlocks } from "./savedBlocks";

const keyOf = (p: AnyNode) => {
  const key = p.key as AnyNode | undefined;
  return p.computed ? undefined : (key?.name ?? key?.value);
};

const propertyOf = (object: AnyNode, name: string) => (object.properties as AnyNode[]).filter((p) => keyOf(p) === name).at(-1)?.value;

/** The colors written for a palette knob in `knobs({ … })`. Null when they aren't a plain list of strings. */
function writtenColors(code: string, knob: string): AnyNode[] | null {
  let program: AnyNode;
  try {
    program = parse(code, { ecmaVersion: "latest" }) as unknown as AnyNode;
  } catch {
    return null;
  }
  let value: unknown;
  walk(program, (n) => {
    if (!["knobs", "params"].includes(calleeOf(n) ?? "")) return;
    const [schema] = n.arguments as AnyNode[];
    if (schema?.type === "ObjectExpression") value = propertyOf(schema, knob) ?? value;
  });
  if (isNode(value) && value.type === "ObjectExpression") value = propertyOf(value, "value");
  if (!isNode(value) || value.type !== "ArrayExpression") return null;
  const colors = value.elements as Array<AnyNode | null>;
  return colors.every((c) => c?.type === "Literal" && typeof c.value === "string") ? (colors as AnyNode[]) : null;
}

function rewritten(code: string, written: AnyNode[], colors: string[]) {
  return written.reduceRight((text, { start, end }, i) => {
    const quote = code[start];
    return text.slice(0, start) + quote + colors[i] + quote + text.slice(end);
  }, code);
}

const LINE_START = "knobs({";
const LINE_END = "\n})";

/** The sketch's files with `colors` as the palette knob's default, in sketch.js and blocks.json. Null when the code has no plain colors to change. */
export function withDefaultPalette(files: Record<string, string>, knob: string, colors: string[]): Record<string, string> | null {
  const code = files["sketch.js"] ?? "";
  const written = writtenColors(code, knob);
  if (written?.length !== colors.length) return null;
  const next = rewritten(code, written, colors);
  const blocks = editSavedBlocks(files["blocks.json"], code, next, (b) => {
    if (b.type === "knob_palette" && b.fields?.NAME === knob) {
      b.fields = { ...b.fields, ...Object.fromEntries(colors.map((c, i) => [`C${i + 1}`, c])) };
      return true;
    }
    if (b.type !== "knob_list") return false;
    let found = false;
    for (let entry = b.inputs?.DO?.block; entry; entry = entry.next?.block) {
      if (entry.type !== "code_line") continue;
      const line = LINE_START + String(entry.fields?.CODE) + LINE_END;
      const inLine = writtenColors(line, knob);
      if (inLine?.length !== colors.length) continue;
      entry.fields = { ...entry.fields, CODE: rewritten(line, inLine, colors).slice(LINE_START.length, -LINE_END.length) };
      found = true;
    }
    return found;
  });
  return { "sketch.js": next, ...(blocks && { "blocks.json": blocks }) };
}
