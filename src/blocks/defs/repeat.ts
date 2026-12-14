import type { Block } from "../engine/model";
import { fmt, isSimple, numberLiteral, Order, type TendrilGenerator } from "../generator";
import { styleFor } from "../theme";
import { doInput, entry, num, numberInput, statement, variable, type BlockModule } from "./shared";

const style = styleFor("repeat");

function hoist(g: TendrilGenerator, code: string, name: string): [string, string] {
  if (isSimple(code)) return [code, ""];
  const v = g.distinct(name);
  return [v, `const ${v} = ${code};\n`];
}

function percent(b: Block, g: TendrilGenerator, name: string, fallback: string) {
  const code = g.value(b, name, Order.DIVISION, fallback);
  const lit = numberLiteral(code);
  return lit == null ? `${code} / 100` : fmt(lit / 100);
}

export const repeatModule: BlockModule = {
  key: "repeat",
  name: "Repeat",
  blocks: [
    {
      type: "repeat_times",
      message0: "repeat %1 times, counting with %2",
      args0: [numberInput("TIMES"), variable("VAR", "i")],
      message1: "%1",
      args1: [doInput()],
      inputsInline: true,
      ...statement,
      style,
    },
    {
      type: "repeat_grid",
      message0: "grid of %1 columns and %2 rows",
      args0: [numberInput("COLS"), numberInput("ROWS")],
      message1: "each cell at %1 %2 size %3 number %4",
      args1: [variable("X", "x"), variable("Y", "y"), variable("SIZE", "cell"), variable("I", "i")],
      message2: "%1",
      args2: [doInput()],
      inputsInline: true,
      ...statement,
      style,
    },
    {
      type: "repeat_radial",
      message0: "around the center %1 times at distance %2",
      args0: [numberInput("COUNT"), numberInput("RADIUS")],
      message1: "each copy turned by %1 number %2",
      args1: [variable("ANGLE", "angle"), variable("I", "i")],
      message2: "%1",
      args2: [doInput()],
      inputsInline: true,
      ...statement,
      style,
    },
    {
      type: "repeat_split",
      message0: "split the canvas up to %1 times, chance %2 %",
      args0: [numberInput("DEPTH"), numberInput("CHANCE")],
      message1: "each piece at %1 %2 width %3 height %4",
      args1: [variable("X", "x"), variable("Y", "y"), variable("W", "w"), variable("H", "h")],
      message2: "%1",
      args2: [doInput()],
      inputsInline: true,
      ...statement,
      style,
    },
    {
      type: "repeat_tree",
      message0: "branching tree: trunk %1 levels %2 spread %3 degrees shrink %4",
      args0: [numberInput("TRUNK"), numberInput("LEVELS"), numberInput("SPREAD"), numberInput("SHRINK")],
      message1: "each branch is %1 long at level %2",
      args1: [variable("LEN", "len"), variable("LEVEL", "level")],
      message2: "%1",
      args2: [doInput()],
      inputsInline: true,
      ...statement,
      style,
    },
  ],
  generators: {
    repeat_times: (b, g) => {
      const i = g.loopVar(b, "VAR");
      const [times, pre] = hoist(g, g.value(b, "TIMES", Order.RELATIONAL, "10"), "times");
      return `${pre}for (let ${i} = 0; ${i} < ${times}; ${i}++) {\n${g.body(b)}}\n`;
    },
    repeat_grid: (b, g) => {
      const [cols, preC] = hoist(g, g.value(b, "COLS", Order.NONE, "8"), "cols");
      const [rows, preR] = hoist(g, g.value(b, "ROWS", Order.NONE, "8"), "rows");
      const row = g.distinct("row");
      const col = g.distinct("col");
      const lines: string[] = [];
      if (g.usesVar(b, "X")) lines.push(`let ${g.loopVar(b, "X")} = (${col} + 0.5) * (width / ${cols});`);
      if (g.usesVar(b, "Y")) lines.push(`let ${g.loopVar(b, "Y")} = (${row} + 0.5) * (height / ${rows});`);
      if (g.usesVar(b, "SIZE")) lines.push(`let ${g.loopVar(b, "SIZE")} = min(width / ${cols}, height / ${rows});`);
      if (g.usesVar(b, "I")) lines.push(`let ${g.loopVar(b, "I")} = ${row} * ${cols} + ${col};`);
      const inner = lines.map((l) => `${g.INDENT}${l}\n`).join("") + g.body(b);
      return `${preC}${preR}for (let ${row} = 0; ${row} < ${rows}; ${row}++) {\n${g.indent(`for (let ${col} = 0; ${col} < ${cols}; ${col}++) {\n${inner}}\n`)}}\n`;
    },
    repeat_radial: (b, g) => {
      const i = g.loopVar(b, "I");
      const [count, pre] = hoist(g, g.value(b, "COUNT", Order.NONE, "12"), "copies");
      const radius = g.value(b, "RADIUS", Order.NONE, "200");
      const angleLine = g.usesVar(b, "ANGLE") ? `let ${g.loopVar(b, "ANGLE")} = (360 * ${i}) / ${count};\n` : "";
      const angle = angleLine ? g.varName(b, "ANGLE") : `(360 * ${i}) / ${count}`;
      const inner = `${angleLine}push();\ntranslate(width / 2, height / 2);\nrotate(${g.angle(angle)});\ntranslate(${radius}, 0);\n` + g.body(b).replace(/^ {2}/gm, "") + "pop();\n";
      return `${pre}for (let ${i} = 0; ${i} < ${count}; ${i}++) {\n${g.indent(inner)}}\n`;
    },
    repeat_split: (b, g) => {
      g.usesRandom = true;
      const fn = g.distinct("split");
      const depth = g.distinct("depth");
      const [x, y, w, h] = ["X", "Y", "W", "H"].map((f) => g.loopVar(b, f));
      const chance = percent(b, g, "CHANCE", "75");
      const half = (a: string, sign: string, size: string) => `${a} ${sign} ${size} / 4`;
      const inner = [
        `if (${depth} > 0 && chance(${chance})) {`,
        `  if (${w} > ${h}) {`,
        `    ${fn}(${half(x, "-", w)}, ${y}, ${w} / 2, ${h}, ${depth} - 1);`,
        `    ${fn}(${half(x, "+", w)}, ${y}, ${w} / 2, ${h}, ${depth} - 1);`,
        "  } else {",
        `    ${fn}(${x}, ${half(y, "-", h)}, ${w}, ${h} / 2, ${depth} - 1);`,
        `    ${fn}(${x}, ${half(y, "+", h)}, ${w}, ${h} / 2, ${depth} - 1);`,
        "  }",
        "  return;",
        "}",
      ]
        .map((l) => `${g.INDENT}${l}\n`)
        .join("");
      const call = `${fn}(width / 2, height / 2, width, height, ${g.value(b, "DEPTH", Order.NONE, "5")});\n`;
      return `function ${fn}(${x}, ${y}, ${w}, ${h}, ${depth}) {\n${inner}${g.body(b)}}\n${call}`;
    },
    repeat_tree: (b, g) => {
      const fn = g.distinct("branch");
      const len = g.loopVar(b, "LEN");
      const level = g.loopVar(b, "LEVEL");
      const spread = g.value(b, "SPREAD", Order.NONE, "25");
      const shrink = g.value(b, "SHRINK", Order.MULTIPLICATION, "0.7");
      const neg = isSimple(spread) ? `-${spread}` : `-(${spread})`;
      const tail = [
        `line(0, 0, 0, -${len});`,
        `translate(0, -${len});`,
        `if (${level} > 1) {`,
        "  push();",
        `  rotate(${g.angle(spread)});`,
        `  ${fn}(${len} * ${shrink}, ${level} - 1);`,
        "  pop();",
        "  push();",
        `  rotate(${g.angle(neg)});`,
        `  ${fn}(${len} * ${shrink}, ${level} - 1);`,
        "  pop();",
        "}",
      ]
        .map((l) => `${g.INDENT}${l}\n`)
        .join("");
      const call = `push();\ntranslate(width / 2, height);\n${fn}(${g.value(b, "TRUNK", Order.NONE, "260")}, ${g.value(b, "LEVELS", Order.NONE, "8")});\npop();\n`;
      return `function ${fn}(${len}, ${level}) {\n${g.body(b)}${tail}}\n${call}`;
    },
  },
  toolbox: [
    entry("repeat_times", { TIMES: num(10) }),
    entry("repeat_grid", { COLS: num(8), ROWS: num(8) }),
    entry("repeat_radial", { COUNT: num(12), RADIUS: num(250) }),
    entry("repeat_split", { DEPTH: num(6), CHANCE: num(80) }),
    entry("repeat_tree", { TRUNK: num(260), LEVELS: num(9), SPREAD: num(25), SHRINK: num(0.7) }),
    entry("controls_if"),
  ],
};
