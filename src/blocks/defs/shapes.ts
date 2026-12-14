import { Order } from "../generator";
import { styleFor } from "../theme";
import { canvasValue, doInput, entry, num, numberInput, statement, type BlockModule } from "./shared";

const style = styleFor("shapes");
const xy = { X: canvasValue("cx"), Y: canvasValue("cy") };

export const shapesModule: BlockModule = {
  key: "shapes",
  name: "Shapes",
  blocks: [
    {
      type: "shape_circle",
      message0: "circle at x %1 y %2 size %3",
      args0: [numberInput("X"), numberInput("Y"), numberInput("SIZE")],
      inputsInline: true,
      ...statement,
      style,
    },
    {
      type: "shape_ellipse",
      message0: "ellipse at x %1 y %2 width %3 height %4",
      args0: [numberInput("X"), numberInput("Y"), numberInput("W"), numberInput("H")],
      inputsInline: true,
      ...statement,
      style,
    },
    {
      type: "shape_rect",
      message0: "rectangle at x %1 y %2 width %3 height %4",
      args0: [numberInput("X"), numberInput("Y"), numberInput("W"), numberInput("H")],
      inputsInline: true,
      ...statement,
      style,
    },
    {
      type: "shape_square",
      message0: "square at x %1 y %2 size %3",
      args0: [numberInput("X"), numberInput("Y"), numberInput("SIZE")],
      inputsInline: true,
      ...statement,
      style,
    },
    {
      type: "shape_line",
      message0: "line from x %1 y %2 to x %3 y %4",
      args0: [numberInput("X1"), numberInput("Y1"), numberInput("X2"), numberInput("Y2")],
      inputsInline: true,
      ...statement,
      style,
    },
    {
      type: "shape_triangle",
      message0: "triangle from x %1 y %2 to x %3 y %4 to x %5 y %6",
      args0: ["X1", "Y1", "X2", "Y2", "X3", "Y3"].map(numberInput),
      inputsInline: true,
      ...statement,
      style,
    },
    {
      type: "shape_arc",
      message0: "arc at x %1 y %2 width %3 height %4 from %5 to %6 degrees %7",
      args0: [
        ...["X", "Y", "W", "H", "START", "STOP"].map(numberInput),
        {
          type: "field_dropdown",
          name: "MODE",
          options: [
            ["open", "OPEN_EDGE"],
            ["pie slice", "PIE"],
            ["closed", "CHORD"],
          ],
        },
      ],
      inputsInline: true,
      ...statement,
      style,
    },
    {
      type: "shape_polygon",
      message0: "polygon with %1 sides at x %2 y %3 radius %4",
      args0: [numberInput("SIDES"), numberInput("X"), numberInput("Y"), numberInput("R")],
      inputsInline: true,
      ...statement,
      style,
    },
    {
      type: "shape_point",
      message0: "point at x %1 y %2",
      args0: [numberInput("X"), numberInput("Y")],
      inputsInline: true,
      ...statement,
      style,
    },
    {
      type: "shape_custom",
      message0: "custom shape, closed %1",
      args0: [{ type: "field_checkbox", name: "CLOSED", checked: true }],
      message1: "%1",
      args1: [doInput()],
      ...statement,
      style,
    },
    {
      type: "shape_vertex",
      message0: "corner at x %1 y %2",
      args0: [numberInput("X"), numberInput("Y")],
      inputsInline: true,
      ...statement,
      style,
    },
    {
      type: "shape_curve_vertex",
      message0: "curve through x %1 y %2",
      args0: [numberInput("X"), numberInput("Y")],
      inputsInline: true,
      ...statement,
      style,
    },
  ],
  generators: {
    shape_circle: (b, g) => `circle(${g.value(b, "X")}, ${g.value(b, "Y")}, ${g.value(b, "SIZE")});\n`,
    shape_ellipse: (b, g) => `ellipse(${g.value(b, "X")}, ${g.value(b, "Y")}, ${g.value(b, "W")}, ${g.value(b, "H")});\n`,
    shape_rect: (b, g) => `rect(${g.value(b, "X")}, ${g.value(b, "Y")}, ${g.value(b, "W")}, ${g.value(b, "H")});\n`,
    shape_square: (b, g) => `square(${g.value(b, "X")}, ${g.value(b, "Y")}, ${g.value(b, "SIZE")});\n`,
    shape_line: (b, g) => `line(${g.value(b, "X1")}, ${g.value(b, "Y1")}, ${g.value(b, "X2")}, ${g.value(b, "Y2")});\n`,
    shape_triangle: (b, g) => `triangle(${["X1", "Y1", "X2", "Y2", "X3", "Y3"].map((name) => g.value(b, name)).join(", ")});\n`,
    shape_arc: (b, g) => {
      const mode = b.getFieldValue("MODE");
      const args = [...["X", "Y", "W", "H"].map((name) => g.value(b, name)), ...["START", "STOP"].map((name) => g.angle(g.value(b, name)))];
      return `arc(${[...args, ...(mode === "OPEN_EDGE" ? [] : [mode])].join(", ")});\n`;
    },
    shape_point: (b, g) => `point(${g.value(b, "X")}, ${g.value(b, "Y")});\n`,
    shape_polygon: (b, g) => {
      const fn = g.helper("polygon", [
        `function ${g.FUNCTION_NAME_PLACEHOLDER_}(x, y, radius, sides) {`,
        "  beginShape();",
        "  for (let k = 0; k < sides; k++) {",
        `    const angle = ${g.angle("(360 * k) / sides - 90")};`,
        "    vertex(x + cos(angle) * radius, y + sin(angle) * radius);",
        "  }",
        "  endShape(CLOSE);",
        "}",
      ]);
      return `${fn}(${g.value(b, "X")}, ${g.value(b, "Y")}, ${g.value(b, "R")}, ${g.value(b, "SIDES", Order.NONE, "6")});\n`;
    },
    shape_custom: (b, g) => `beginShape();\n${g.body(b)}endShape(${b.getFieldValue("CLOSED") === "TRUE" ? "CLOSE" : ""});\n`,
    shape_vertex: (b, g) => `vertex(${g.value(b, "X")}, ${g.value(b, "Y")});\n`,
    shape_curve_vertex: (b, g) => `splineVertex(${g.value(b, "X")}, ${g.value(b, "Y")});\n`,
  },
  toolbox: [
    entry("shape_circle", { ...xy, SIZE: num(200) }),
    entry("shape_square", { ...xy, SIZE: num(200) }),
    entry("shape_rect", { ...xy, W: num(300), H: num(150) }),
    entry("shape_ellipse", { ...xy, W: num(300), H: num(150) }),
    entry("shape_line", { X1: num(100), Y1: num(100), X2: num(500), Y2: num(500) }),
    entry("shape_triangle", { X1: num(300), Y1: num(100), X2: num(500), Y2: num(450), X3: num(100), Y3: num(450) }),
    entry("shape_arc", { ...xy, W: num(300), H: num(300), START: num(0), STOP: num(270) }),
    entry("shape_polygon", { SIDES: num(6), ...xy, R: num(150) }),
    entry("shape_point", xy),
    entry("shape_custom"),
    entry("shape_vertex", { X: num(100), Y: num(100) }),
    entry("shape_curve_vertex", { X: num(100), Y: num(100) }),
  ],
};
