import type { BlockSpec } from "./engine/spec";

/**
 * What each of a block's inputs is for, by block type and input or field name: the hover tooltip on
 * the slot, its default value and the field. Each starts with the kind of value it takes.
 */
export const INPUT_HINTS: Record<string, Record<string, string>> = {
  canvas_setup: { W: "Number: the canvas width, in pixels", H: "Number: the canvas height, in pixels" },
  canvas_background: { COLOR: "Color: what to paint the canvas, or a number for a gray" },
  canvas_loop_length: { SECONDS: "Number: how many seconds one loop lasts" },

  shape_circle: {
    X: "Number: the x coordinate of the circle’s center, counted from the left edge",
    Y: "Number: the y coordinate of the circle’s center, counted down from the top",
    SIZE: "Number: how wide the circle is, in pixels",
  },
  shape_ellipse: {
    X: "Number: the x coordinate of the ellipse’s center, counted from the left edge",
    Y: "Number: the y coordinate of the ellipse’s center, counted down from the top",
    W: "Number: how wide the ellipse is, in pixels",
    H: "Number: how tall the ellipse is, in pixels",
  },
  shape_rect: {
    X: "Number: the x coordinate of the rectangle’s center, counted from the left edge",
    Y: "Number: the y coordinate of the rectangle’s center, counted down from the top",
    W: "Number: how wide the rectangle is, in pixels",
    H: "Number: how tall the rectangle is, in pixels",
  },
  shape_square: {
    X: "Number: the x coordinate of the square’s center, counted from the left edge",
    Y: "Number: the y coordinate of the square’s center, counted down from the top",
    SIZE: "Number: how wide the square is, in pixels",
  },
  shape_line: {
    X1: "Number: the x coordinate of where the line starts",
    Y1: "Number: the y coordinate of where the line starts",
    X2: "Number: the x coordinate of where the line ends",
    Y2: "Number: the y coordinate of where the line ends",
  },
  shape_triangle: {
    X1: "Number: the x coordinate of the first corner",
    Y1: "Number: the y coordinate of the first corner",
    X2: "Number: the x coordinate of the second corner",
    Y2: "Number: the y coordinate of the second corner",
    X3: "Number: the x coordinate of the third corner",
    Y3: "Number: the y coordinate of the third corner",
  },
  shape_arc: {
    X: "Number: the x coordinate of the arc’s center, counted from the left edge",
    Y: "Number: the y coordinate of the arc’s center, counted down from the top",
    W: "Number: how wide the whole ellipse would be, in pixels",
    H: "Number: how tall the whole ellipse would be, in pixels",
    START: "Number: the angle the arc starts at, in degrees clockwise from pointing right",
    STOP: "Number: the angle the arc ends at, in degrees clockwise from pointing right",
  },
  shape_polygon: {
    SIDES: "Number: how many sides the polygon has",
    X: "Number: the x coordinate of the polygon’s center, counted from the left edge",
    Y: "Number: the y coordinate of the polygon’s center, counted down from the top",
    R: "Number: how far each corner is from the center, in pixels",
  },
  shape_point: {
    X: "Number: the x coordinate of the point, counted from the left edge",
    Y: "Number: the y coordinate of the point, counted down from the top",
  },
  shape_vertex: { X: "Number: the x coordinate of the corner", Y: "Number: the y coordinate of the corner" },
  shape_curve_vertex: { X: "Number: the x coordinate of the point the curve goes through", Y: "Number: the y coordinate of the point the curve goes through" },

  color_fill: { COLOR: "Color: what to fill the shapes with, or a number for a gray" },
  color_stroke: { COLOR: "Color: what to outline the shapes with, or a number for a gray" },
  color_stroke_weight: { W: "Number: how thick outlines, lines and points are, in pixels" },
  color_from_palette: { INDEX: "Number: which color to take, counting from 0", PALETTE: "Palette: the colors to take one from" },
  color_random_from_palette: { PALETTE: "Palette: the colors to pick one from" },
  color_lerp: { A: "Color: the color you get at 0", B: "Color: the color you get at 1", T: "Number: how far to mix, from 0 to 1" },
  color_alpha: { COLOR: "Color: the color to make see-through", ALPHA: "Number: how solid the color is, from 0 to 100" },

  repeat_times: { TIMES: "Number: how many times to repeat", VAR: "Variable: counts the repeats, from 0" },
  repeat_grid: {
    COLS: "Number: how many columns the grid has",
    ROWS: "Number: how many rows the grid has",
    X: "Variable: the x coordinate of each cell’s center",
    Y: "Variable: the y coordinate of each cell’s center",
    SIZE: "Variable: how wide each cell is, in pixels",
    I: "Variable: counts the cells, from 0",
  },
  repeat_radial: {
    COUNT: "Number: how many copies go around the ring",
    RADIUS: "Number: how far each copy is from the center, in pixels",
    ANGLE: "Variable: how far each copy is turned, in degrees",
    I: "Variable: counts the copies, from 0",
  },
  repeat_split: {
    DEPTH: "Number: how many times a piece can be cut again",
    CHANCE: "Number: the percent chance that a piece is cut again",
    X: "Variable: the x coordinate of each piece’s center",
    Y: "Variable: the y coordinate of each piece’s center",
    W: "Variable: how wide each piece is, in pixels",
    H: "Variable: how tall each piece is, in pixels",
  },
  repeat_tree: {
    TRUNK: "Number: how long the trunk is, in pixels",
    LEVELS: "Number: how many times the branches split",
    SPREAD: "Number: how far each branch turns away from the one it grows on, in degrees",
    SHRINK: "Number: how long each branch is next to the one it grows on, so 0.7 makes it 70% as long",
    LEN: "Variable: how long this branch is, in pixels",
    LEVEL: "Variable: the level this branch is on, counting down to 1 at the tips",
  },
  controls_if: { IF: "True or false: when it’s true, the blocks inside run" },

  random_between: { A: "Number: the lowest it can be", B: "Number: the highest it can be" },
  random_int: { A: "Number: the lowest it can be", B: "Number: the highest it can be" },
  random_noise: {
    X: "Number: where to read the noise, going across",
    Y: "Number: where to read the noise, going down",
    ZOOM: "Number: how fast the noise changes, so a smaller zoom is smoother",
  },
  random_pick: { A: "Value: one of the values to pick from" },
  random_chance: { P: "Number: how often it’s true, in percent" },

  transform_move: { X: "Number: how far to move right, in pixels", Y: "Number: how far to move down, in pixels" },
  transform_rotate: { ANGLE: "Number: how far to turn, in degrees clockwise" },
  transform_scale: { S: "Number: how much bigger to draw, where 1 is normal size" },

  time_osc: { A: "Number: one end of the swing", B: "Number: the other end of the swing", PERIOD: "Number: how many seconds one swing there and back takes" },
  time_ease: { T: "Number: the value from 0 to 1 to reshape" },
  time_loop_noise: {
    X: "Number: where to read the noise, going across",
    Y: "Number: where to read the noise, going down",
    R: "Number: how far the noise wanders in each loop, so a bigger radius changes more",
  },

  knob_number: {
    NAME: "Name: what the knob is called in the knobs panel and the code",
    VALUE: "Number: the value the knob starts at",
    MIN: "Number: the lowest the knob goes",
    MAX: "Number: the highest the knob goes",
  },
  knob_switch: { NAME: "Name: what the switch is called in the knobs panel and the code" },
  knob_color: { NAME: "Name: what the knob is called in the knobs panel and the code" },
  knob_palette: { NAME: "Name: what the knob is called in the knobs panel and the code" },

  math_arithmetic: { A: "Number: the first number", B: "Number: the second number" },
  math_single: { NUM: "Number: the number to work on" },
  math_trig: { NUM: "Number: an angle in degrees, or for asin, acos and atan, the sine, cosine or tangent" },
  math_round: { NUM: "Number: the number to round" },
  math_modulo: { DIVIDEND: "Number: the number to divide", DIVISOR: "Number: what to divide it by" },
  math_constrain: { VALUE: "Number: the number to keep in range", LOW: "Number: the lowest it can be", HIGH: "Number: the highest it can be" },
  math_distance: {
    X1: "Number: the x coordinate of the first point",
    Y1: "Number: the y coordinate of the first point",
    X2: "Number: the x coordinate of the second point",
    Y2: "Number: the y coordinate of the second point",
  },
  math_around: {
    CENTER: "Number: the x or y of the middle to go around",
    ANGLE: "Number: how far around, in degrees clockwise from the right",
    DISTANCE: "Number: how far from the middle, in pixels",
  },
  math_change: { VAR: "Variable: the variable to add to", DELTA: "Number: how much to add, or a negative number to take away" },
  logic_compare: { A: "Value: the first value to compare", B: "Value: the second value to compare" },
  logic_operation: { A: "True or false: the first check", B: "True or false: the second check" },
  logic_negate: { BOOL: "True or false: the check to flip" },
  variables_set: { VAR: "Variable: the name to remember the value under", VALUE: "Value: what to remember" },

  data_each_row_numbered: { ROW: "Variable: the row each repeat is on", I: "Variable: the row’s number, counting from 0" },
  data_field: { FIELD: "Column: the column to read", ROW: "Row: the row to read from" },
  data_map: {
    V: "Number: the number to scale",
    A: "Number: the low end of the range it comes from",
    B: "Number: the high end of the range it comes from",
    C: "Number: where the low end lands",
    D: "Number: where the high end lands",
    CLAMP: "True or false: when it’s ticked, numbers past either end stop at where that end lands",
  },
  data_category: { FIELD: "Column: the column whose groups to number", ROW: "Row: the row to read from" },
  data_days: { FIELD: "Column: the column with the dates", ROW: "Row: the row to read from" },
  data_list_length: { FIELD: "Column: the column with the lists", ROW: "Row: the row to read from" },
};

/** The hint for input or field `name` of a block. The conditions of `if`, and a growing block's inputs, share one. */
export function inputHint(spec: BlockSpec, name: string): string | undefined {
  const hints = INPUT_HINTS[spec.type];
  if (!hints) return undefined;
  return hints[name] ?? hints[name.replace(/\d+$/, "")] ?? (spec.grows ? hints.A : undefined);
}
