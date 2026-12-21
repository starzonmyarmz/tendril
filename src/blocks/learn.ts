import { referenceUrl } from "../reference/open";

export type LearnSource = "The Coding Train" | "The Nature of Code" | "p5.js reference" | "tendril.js reference";

export interface LearnLink {
  /** Code goes between backticks, here and in hints. */
  label: string;
  url: string;
  source: LearnSource;
}

export interface LearnEntry {
  /** Short name used in the info card and the "Add block" commands. */
  label: string;
  /** One plain sentence: what the block does. Also the hover tooltip. */
  hint: string;
  links: LearnLink[];
}

const ct = (label: string, url: string): LearnLink => ({ label, url, source: "The Coding Train" });
const noc = (label: string, url: string): LearnLink => ({ label, url, source: "The Nature of Code" });
const NOT_CALLED = new Set(["width", "height", "frameCount", "for"]);
const ref = (name: string): LearnLink => ({ label: NOT_CALLED.has(name) ? `\`${name}\`` : `\`${name}()\``, url: `https://p5js.org/reference/p5/${name}/`, source: "p5.js reference" });
/** Goes last in a block’s links: lessons and the right-click menu use the first. */
const own = (name: string): LearnLink => ({ label: `\`${name}()\``, url: referenceUrl(name), source: "tendril.js reference" });

const L = {
  shapes: ct("Shapes and drawing", "https://thecodingtrain.com/tracks/code-programming-with-p5-js/code/1-intro/3-shapes-drawing"),
  color: ct("Color", "https://thecodingtrain.com/tracks/code-programming-with-p5-js/code/1-intro/4-color"),
  variables: ct("Variables", "https://thecodingtrain.com/tracks/code-programming-with-p5-js/code/2-variables/2-define-variables"),
  random: ct("Random numbers", "https://thecodingtrain.com/tracks/code-programming-with-p5-js/code/2-variables/4-random"),
  map: ct("The `map()` function", "https://thecodingtrain.com/tracks/code-programming-with-p5-js/code/2-variables/5-map"),
  conditionals: ct("Conditional statements", "https://thecodingtrain.com/tracks/code-programming-with-p5-js/code/3-conditionals/1-conditionals"),
  loops: ct("While and for loops", "https://thecodingtrain.com/tracks/code-programming-with-p5-js/code/4-loops/1-while-for"),
  nested: ct("Nested loops", "https://thecodingtrain.com/tracks/code-programming-with-p5-js/code/4-loops/2-nested"),
  perlin: ct("Intro to Perlin noise", "https://thecodingtrain.com/tracks/noise/noc/perlin/intro-to-perlin-noise"),
  noiseVsRandom: ct("Noise vs. random", "https://thecodingtrain.com/tracks/noise/noc/perlin/noise-vs-random"),
  trees: ct("Fractal trees", "https://thecodingtrain.com/challenges/14-fractal-trees-recursive"),
  recursion: ct("Recursion", "https://thecodingtrain.com/challenges/77-recursion"),
  polar: ct("Polar coordinates", "https://thecodingtrain.com/tracks/the-nature-of-code-2/noc/3-angles/4-polar-coordinates"),
  sine: ct("Graphing a sine wave", "https://thecodingtrain.com/tracks/the-nature-of-code-2/noc/3-angles/6-graphing-sine-wave"),
  transforms: ct("Translate, rotate, push and pop", "https://thecodingtrain.com/tracks/transformations-in-p5/transformations/translate-rotate-push-pop"),
  noiseLoops: ct("Polar noise loops", "https://thecodingtrain.com/challenges/136-polar-noise-loops"),
  nocRandom: noc("Randomness", "https://natureofcode.com/random/"),
  nocFractals: noc("Fractals", "https://natureofcode.com/fractals/"),
  nocOscillation: noc("Oscillation", "https://natureofcode.com/oscillation/"),
};

/**
 * One entry per block type: the hover hint, the info-card text, and Learn links.
 * Links go to The Coding Train, The Nature of Code and the p5.js reference.
 */
export const LEARN: Record<string, LearnEntry> = {
  canvas_setup: {
    label: "Setup",
    hint: "Runs once at the start, before drawing: sets the canvas size and whether it’s a still image or an animation.",
    links: [ref("setup"), ref("createCanvas"), ref("noLoop"), own("canvasSize")],
  },
  canvas_draw: {
    label: "Draw",
    hint: "Everything inside draws the picture: once for a still image, or every frame for an animation.",
    links: [ref("draw"), L.shapes],
  },
  canvas_background: {
    label: "Background",
    hint: "Paints the whole canvas one color. Put it first so it covers the last frame. A number makes a gray, from 0 (black) to 255 (white).",
    links: [ref("background"), L.color],
  },
  canvas_loop_length: {
    label: "Loop length",
    hint: "Makes the animation repeat seamlessly every few seconds, so it exports as a perfect loop.",
    links: [L.noiseLoops, ref("frameCount"), own("loopLength")],
  },
  canvas_value: {
    label: "Canvas size",
    hint: "The canvas width or height in pixels, or the middle of it.",
    links: [ref("width"), ref("height")],
  },

  shape_circle: { label: "Circle", hint: "Draws a circle centered at x, y. Size is its width.", links: [ref("circle"), L.shapes] },
  shape_ellipse: { label: "Ellipse", hint: "Draws an oval centered at x, y.", links: [ref("ellipse"), L.shapes] },
  shape_rect: { label: "Rectangle", hint: "Draws a rectangle centered at x, y.", links: [ref("rect"), L.shapes] },
  shape_square: { label: "Square", hint: "Draws a square centered at x, y.", links: [ref("square"), L.shapes] },
  shape_line: { label: "Line", hint: "Draws a straight line between two points. Lines use the outline color.", links: [ref("line"), L.shapes] },
  shape_point: { label: "Point", hint: "Draws a single dot. Its size is the outline thickness.", links: [ref("point"), L.shapes] },
  shape_triangle: { label: "Triangle", hint: "Draws a triangle between three points.", links: [ref("triangle"), L.shapes] },
  shape_arc: {
    label: "Arc",
    hint: "Draws part of an ellipse centered at x, y. Angles go clockwise, and 0 points right. Open outlines only the curve, pie slice goes in to the center, and closed joins the ends with a straight line.",
    links: [ref("arc"), L.shapes],
  },
  shape_polygon: {
    label: "Polygon",
    hint: "Draws a regular shape with any number of sides: 3 is a triangle, 6 a hexagon.",
    links: [L.polar, ref("beginShape"), ref("vertex")],
  },
  shape_custom: {
    label: "Custom shape",
    hint: "Connects the corners and curve points inside into one shape.",
    links: [ref("beginShape"), ref("endShape"), L.shapes],
  },
  shape_vertex: { label: "Corner", hint: "One corner of a custom shape. Use it inside a custom shape block.", links: [ref("vertex"), ref("beginShape")] },
  shape_curve_vertex: {
    label: "Curve point",
    hint: "A point the shape curves smoothly through. Use it inside a custom shape block.",
    links: [ref("splineVertex"), ref("beginShape")],
  },

  repeat_times: { label: "Repeat", hint: "Runs the blocks inside again and again. `i` counts 0, 1, 2…", links: [L.loops, ref("for")] },
  repeat_grid: {
    label: "Grid",
    hint: "Repeats for every cell of a grid. `x` and `y` are the middle of each cell, `cell` is its size.",
    links: [L.nested, ref("for")],
  },
  repeat_radial: {
    label: "Around the center",
    hint: "Makes copies in a ring. Draw at 0, 0 inside: each copy is moved out and turned for you.",
    links: [L.polar, L.transforms, L.nocOscillation],
  },
  repeat_split: {
    label: "Split the canvas",
    hint: "Cuts the canvas in half, then cuts the halves, and so on. Draws inside each final piece.",
    links: [L.recursion, L.nocFractals],
  },
  repeat_tree: {
    label: "Branching tree",
    hint: "Grows a tree where every branch splits into two smaller ones. Inside, style each branch.",
    links: [L.trees, L.nocFractals, L.recursion],
  },
  controls_if: { label: "If", hint: "Runs the blocks inside only when the condition is true.", links: [L.conditionals] },

  random_between: { label: "Random number", hint: "A random number between two values. Changes with the seed.", links: [ref("random"), L.random, L.nocRandom] },
  random_int: { label: "Random whole number", hint: "A random whole number, including both ends.", links: [ref("random"), L.random] },
  random_noise: {
    label: "Noise",
    hint: "Smooth randomness: nearby points get similar values between 0 and 1. Smaller zoom is smoother.",
    links: [L.perlin, L.noiseVsRandom, L.nocRandom, ref("noise")],
  },
  random_pick: { label: "Pick one", hint: "Picks one of the values at random. Drop another in the empty slot to add it, or drag one out by its edge.", links: [ref("random"), L.random] },
  random_chance: { label: "Chance", hint: "True some percent of the time, like a weighted coin flip.", links: [ref("random"), L.nocRandom, own("chance")] },

  color_value: { label: "Color", hint: "A color. Click the swatch to choose another.", links: [ref("color"), L.color] },
  color_fill: { label: "Fill", hint: "Fills the shapes that come after it with a color. A number makes a gray, from 0 (black) to 255 (white).", links: [ref("fill"), L.color] },
  color_stroke: { label: "Outline", hint: "Outlines the shapes that come after it, and colors lines. A number makes a gray, from 0 (black) to 255 (white).", links: [ref("stroke"), L.color] },
  color_no_fill: { label: "No fill", hint: "Shapes after this are see-through inside.", links: [ref("noFill")] },
  color_no_stroke: { label: "No outline", hint: "Shapes after this have no outline.", links: [ref("noStroke")] },
  color_stroke_weight: { label: "Outline thickness", hint: "How thick outlines, lines and points are, in pixels.", links: [ref("strokeWeight")] },
  color_blend: {
    label: "Blend mode",
    hint: "How the shapes that come after it mix with what’s under them. Multiply darkens where they overlap, screen and add lighten, and covering goes back to normal. Put it after the background, inside draw. In an animation written as code, put covering before the background, or each frame mixes with the last.",
    links: [ref("blendMode"), L.color],
  },
  color_from_palette: {
    label: "Palette color",
    hint: "Takes a color from a palette by number. Numbers wrap around, so any number works.",
    links: [L.color, ref("color")],
  },
  color_palette: { label: "Palette", hint: "Five colors to pick from. Click them to choose a palette. To use your own colors, drop a palette knob here.", links: [L.color] },
  color_random_from_palette: { label: "Random palette color", hint: "Picks a random color from a palette.", links: [ref("random"), L.color] },
  color_lerp: { label: "Mix colors", hint: "Blends two colors. 0 is the first color, 1 is the second.", links: [ref("lerpColor"), L.color] },
  color_alpha: { label: "See-through color", hint: "Makes a color partly see-through. 0% is invisible, 100% is solid.", links: [ref("color"), L.color] },

  transform_move: { label: "Move", hint: "Moves everything drawn after it by x and y.", links: [ref("translate"), L.transforms] },
  transform_rotate: { label: "Turn", hint: "Turns everything drawn after it around the current origin, in degrees.", links: [ref("rotate"), L.transforms] },
  transform_scale: { label: "Scale", hint: "Makes everything drawn after it bigger or smaller. 1 is normal size.", links: [ref("scale"), L.transforms] },
  transform_mirror: {
    label: "Mirror",
    hint: "Draws the blocks inside, then draws them again flipped, for symmetry.",
    links: [ref("scale"), L.transforms],
  },
  transform_saved: {
    label: "With saved position",
    hint: "Moves, turns and colors inside only last until the end of this block.",
    links: [ref("push"), ref("pop"), L.transforms],
  },

  data_each_row_numbered: { label: "For each row", hint: "Repeats once for every row of the loaded data. `n` is the row’s number, counting from 0.", links: [L.loops, ref("loadJSON")] },
  data_field: { label: "Row field", hint: "One value from a row, by its column name.", links: [ref("loadJSON")] },
  data_map: { label: "Scale to a range", hint: "Takes a number from one range to the same spot in another, with p5.js’s `map()`: 50 from 0 – 100 to 0 – 1080 gives 540. y counts down from the top, so put the bigger number first to draw high values higher up. Tick “stay in range” to stop numbers past the ends from going further.", links: [ref("map"), L.map] },
  data_count: { label: "Number of rows", hint: "How many rows the loaded data has.", links: [ref("loadJSON")] },

  time_seconds: { label: "Seconds", hint: "Seconds since the animation started.", links: [ref("millis"), L.sine, own("time")] },
  time_phase: {
    label: "Loop progress",
    hint: "Goes from 0 to 1 over each loop, then starts again. Needs a loop length.",
    links: [L.noiseLoops, L.nocOscillation, own("phase")],
  },
  time_osc: { label: "Swing", hint: "Moves smoothly back and forth between two values.", links: [L.sine, L.nocOscillation, ref("sin"), own("osc")] },
  time_ease: { label: "Ease", hint: "Reshapes a 0–1 value so motion speeds up and slows down gently.", links: [L.nocOscillation, own("ease")] },
  time_loop_noise: {
    label: "Looping noise",
    hint: "Noise that comes back to where it started at the end of each loop.",
    links: [L.noiseLoops, L.perlin, own("loopNoise")],
  },
  time_frame: { label: "Frame number", hint: "How many frames have been drawn so far.", links: [ref("frameCount")] },

  knob_list: { label: "Knobs", hint: "The knobs this sketch shows in the knobs panel. Put knob blocks in here.", links: [ref("createSlider"), own("knobs")] },
  knob_number: {
    label: "Number knob",
    hint: "A number you can tweak in the knobs panel. Whole numbers make a whole-number knob, except from 0 to 1, which takes decimals: multiply by it to use part of something. Drop width or height from Canvas on a number to follow the canvas size, or another knob to follow that knob. Goes in the knobs block.",
    links: [ref("createSlider"), L.variables],
  },
  knob_switch: { label: "Switch knob", hint: "An on/off switch in the knobs panel. Drop its name on an if block to choose whether part of the sketch is drawn. Goes in the knobs block.", links: [L.conditionals] },
  knob_color: { label: "Color knob", hint: "A color you can change in the knobs panel. Goes in the knobs block. Drop it on a color to use it there too.", links: [L.color] },
  knob_palette: { label: "Palette knob", hint: "The colors a sketch starts with. Click them to choose a palette, or change single colors in the knobs panel. Goes in the knobs block. Drop it on another block’s palette to use it there too.", links: [L.color] },
  knob_get: { label: "Knob", hint: "The knob’s current value. Drop it anywhere that takes a value.", links: [L.variables] },

  math_number: { label: "Number", hint: "A number.", links: [L.variables] },
  math_arithmetic: { label: "Math", hint: "Adds, subtracts, multiplies or divides two numbers.", links: [L.variables] },
  math_trig: { label: "Sine and cosine", hint: "Wave functions, in degrees. Great for circles and swinging motion.", links: [L.sine, L.polar, ref("sin")] },
  math_round: { label: "Round", hint: "Rounds a number to a whole number.", links: [ref("round")] },
  math_single: { label: "Square root and absolute", hint: "The square root of a number, or its absolute value: its distance from 0, so -5 gives 5. The menu has a few more.", links: [ref("sqrt"), ref("abs")] },
  math_constrain: { label: "Constrain", hint: "Keeps a number between a low and a high value. Anything past an end becomes that end.", links: [ref("constrain")] },
  math_distance: { label: "Distance", hint: "How far apart two points are, in pixels. In a grid, use it to size or color each cell by how far it is from the center.", links: [ref("dist")] },
  math_around: {
    label: "Around a point",
    hint: "The x or y of a spot on a circle: the middle’s x or y, plus the distance in the angle’s direction. Use one for x and one for y with the same angle and distance to place something on a circle, or with loop progress × 360 to send it around.",
    links: [L.polar, ref("cos"), ref("sin")],
  },
  math_modulo: { label: "Remainder", hint: "What’s left over after dividing. Useful for every-other patterns.", links: [L.conditionals] },
  logic_compare: { label: "Compare", hint: "Checks whether two values are equal, bigger or smaller.", links: [L.conditionals] },
  logic_operation: { label: "And / or", hint: "Combines two true-or-false checks.", links: [L.conditionals] },
  logic_negate: { label: "Not", hint: "Flips true to false and false to true.", links: [L.conditionals] },
  logic_boolean: { label: "True or false", hint: "A true-or-false value.", links: [L.conditionals] },
  variables_set: { label: "Set variable", hint: "Remembers a value under a name.", links: [L.variables] },
  variables_get: { label: "Variable", hint: "The value remembered under this name.", links: [L.variables] },
  math_change: { label: "Change variable", hint: "Adds to the value remembered under a name.", links: [L.variables] },

  code_line: { label: "Line of code", hint: "One line of JavaScript, run as written.", links: [] },
  code_block: { label: "Code with blocks inside", hint: "A line of JavaScript, like a `for` loop or an `if`, with blocks inside its braces.", links: [L.loops, L.conditionals] },
  code_value: { label: "Code value", hint: "A JavaScript expression, used as a value.", links: [L.variables] },
  code_function: { label: "Function", hint: "A JavaScript function. `setup` runs once at the start; `draw` draws each frame.", links: [] },
  code_global: { label: "Top of the sketch", hint: "Code that runs once, before `setup`.", links: [] },
};

/** The verified sources, for a credit line. */
export const LEARN_SOURCES: LearnSource[] = ["The Coding Train", "The Nature of Code", "p5.js reference"];
