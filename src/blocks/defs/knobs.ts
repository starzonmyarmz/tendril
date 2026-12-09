import * as Blockly from "blockly/core";
import { fmt, Order } from "../generator";
import { styleFor } from "../theme";
import { entry, type BlockModule } from "./shared";

const style = styleFor("knobs");

/** "dot size" → "dotSize": knob names become `P.<name>` in code. */
export function knobName(raw: string) {
  const words = raw
    .replace(/[^A-Za-z0-9 _]/g, " ")
    .trim()
    .split(/[\s_]+/)
    .filter(Boolean);
  if (!words.length) return null;
  const name = words.map((w, i) => (i === 0 ? w[0].toLowerCase() + w.slice(1) : w[0].toUpperCase() + w.slice(1))).join("");
  return /^\d/.test(name) ? `knob${name}` : name;
}

const EXT = "tendril_knob_name";
if (!Blockly.Extensions.isRegistered(EXT)) {
  Blockly.Extensions.register(EXT, function (this: Blockly.Block) {
    this.getField("NAME")?.setValidator((v: string) => knobName(v) ?? null);
  });
}

const nameField = (text: string) => ({ type: "field_input", name: "NAME", text, spellcheck: false });
const swatch = (name: string, colour: string) => ({ type: "field_swatch", name, colour });

export const knobsModule: BlockModule = {
  key: "knobs",
  name: "Knobs",
  blocks: [
    {
      type: "knob_number",
      message0: "knob %1 %2 from %3 to %4",
      args0: [
        nameField("size"),
        { type: "field_number", name: "VALUE", value: 80 },
        { type: "field_number", name: "MIN", value: 10 },
        { type: "field_number", name: "MAX", value: 200 },
      ],
      output: "Number",
      extensions: [EXT],
      style,
    },
    {
      type: "knob_color",
      message0: "color knob %1 %2",
      args0: [nameField("ink"), swatch("COLOR", "#1a1917")],
      output: "Colour",
      extensions: [EXT],
      style,
    },
    {
      type: "knob_palette",
      message0: "palette knob %1 %2 %3 %4 %5 %6",
      args0: [
        nameField("palette"),
        swatch("C1", "#1d3557"),
        swatch("C2", "#457b9d"),
        swatch("C3", "#a8dadc"),
        swatch("C4", "#e63946"),
        swatch("C5", "#f1faee"),
      ],
      output: "Palette",
      extensions: [EXT],
      style,
    },
  ],
  generators: {
    knob_number: (b, g) => {
      const name = b.getFieldValue("NAME");
      let min = Number(b.getFieldValue("MIN"));
      let max = Number(b.getFieldValue("MAX"));
      if (min > max) [min, max] = [max, min];
      const value = Math.min(max, Math.max(min, Number(b.getFieldValue("VALUE"))));
      const whole = [min, max, value].every(Number.isInteger);
      const spec = `{ ${whole ? 'type: "int", ' : ""}min: ${fmt(min)}, max: ${fmt(max)}, value: ${fmt(value)} }`;
      g.addKnob(name, spec, b.id);
      return [`P.${name}`, Order.MEMBER];
    },
    knob_color: (b, g) => {
      const name = b.getFieldValue("NAME");
      g.addKnob(name, JSON.stringify(b.getFieldValue("COLOR")), b.id);
      return [`P.${name}`, Order.MEMBER];
    },
    knob_palette: (b, g) => {
      const name = b.getFieldValue("NAME");
      const colors = ["C1", "C2", "C3", "C4", "C5"].map((f) => JSON.stringify(b.getFieldValue(f)));
      g.addKnob(name, `[${colors.join(", ")}]`, b.id);
      return [`P.${name}`, Order.MEMBER];
    },
  },
  toolbox: [
    entry("knob_number"),
    entry("knob_number", undefined, { NAME: "count", VALUE: 12, MIN: 1, MAX: 60 }),
    entry("knob_color"),
    entry("knob_palette"),
  ],
};
