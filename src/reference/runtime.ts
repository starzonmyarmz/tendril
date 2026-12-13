export interface RuntimeEntry {
  name: string;
  /** How it's called, such as `osc(min, max, period)`. */
  signature: string;
  /** What it does. Code goes between backticks, here and in `params` and `why`. */
  summary: string;
  params?: [name: string, about: string][];
  /** Why Tendril adds it when sketches already have p5.js. For a deprecated function, says so and what to use instead. */
  why: string;
  /** Still works, but a future version removes it. */
  deprecated?: true;
  example: string;
}

export interface RuntimeGroup {
  title: string;
  entries: RuntimeEntry[];
}

/** Every function runtime/tendril.js adds to a sketch. The reference window, code hovers and suggestions all read this. */
export const RUNTIME: RuntimeGroup[] = [
  {
    title: "Canvas and knobs",
    entries: [
      {
        name: "knobs",
        signature: "knobs({ name: value, … })",
        summary: "Makes the sketch’s knobs and gives you their values. Read one with a dot, such as `P.size`.",
        params: [
          ["name", "What you call the knob in your code."],
          [
            "value",
            "Where the knob starts. A number, `true` or `false`, a color like `\"#e63946\"`, a list of colors or a list of words each get their own kind of knob. To set a number’s range, write `{ min: 10, max: 300, value: 90 }`.",
          ],
        ],
        why: "p5.js has `createSlider()`, but it puts a bare slider on the page. Knobs go in Tendril’s panel, can be animated, and are saved with the sketch.",
        example: `const P = knobs({
  size: { min: 10, max: 300, value: 90 },
  paper: "#f4f2ee",
});

function draw() {
  background(P.paper);
  circle(width / 2, height / 2, P.size);
}`,
      },
      {
        name: "canvasSize",
        signature: "canvasSize(width, height)",
        summary: "The size to make the canvas, in pixels. Put it inside `createCanvas()`, with three dots in front.",
        params: [["width, height", "The size to use unless you pick another in Tendril. 800 × 800 if you leave them out."]],
        why: "With `createCanvas()` alone, Tendril can only change a size that’s written as plain numbers. `canvasSize()` also lets it change one your code works out.",
        example: `function setup() {
  createCanvas(...canvasSize(1080, 1350));
}`,
      },
    ],
  },
  {
    title: "Time and loops",
    entries: [
      {
        name: "loopLength",
        signature: "loopLength(seconds)",
        summary: "Sets how long one loop of the animation lasts. Call it in `setup()`.",
        params: [["seconds", "The length of one loop."]],
        why: "p5.js animations run forever. A loop length gives `phase()`, `loopNoise()` and exports a place to start over.",
        example: `function setup() {
  createCanvas(...canvasSize(1080, 1080));
  loopLength(6);
}`,
      },
      {
        name: "phase",
        signature: "phase()",
        summary: "How far through the loop you are: 0 at the start, almost 1 at the end, then 0 again. Always 0 without a `loopLength()`.",
        why: "Multiply it by a full turn, or anything else that ends where it began, and the animation loops without a jump. p5.js has no loops to measure.",
        example: `// One full turn per loop, with angleMode(DEGREES)
rotate(phase() * 360);`,
      },
      {
        name: "time",
        signature: "time()",
        summary: "Seconds since the animation started.",
        why: "p5.js’s `millis()` follows the real clock. `time()` follows Tendril’s: it pauses, changes speed and jumps when you scrub, and exported frames are evenly spaced.",
        example: "circle(time() * 50, height / 2, 40);",
      },
      {
        name: "osc",
        signature: "osc(min, max, period)",
        summary: "Swings smoothly from `min` to `max` and back. Short for “oscillate”.",
        params: [
          ["min, max", "The two values to swing between."],
          ["period", "Seconds for the whole trip, there and back. If you leave it out, it’s the loop length, or 2 without one."],
        ],
        why: "In p5.js this takes `map()`, `cos()` and a clock. To keep a loop seamless, use a period that divides evenly into the loop length.",
        example: `// Grows from 40 to 110 and back every 3 seconds
circle(width / 2, height / 2, osc(40, 110, 3));`,
      },
      {
        name: "ease",
        signature: "ease(curve, t)",
        summary: "Bends a steady 0–1 value so motion speeds up and slows down.",
        params: [
          ["curve", "`\"inOut\"`, `\"in\"`, `\"out\"`, `\"inOutCubic\"`, `\"sine\"` or `\"linear\"`."],
          ["t", "A value from 0 to 1, such as `phase()`."],
        ],
        why: "p5.js’s `lerp()` and `map()` move at one speed, which can look mechanical. Easing has to be written by hand.",
        example: `const x = lerp(100, 900, ease("inOut", phase()));
circle(x, height / 2, 60);`,
      },
      {
        name: "loopNoise",
        signature: "loopNoise(x, y, radius)",
        summary: "Smooth noise from 0 to 1 that ends each loop where it started. Needs a `loopLength()`.",
        params: [
          ["x, y", "Where to look in the noise. Different places move differently."],
          ["radius", "How much it changes over a loop. 1 if you leave it out."],
        ],
        why: "p5.js’s `noise()` drifts and never comes back, so a loop made with it jumps. This one walks in a circle through the same noise.",
        example: `const wobble = loopNoise(0, 0, 1) * 100;
circle(width / 2 + wobble, height / 2, 80);`,
      },
    ],
  },
  {
    title: "Randomness",
    entries: [
      {
        name: "seed",
        signature: "seed()",
        summary: "The number this version of the sketch gets its randomness from. The same seed always gives the same picture.",
        why: "p5.js can set a seed with `randomSeed()` but can’t tell you what it is. Tendril sets it for you, for both `random()` and `noise()`.",
        example: `// Sign the print with its seed
text(seed(), 40, height - 40);`,
      },
      {
        name: "chance",
        signature: "chance(amount)",
        summary: "True some of the time, at random.",
        params: [["amount", "How often, from 0 (never) to 1 (always)."]],
        why: "Short for `random() < amount`.",
        example: `// About 3 times in 10
if (chance(0.3)) circle(x, y, 20);`,
      },
    ],
  },
  {
    title: "Data",
    entries: [
      {
        name: "data",
        signature: "data()",
        summary: "The rows of the data file you loaded in Tendril, as a list. Each row has a value for each column. Empty if there’s no data.",
        why: "A shortcut for p5.js’s `rows = await loadJSON(\"data.json\")`, which is what blocks write. That needs an `async` `setup()` and a variable to keep the rows in. `data()` works anywhere, with neither.",
        example: `data().forEach((row, i) => {
  rect(i * 20, height, 16, -row.value);
});`,
      },
    ],
  },
  {
    title: "Deprecated",
    entries: [
      {
        name: "rand",
        signature: "rand(min, max)",
        summary: "A random number from `min` up to, but not including, `max`.",
        why: "`rand()` is deprecated, and a future version of Tendril will remove it. Use p5.js’s `random()` instead. It works the same way and gives the same numbers.",
        deprecated: true,
        example: `// Before
circle(rand(0, width), rand(0, height), 20);
// After
circle(random(0, width), random(0, height), 20);`,
      },
      {
        name: "randInt",
        signature: "randInt(min, max)",
        summary: "A random whole number from `min` up to, but not including, `max`.",
        why: "`randInt()` is deprecated, and a future version of Tendril will remove it. Use p5.js’s `floor(random(min, max))` instead. It gives the same numbers.",
        deprecated: true,
        example: `// Before
let sides = randInt(3, 8);
// After
sides = floor(random(3, 8));`,
      },
      {
        name: "pick",
        signature: "pick(list)",
        summary: "One item from a list, at random.",
        why: "`pick()` is deprecated, and a future version of Tendril will remove it. Use p5.js’s `random(list)` instead. To pick a letter from some text, use `random([...text])`.",
        deprecated: true,
        example: `// Before
fill(pick(P.palette));
// After
fill(random(P.palette));`,
      },
    ],
  },
];

const byName = new Map(RUNTIME.flatMap((g) => g.entries).map((e) => [e.name, e]));

/** The entry for a function, including `params`, the older name for `knobs`. */
export function runtimeEntry(name: string) {
  return byName.get(name === "params" ? "knobs" : name);
}
