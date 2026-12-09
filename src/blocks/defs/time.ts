import { Order } from "../generator";
import { styleFor } from "../theme";
import { entry, num, numberInput, type BlockModule } from "./shared";

const style = styleFor("time");

export const timeModule: BlockModule = {
  key: "time",
  name: "Time",
  blocks: [
    { type: "time_seconds", message0: "seconds", output: "Number", style },
    { type: "time_phase", message0: "loop progress", output: "Number", style },
    {
      type: "time_osc",
      message0: "swing between %1 and %2 every %3 s",
      args0: [numberInput("A"), numberInput("B"), numberInput("PERIOD")],
      inputsInline: true,
      output: "Number",
      style,
    },
    {
      type: "time_ease",
      message0: "ease %1 %2",
      args0: [
        {
          type: "field_dropdown",
          name: "CURVE",
          options: [
            ["in and out", "inOut"],
            ["in", "in"],
            ["out", "out"],
            ["sine", "sine"],
            ["cubic", "inOutCubic"],
          ],
        },
        numberInput("T"),
      ],
      inputsInline: true,
      output: "Number",
      style,
    },
    {
      type: "time_loop_noise",
      message0: "looping noise at x %1 y %2 radius %3",
      args0: [numberInput("X"), numberInput("Y"), numberInput("R")],
      inputsInline: true,
      output: "Number",
      style,
    },
    { type: "time_frame", message0: "frame number", output: "Number", style },
  ],
  generators: {
    time_seconds: (_b, g) => {
      g.usesTime = true;
      return ["time()", Order.FUNCTION_CALL];
    },
    time_phase: (_b, g) => {
      g.usesTime = true;
      return ["phase()", Order.FUNCTION_CALL];
    },
    time_osc: (b, g) => {
      g.usesTime = true;
      return [`osc(${g.value(b, "A")}, ${g.value(b, "B", Order.NONE, "1")}, ${g.value(b, "PERIOD", Order.NONE, "2")})`, Order.FUNCTION_CALL];
    },
    time_ease: (b, g) => [`ease(${JSON.stringify(b.getFieldValue("CURVE"))}, ${g.value(b, "T")})`, Order.FUNCTION_CALL],
    time_loop_noise: (b, g) => {
      g.usesTime = true;
      return [`loopNoise(${g.value(b, "X")}, ${g.value(b, "Y")}, ${g.value(b, "R", Order.NONE, "1")})`, Order.FUNCTION_CALL];
    },
    time_frame: (_b, g) => {
      g.usesTime = true;
      return ["frameCount", Order.ATOMIC];
    },
  },
  toolbox: [
    entry("time_osc", { A: num(50), B: num(300), PERIOD: num(3) }),
    entry("time_phase"),
    entry("time_seconds"),
    entry("time_ease", { T: { block: { type: "time_phase" } } }),
    entry("time_loop_noise", { X: num(0), Y: num(0), R: num(1) }),
    entry("time_frame"),
  ],
};
