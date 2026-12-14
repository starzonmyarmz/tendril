import { fmt, numberLiteral, Order } from "../generator";
import { styleFor } from "../theme";
import { anyInput, entry, num, numberInput, type BlockModule } from "./shared";

const style = styleFor("random");

const PICKS = ["A", "B", "C", "D"];

export const randomModule: BlockModule = {
  key: "random",
  name: "Randomness",
  blocks: [
    {
      type: "random_between",
      message0: "random between %1 and %2",
      args0: [numberInput("A"), numberInput("B")],
      inputsInline: true,
      output: "Number",
      style,
    },
    {
      type: "random_int",
      message0: "random whole number from %1 to %2",
      args0: [numberInput("A"), numberInput("B")],
      inputsInline: true,
      output: "Number",
      style,
    },
    {
      type: "random_noise",
      message0: "noise at x %1 y %2 zoom %3",
      args0: [numberInput("X"), numberInput("Y"), numberInput("ZOOM")],
      inputsInline: true,
      output: "Number",
      style,
    },
    {
      type: "random_pick",
      message0: "pick one of %1 %2 %3 %4",
      args0: PICKS.map((name) => ({ ...anyInput(name), optional: true })),
      inputsInline: true,
      output: null,
      style,
    },
    {
      type: "random_chance",
      message0: "chance %1 %",
      args0: [numberInput("P")],
      inputsInline: true,
      output: "Boolean",
      style,
    },
  ],
  generators: {
    random_between: (b, g) => {
      g.usesRandom = true;
      return [`random(${g.value(b, "A")}, ${g.value(b, "B", Order.NONE, "1")})`, Order.FUNCTION_CALL];
    },
    random_int: (b, g) => {
      g.usesRandom = true;
      const hi = g.value(b, "B", Order.ADDITION, "10");
      const lit = numberLiteral(hi);
      return [`floor(random(${g.value(b, "A")}, ${lit == null ? `${hi} + 1` : fmt(lit + 1)}))`, Order.FUNCTION_CALL];
    },
    random_noise: (b, g) => {
      const zoom = g.value(b, "ZOOM", Order.MULTIPLICATION, "0.01");
      const x = g.value(b, "X", Order.MULTIPLICATION);
      const y = g.value(b, "Y", Order.MULTIPLICATION);
      return [`noise(${x} * ${zoom}, ${y} * ${zoom})`, Order.FUNCTION_CALL];
    },
    random_pick: (b, g) => {
      g.usesRandom = true;
      const items = PICKS.map((n) => g.valueToCode(b, n, Order.NONE)).filter(Boolean);
      return [`random([${items.join(", ") || "0"}])`, Order.FUNCTION_CALL];
    },
    random_chance: (b, g) => {
      g.usesRandom = true;
      const p = g.value(b, "P", Order.DIVISION, "50");
      const lit = numberLiteral(p);
      return [`chance(${lit == null ? `${p} / 100` : fmt(lit / 100)})`, Order.FUNCTION_CALL];
    },
  },
  toolbox: [
    entry("random_between", { A: num(0), B: num(100) }),
    entry("random_int", { A: num(1), B: num(6) }),
    entry("random_noise", { X: num(0), Y: num(0), ZOOM: num(0.01) }),
    entry("random_pick", { A: num(10), B: num(20), C: num(40) }),
    entry("random_chance", { P: num(50) }),
  ],
};
