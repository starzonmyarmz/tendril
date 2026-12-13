import { fmt, isSimple, numberLiteral, Order } from "../generator";
import { styleFor } from "../theme";
import { colorInput, entry, hex, num, numberInput, paletteCode, paletteSwatches, statement, type BlockModule, type InputState } from "./shared";

const style = styleFor("color");
const paletteInput = (name: string) => ({ type: "input_value", name, check: "Palette" });
const palette: InputState = { shadow: { type: "color_palette" } };

export const colorModule: BlockModule = {
  key: "color",
  name: "Color",
  blocks: [
    { type: "color_value", message0: "%1", args0: [{ type: "field_swatch", name: "COLOR", color: "#1a1917" }], output: "Color", style },
    {
      type: "color_palette",
      message0: "palette %1 %2 %3 %4 %5",
      args0: paletteSwatches,
      output: "Palette",
      style,
    },
    { type: "color_fill", message0: "fill with %1", args0: [colorInput("COLOR")], ...statement, style },
    { type: "color_stroke", message0: "outline with %1", args0: [colorInput("COLOR")], ...statement, style },
    { type: "color_no_fill", message0: "no fill", ...statement, style },
    { type: "color_no_stroke", message0: "no outline", ...statement, style },
    { type: "color_stroke_weight", message0: "outline thickness %1", args0: [numberInput("W")], ...statement, style },
    {
      type: "color_blend",
      message0: "blend colors by %1",
      args0: [
        {
          type: "field_dropdown",
          name: "MODE",
          options: [
            ["multiply", "MULTIPLY"],
            ["screen", "SCREEN"],
            ["add", "ADD"],
            ["overlay", "OVERLAY"],
            ["soft light", "SOFT_LIGHT"],
            ["hard light", "HARD_LIGHT"],
            ["darkest", "DARKEST"],
            ["lightest", "LIGHTEST"],
            ["difference", "DIFFERENCE"],
            ["exclusion", "EXCLUSION"],
            ["dodge", "DODGE"],
            ["burn", "BURN"],
            ["covering", "BLEND"],
          ],
        },
      ],
      ...statement,
      style,
    },
    {
      type: "color_from_palette",
      message0: "color number %1 of %2",
      args0: [numberInput("INDEX"), paletteInput("PALETTE")],
      inputsInline: true,
      output: "Color",
      style,
    },
    {
      type: "color_random_from_palette",
      message0: "random color from %1",
      args0: [paletteInput("PALETTE")],
      inputsInline: true,
      output: "Color",
      style,
    },
    {
      type: "color_lerp",
      message0: "mix %1 and %2 by %3",
      args0: [colorInput("A"), colorInput("B"), numberInput("T")],
      inputsInline: true,
      output: "Color",
      style,
    },
    {
      type: "color_alpha",
      message0: "%1 at %2 % opacity",
      args0: [colorInput("COLOR"), numberInput("ALPHA")],
      inputsInline: true,
      output: "Color",
      style,
    },
  ],
  generators: {
    color_value: (b) => [JSON.stringify(b.getFieldValue("COLOR")), Order.ATOMIC],
    color_palette: (b) => [paletteCode(b), Order.ATOMIC],
    color_fill: (b, g) => `fill(${g.value(b, "COLOR", Order.NONE, '"#1a1917"')});\n`,
    color_stroke: (b, g) => `stroke(${g.value(b, "COLOR", Order.NONE, '"#1a1917"')});\n`,
    color_no_fill: () => "noFill();\n",
    color_no_stroke: () => "noStroke();\n",
    color_stroke_weight: (b, g) => `strokeWeight(${g.value(b, "W", Order.NONE, "1")});\n`,
    color_blend: (b, g) => {
      g.usesBlend = true;
      return `blendMode(${b.getFieldValue("MODE")});\n`;
    },
    color_from_palette: (b, g) => {
      const pal = g.value(b, "PALETTE", Order.MEMBER, '["#1a1917"]');
      const index = g.value(b, "INDEX", Order.NONE, "0");
      const listed = isSimple(pal) ? pal : `(${pal})`;
      return [`${listed}[floor(${index}) % ${listed}.length]`, Order.MEMBER];
    },
    color_random_from_palette: (b, g) => {
      g.usesRandom = true;
      return [`random(${g.value(b, "PALETTE", Order.NONE, '["#1a1917"]')})`, Order.FUNCTION_CALL];
    },
    color_lerp: (b, g) => [
      `lerpColor(color(${g.value(b, "A", Order.NONE, '"#1a1917"')}), color(${g.value(b, "B", Order.NONE, '"#f4f2ee"')}), ${g.value(b, "T", Order.NONE, "0.5")})`,
      Order.FUNCTION_CALL,
    ],
    color_alpha: (b, g) => {
      const fn = g.helper("withAlpha", [
        `function ${g.FUNCTION_NAME_PLACEHOLDER_}(c, opacity) {`,
        "  const result = color(c);",
        "  result.setAlpha(opacity * 255);",
        "  return result;",
        "}",
      ]);
      const a = g.value(b, "ALPHA", Order.DIVISION, "50");
      const lit = numberLiteral(a);
      return [`${fn}(${g.value(b, "COLOR", Order.NONE, '"#1a1917"')}, ${lit == null ? `${a} / 100` : fmt(lit / 100)})`, Order.FUNCTION_CALL];
    },
  },
  toolbox: [
    entry("color_fill", { COLOR: hex("#1a1917") }),
    entry("color_stroke", { COLOR: hex("#1a1917") }),
    entry("color_no_fill"),
    entry("color_no_stroke"),
    entry("color_stroke_weight", { W: num(2) }),
    entry("color_blend"),
    entry("color_value"),
    entry("color_from_palette", { INDEX: num(0), PALETTE: palette }),
    entry("color_random_from_palette", { PALETTE: palette }),
    entry("color_lerp", { A: hex("#1d3557"), B: hex("#e63946"), T: num(0.5) }),
    entry("color_alpha", { COLOR: hex("#1a1917"), ALPHA: num(50) }),
  ],
};
