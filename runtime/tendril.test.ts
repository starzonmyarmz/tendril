import { describe, expect, test, vi } from "vitest";
import runtimeSource from "./tendril.js?raw";

type Any = any;

interface LoadOptions {
  init?: Record<string, unknown> | null;
  hosted?: boolean;
  p5?: boolean;
  /** The sketch's own code, in the page's inline script. */
  source?: string;
  canvas?: { width: number; height: number; toDataURL: () => string } | null;
  extra?: Record<string, unknown>;
  /** Whether reading localStorage throws, as it does in the app's frame. */
  noStorage?: boolean;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function load(opts: LoadOptions = {}) {
  const posted: Any[] = [];
  const timeouts: Array<() => void> = [];
  const listeners: Record<string, Array<(ev: Any) => void>> = {};
  const hooks: Record<string, (this: Any) => void> = {};
  const calls = { setup: 0, redraw: 0, loop: 0, noLoop: 0, randomSeed: [] as number[], noiseSeed: [] as number[] };
  let looping = true;
  let rng = mulberry32(1);
  const hosted = opts.hosted ?? true;
  const init = opts.init === null ? undefined : { frameId: "f1", ...opts.init };

  const win: Any = {
    __TENDRIL_INIT__: init,
    addEventListener: (type: string, fn: (ev: Any) => void) => (listeners[type] ||= []).push(fn),
    random: (a?: number, b?: number) => {
      const r = rng();
      if (a === undefined) return r;
      if (b === undefined) return r * a;
      return a + r * (b - a);
    },
    randomSeed: (s: number) => {
      calls.randomSeed.push(s);
      rng = mulberry32(s);
    },
    noiseSeed: (s: number) => calls.noiseSeed.push(s),
    noise: (x: number, y: number) => [x, y],
    isLooping: () => looping,
    loop: () => {
      calls.loop++;
      looping = true;
    },
    noLoop: () => {
      calls.noLoop++;
      looping = false;
    },
    redraw: () => calls.redraw++,
    pixelDensity: () => 1,
    setup: () => calls.setup++,
    ...opts.extra,
  };
  if (opts.noStorage)
    Object.defineProperty(win, "localStorage", {
      configurable: true,
      get: () => {
        throw new Error("SecurityError");
      },
    });
  win.parent = hosted ? { postMessage: (m: Any) => posted.push(m) } : win;
  const fn: Any = { _svgCaptureAdapters: () => ({}) };
  if (opts.p5) win.p5 = { registerAddon: (addon: Any) => addon(win.p5, fn, hooks) };

  const canvas = opts.canvas ?? null;
  const document = { querySelector: (sel: string) => (sel === "canvas" ? canvas : null), scripts: [{ src: "p5.min.js", textContent: "" }, { src: "", textContent: opts.source ?? "" }] };
  const clock = { now: 1000 };
  const performance = { now: () => clock.now };
  new Function("window", "document", "setTimeout", "console", "performance", runtimeSource)(win, document, (fn: () => void) => timeouts.push(fn), console, performance);

  const send = (m: Record<string, unknown>) => listeners.message.forEach((fn) => fn({ data: { source: "tendril-host", ...m } }));
  const sent = (type: string) => posted.filter((m) => m.type === type);
  return { fn, clock, win, posted, sent, send, listeners, hooks, calls, timeouts, isLooping: () => looping, setLooping: (v: boolean) => (looping = v) };
}

describe("exports", () => {
  test("installs the API on window and as a tendril object, without hosted and mode globals", () => {
    const { win } = load();
    for (const name of ["knobs", "params", "seed", "rand", "randInt", "pick", "chance", "time", "phase", "loopLength", "loopNoise", "osc", "ease", "canvasSize", "data"]) {
      expect(win[name]).toBeTypeOf("function");
      expect(win.tendril[name]).toBe(win[name]);
    }
    expect(win.hosted).toBeUndefined();
    expect(win.mode).toBeUndefined();
  });

  test("is hosted only with a frame id and a distinct parent window", () => {
    expect(load().win.tendril.hosted).toBe(true);
    expect(load({ hosted: false }).win.tendril.hosted).toBe(false);
    expect(load({ init: null }).win.tendril.hosted).toBe(false);
  });

  test("defaults to live mode and reads the mode from init", () => {
    expect(load().win.tendril.mode).toBe("live");
    expect(load({ init: { mode: "thumbnail" } }).win.tendril.mode).toBe("thumbnail");
  });
});

describe("knobs", () => {
  const normalize = (spec: unknown, key = "x") => {
    const t = load();
    t.win.knobs({ [key]: spec });
    return t.sent("schema")[0].schema[key];
  };

  test("turns a positive number into a range from 0 to double the value", () => {
    expect(normalize(5)).toEqual({ type: "range", min: 0, max: 10, value: 5, step: 0.05, label: "X" });
  });

  test("turns a negative number into a range mirrored around zero", () => {
    expect(normalize(-4)).toMatchObject({ type: "range", min: -8, max: 8, value: -4 });
  });

  test("gives zero a range from 0 to 1", () => {
    expect(normalize(0)).toMatchObject({ type: "range", min: 0, max: 1, value: 0 });
  });

  test("recognizes booleans, hex colors and palettes", () => {
    expect(normalize(true)).toMatchObject({ type: "bool", value: true });
    expect(normalize("#abc")).toMatchObject({ type: "color", value: "#abc" });
    expect(normalize("#aabbccdd")).toMatchObject({ type: "color" });
    expect(normalize(["#fff", "#000000"])).toMatchObject({ type: "palette", value: ["#fff", "#000000"] });
  });

  test("treats other strings and mixed arrays as choices", () => {
    expect(normalize("solid")).toMatchObject({ type: "choice", options: ["solid"], value: "solid" });
    expect(normalize(["a", "#fff"])).toMatchObject({ type: "choice", options: ["a", "#fff"], value: "a" });
  });

  test("does not treat a malformed hex string as a color", () => {
    expect(normalize("#ggg").type).toBe("choice");
    expect(normalize("#abcd").type).toBe("choice");
  });

  test("fills in an object spec's missing pieces", () => {
    expect(normalize({ min: 1, max: 3 })).toMatchObject({ type: "range", value: 2 });
    expect(normalize({ options: ["a", "b"] })).toMatchObject({ type: "choice", value: "a" });
    expect(normalize({ value: false })).toMatchObject({ type: "bool" });
    expect(normalize({ value: "#123456" })).toMatchObject({ type: "color" });
    expect(normalize({ value: ["#111111"] })).toMatchObject({ type: "palette" });
    expect(normalize({ type: "palette" }).value).toEqual(["#1a1917", "#f4f2ee"]);
    expect(normalize({ value: 7 })).toMatchObject({ min: 0, max: 14 });
    expect(normalize({ type: "int", min: 0, max: 10, value: 3 }).step).toBe(1);
  });

  test("keeps explicit labels and does not mutate the caller's spec", () => {
    const spec = { value: 1, min: 0, max: 2, label: "Mine" };
    expect(normalize(spec).label).toBe("Mine");
    expect(spec).toEqual({ value: 1, min: 0, max: 2, label: "Mine" });
  });

  test("makes readable labels from camelCase, snake_case and kebab-case keys", () => {
    expect(normalize(1, "dotSize").label).toBe("Dot Size");
    expect(normalize(1, "line_weight").label).toBe("Line weight");
    expect(normalize(1, "bg-color").label).toBe("Bg color");
  });

  test("picks a step of about 1/200 of the span, rounded to 1, 2 or 5", () => {
    expect(normalize({ min: 0, max: 1, value: 0.5 }).step).toBe(0.005);
    expect(normalize({ min: 0, max: 100, value: 50 }).step).toBe(0.5);
    expect(normalize({ min: 0, max: 1000, value: 5 }).step).toBe(5);
    expect(normalize({ min: 0, max: 360, value: 5 }).step).toBe(2);
    expect(normalize({ min: 3, max: 3, value: 3 }).step).toBe(0.01);
  });

  test("params is the older name for knobs", () => {
    const { win, sent } = load();
    expect(win.params).toBe(win.knobs);
    expect(win.params({ size: 3 })).toEqual({ size: 3 });
    expect(sent("schema")[0].schema.size.value).toBe(3);
  });

  test("returns a live object holding the defaults", () => {
    const { win } = load();
    const p = win.knobs({ size: 12, fill: "#ff0000", on: true });
    expect(p).toEqual({ size: 12, fill: "#ff0000", on: true });
  });

  test("uses host-provided initial values over defaults and ignores unknown keys", () => {
    const { win } = load({ init: { params: { size: 99, ghost: 1 } } });
    const p = win.knobs({ size: 12, other: 3 });
    expect(p).toEqual({ size: 99, other: 3 });
  });

  test("accepts falsy initial values", () => {
    const { win } = load({ init: { params: { on: false, n: 0 } } });
    expect(win.knobs({ on: true, n: 5 })).toEqual({ on: false, n: 0 });
  });

  test("tolerates a missing schema", () => {
    const { win, sent } = load();
    expect(win.knobs()).toEqual({});
    expect(sent("schema")[0].schema).toEqual({});
  });

  test("tells the host about the schema and the base values", () => {
    const { win, sent } = load({ init: { params: { size: 4 } } });
    win.knobs({ size: 12 });
    expect(sent("schema")).toEqual([
      expect.objectContaining({ source: "tendril-sketch", frameId: "f1", values: { size: 4 }, schema: { size: expect.objectContaining({ type: "range", value: 12 }) } }),
    ]);
  });

  test("posts nothing and schedules the standalone panel once when not hosted", () => {
    const t = load({ hosted: false });
    t.win.knobs({ a: 1 });
    t.win.knobs({ b: 2 });
    expect(t.posted).toEqual([]);
    expect(t.timeouts).toHaveLength(1);
  });

  test("does not build the standalone panel inside the host", () => {
    const t = load();
    t.win.knobs({ a: 1 });
    expect(t.timeouts).toHaveLength(0);
  });
});

describe("knobs that depend on the canvas", () => {
  /** A sketch whose setup makes a canvas `size` wide, run the way p5 runs it. */
  const run = (schema: (win: Any) => Any, { size = [400, 300], setup, ...opts }: LoadOptions & { size?: number[]; setup?: (win: Any) => void } = {}) => {
    const t = load({ p5: true, ...opts });
    const canvas = { size };
    t.win.createCanvas = (w: number, h: number) => void Object.assign(t.win, { width: w, height: h });
    t.win.setup = setup ? () => setup(t.win) : () => t.win.createCanvas(...canvas.size);
    const p = t.win.knobs(schema(t.win));
    const p5 = { noLoop: vi.fn(), loop: vi.fn(), randomSeed: vi.fn(), noiseSeed: vi.fn(), width: 0, height: 0 };
    const start = () => {
      t.hooks.presetup.call(p5);
      t.win.setup();
      t.hooks.postsetup.call(p5);
    };
    return { ...t, p, canvas, start };
  };

  test("are worked out when setup makes the canvas, in the order they're written", () => {
    const t = run((win) => ({ x: { min: 0, max: () => win.width, value: () => win.width / 2 }, size: 10 }));
    expect(t.sent("schema")).toEqual([]);
    t.start();
    expect(t.p).toEqual({ x: 200, size: 10 });
    expect(Object.keys(t.sent("schema")[0].schema)).toEqual(["x", "size"]);
    expect(t.sent("schema")[0].schema.x).toMatchObject({ type: "range", min: 0, max: 400, value: 200, computed: true });
  });

  test("are ready for the lines of setup after createCanvas", () => {
    let seen: unknown;
    const t = run((win) => ({ x: () => win.width }), {
      setup: (win) => {
        win.createCanvas(400, 300);
        seen = win.tendril.knobs({}).x;
      },
    });
    t.start();
    expect(seen).toBe(400);
  });

  test("a function on its own is shorthand like the value it gives", () => {
    const t = run((win) => ({ x: () => win.width }));
    t.start();
    expect(t.sent("schema")[0].schema.x).toMatchObject({ type: "range", min: 0, max: 800, value: 400 });
  });

  test("round whole-number knobs and keep the value in range", () => {
    const t = run((win) => ({ a: { type: "int", min: 0, max: () => win.width, value: () => win.width / 2 }, b: { min: 0, max: () => win.width, value: 2000 } }), { size: [401, 300] });
    t.start();
    expect(t.p).toEqual({ a: 201, b: 401 });
  });

  test("keep a saved value", () => {
    const t = run((win) => ({ x: { min: 0, max: () => win.width, value: () => win.width / 2 } }), { init: { params: { x: 30 } } });
    t.start();
    expect(t.p).toEqual({ x: 30 });
    expect(t.sent("schema")[0].schema.x.value).toBe(200);
  });

  test("follow a new canvas size unless the knob was moved", () => {
    const t = run((win) => ({ x: () => win.width, y: () => win.height }));
    t.start();
    t.send({ type: "setKnobs", values: { y: 5 } });
    expect(t.sent("schema")).toHaveLength(1);
    t.canvas.size = [600, 600];
    t.send({ type: "restart" });
    expect(t.p).toEqual({ x: 600, y: 5 });
    expect(t.sent("schema")).toHaveLength(2);
  });

  test("are worked out even when setup never makes a canvas", () => {
    const t = run(() => ({ x: () => 7 }), { setup: () => undefined });
    t.start();
    expect(t.p).toEqual({ x: 7 });
    expect(t.sent("ready")[0].schema.x.value).toBe(7);
  });

  test("a plain knob added once there's a canvas is reported too", () => {
    const t = run((win) => ({ x: () => win.width }));
    t.start();
    t.win.knobs({ extra: 5 });
    expect(t.sent("schema")).toHaveLength(2);
    expect(Object.keys(t.sent("schema").at(-1).schema)).toEqual(["x", "extra"]);
  });

  describe("width without a function", () => {
    const hint = "width isn’t known until setup() makes the canvas. In knobs(), write () => width instead.";
    const messageFor = (source: string, message: string) => {
      const t = load({ source });
      t.listeners.error[0]({ message, lineno: 1 });
      return t.sent("error")[0].message;
    };

    test.each(["Uncaught ReferenceError: width is not defined", "ReferenceError: Can't find variable: width", "Script error."])("says how to write it when the browser says %s", (message) => {
      expect(messageFor("const P = knobs({\n  y: { min: 0, max: () => height, value: 1 },\n  x: { min: 0, max: width / 2, value: 1 },\n});", message)).toBe(hint);
    });

    test("says how to write another knob", () => {
      const source = "const P = knobs({\n  size: 10,\n  gap: { min: 0, max: P.size, value: 1 },\n});";
      const hint = "P.size isn’t known until knobs() is done. In knobs(), write () => P.size instead.";
      for (const message of ["Uncaught ReferenceError: Cannot access 'P' before initialization", "Script error."]) expect(messageFor(source, message)).toBe(hint);
    });

    test("other errors are passed on as they are", () => {
      expect(messageFor("const P = knobs({ width: 10, x: { min: 0, max: () => width, value: 1 } });\nnope();", "Script error.")).toBe("Script error.");
      expect(messageFor("const P = knobs({ x: width });", "oops")).toBe("oops");
      const t = load({ source: "const P = knobs({ x: width });" });
      t.win.knobs({ x: 1 });
      t.listeners.error[0]({ message: "Script error.", lineno: 1 });
      expect(t.sent("error")[0].message).toBe("Script error.");
    });

    test("leaves width undefined, so a sketch can check for it or have its own", () => {
      expect("width" in load().win).toBe(false);
    });
  });
});

describe("knobs that depend on other knobs", () => {
  const started = (schema: (p: () => Any) => Any, init: Record<string, unknown> = {}) => {
    const t = load({ init, p5: true });
    const p5 = { noLoop: vi.fn(), loop: vi.fn(), randomSeed: vi.fn(), noiseSeed: vi.fn(), width: 0, height: 0 };
    let p: Any;
    p = t.win.knobs(schema(() => p));
    t.hooks.presetup.call(p5);
    t.win.setup();
    t.hooks.postsetup.call(p5);
    const setKnobs = (values: Any) => t.send({ type: "setKnobs", values });
    return { ...t, p, setKnobs, schema: () => t.sent("schema").at(-1).schema };
  };
  const jitter = (p: () => Any) => ({ jitter: { min: 0, max: () => p().offset, value: 0 }, offset: { type: "int", min: 0, max: 300, value: 200 } });

  test("follow the other knob, even one written after them", () => {
    const t = started(jitter);
    expect(t.schema().jitter.max).toBe(200);
    expect(Object.keys(t.schema())).toEqual(["jitter", "offset"]);
    t.setKnobs({ offset: 120 });
    expect(t.schema().jitter.max).toBe(120);
  });

  test("work through a chain of knobs written in any order", () => {
    const t = started((p) => ({ a: { min: 0, max: () => p().b, value: () => p().b / 2 }, b: { min: 0, max: 100, value: () => p().c * 2 }, c: 20 }));
    expect(t.p).toEqual({ a: 20, b: 40, c: 20 });
    t.setKnobs({ c: 30 });
    expect(t.p).toEqual({ a: 30, b: 60, c: 30 });
  });

  test("draw inside a smaller range, and get the value someone set back when it grows", () => {
    const t = started(jitter);
    t.setKnobs({ jitter: 150 });
    t.setKnobs({ offset: 100 });
    expect(t.p.jitter).toBe(100);
    t.setKnobs({ offset: 200 });
    expect(t.p.jitter).toBe(150);
  });

  test("use a saved value of the other knob", () => {
    expect(started(jitter, { params: { offset: 50, jitter: 10 } }).schema().jitter.max).toBe(50);
  });

  test("ignore the other knob's animation, so the range holds still", () => {
    const t = started(jitter, { animations: { offset: { kind: "oscillate", from: 0, to: 10 } } });
    expect(t.p.offset).toBe(0);
    expect(t.schema().jitter.max).toBe(200);
  });

  test("stay in range while they're animated", () => {
    const t = started(jitter, { time: 1, animations: { jitter: { kind: "oscillate", from: 0, to: 200, period: 2 } } });
    expect(t.p.jitter).toBe(200);
    t.setKnobs({ offset: 50 });
    expect(t.p.jitter).toBe(50);
  });

  test("that depend on each other say so, and leave plain values behind", () => {
    const t = started((p) => ({ a: { min: 0, max: () => p().b, value: 1 }, b: { min: 0, max: () => p().a, value: 1 } }));
    expect(t.sent("error")[0].message).toBe("The knobs a and b depend on each other. Give one of them a number instead.");
    expect(t.p).toEqual({ a: 0, b: 0 });
    const self = started((p) => ({ a: { min: 0, max: () => p().a, value: 1 } }));
    expect(self.sent("error")[0].message).toBe("The knob a depends on itself. Give it a number instead.");
  });

  test("the panel outside Tendril moves their sliders", () => {
    const controls: Record<string, Any> = {};
    const shown: Record<string, () => Any> = {};
    const controller = (key: string) => {
      const c: Any = {};
      for (const m of ["name", "onChange", "onFinishChange", "min", "max", "step", "updateDisplay"]) c[m] = vi.fn(() => c);
      return (controls[key] = c);
    };
    class GUI {
      add(object: Any, key: string) {
        shown[key] = () => object[key];
        return controller(key);
      }
      controllersRecursive() {
        return [];
      }
    }
    const t = load({ hosted: false, p5: true, extra: { lil: { GUI } } });
    const p = t.win.knobs(jitter(() => p));
    const p5 = { noLoop: vi.fn(), loop: vi.fn(), randomSeed: vi.fn(), noiseSeed: vi.fn() };
    t.hooks.presetup.call(p5);
    t.hooks.postsetup.call(p5);
    t.timeouts.forEach((fn) => fn());
    t.send({ type: "setKnobs", values: { jitter: 150, offset: 90 } });
    expect(controls.jitter.max).toHaveBeenLastCalledWith(90);
    expect(controls.jitter.updateDisplay).toHaveBeenCalled();
    expect(shown.jitter()).toBe(90);
    t.send({ type: "setKnobs", values: { offset: 200 } });
    expect(shown.jitter()).toBe(150);
  });
});

describe("host messages that change knobs", () => {
  test("setKnobs updates the live values and re-runs setup", () => {
    const t = load();
    const p = t.win.knobs({ size: 10, color: "#ff0000" });
    t.send({ type: "setKnobs", values: { size: 20 } });
    expect(p).toEqual({ size: 20, color: "#ff0000" });
    expect(t.calls.setup).toBe(1);
  });

  test("setKnobs reseeds before running setup so each run starts from the same random sequence", () => {
    const t = load({ init: { seed: 42 } });
    t.win.knobs({ size: 10 });
    t.send({ type: "setKnobs", values: { size: 20 } });
    expect(t.calls.randomSeed).toEqual([42]);
    expect(t.calls.noiseSeed).toEqual([42]);
  });

  test("setKnobs redraws when the sketch is not looping", () => {
    const t = load();
    t.setLooping(false);
    t.win.knobs({ size: 10 });
    t.send({ type: "setKnobs", values: { size: 20 } });
    expect(t.calls.redraw).toBe(1);
  });

  test("setKnobs resumes a looping sketch and does not redraw by hand", () => {
    const t = load();
    t.win.knobs({ size: 10 });
    t.send({ type: "setKnobs", values: { size: 20 } });
    expect(t.isLooping()).toBe(true);
    expect(t.calls.redraw).toBe(0);
  });

  test("setKnobs does not resume a paused sketch", () => {
    const t = load({ init: { paused: true } });
    t.setLooping(false);
    t.win.knobs({ size: 10 });
    t.send({ type: "setKnobs", values: { size: 20 } });
    expect(t.calls.loop).toBe(0);
    expect(t.calls.redraw).toBe(1);
  });

  test("setKnobs ignores a missing values object", () => {
    const t = load();
    const p = t.win.knobs({ size: 10 });
    t.send({ type: "setKnobs" });
    expect(p.size).toBe(10);
  });

  test("an error thrown by setup is reported to the host instead of escaping", () => {
    const t = load();
    t.win.setup = () => {
      throw new Error("boom");
    };
    t.win.knobs({ size: 10 });
    t.send({ type: "setKnobs", values: { size: 20 } });
    expect(t.sent("error")).toEqual([expect.objectContaining({ message: "boom" })]);
  });

  const chromium = "Error: oops\n    at helper (sketch.js:7:3)\n    at draw (sketch.js:10:3)\n    at http://x/tendril.js:523:52";
  const webkit = "@http://x/tendril.js:534:84\nhelper@about:srcdoc:22:7\ndraw@about:srcdoc:25:9";

  test.each([
    ["Chromium's stack", { filename: "http://x/vendor/p5.min.js", lineno: 3, error: { stack: chromium } }, 7],
    ["WebKit's stack", { filename: "", lineno: 0, error: { stack: webkit } }, 7],
    ["where the code stopped parsing", { filename: "about:srcdoc", lineno: 20, error: { stack: "SyntaxError: oops" } }, 5],
    ["nothing but “Script error.”", { filename: "", lineno: 0 }, undefined],
    ["an error outside the sketch", { filename: "http://x/vendor/p5.min.js", lineno: 3 }, undefined],
  ])("a window error's line of sketch.js comes from %s", (_, ev, line) => {
    const t = load({ init: { codeLine: 16 } });
    t.listeners.error[0]({ message: "oops", ...ev });
    expect(t.sent("error")).toEqual([expect.objectContaining({ message: "oops", line })]);
  });
});

describe("messages", () => {
  test("ignores messages that are not from the host", () => {
    const t = load();
    t.win.knobs({ size: 10 });
    const fn = t.listeners.message[0];
    fn({ data: null });
    fn({ data: "setKnobs" });
    fn({ data: { source: "other", type: "pause" } });
    fn({ data: { type: "pause" } });
    expect(t.calls.noLoop).toBe(0);
  });

  test("ignores unknown message types", () => {
    const t = load();
    expect(() => t.send({ type: "nope" })).not.toThrow();
  });

  test("pause stops the loop and play resumes it", () => {
    const t = load();
    t.send({ type: "pause" });
    expect(t.isLooping()).toBe(false);
    t.send({ type: "play" });
    expect(t.isLooping()).toBe(true);
  });

  test("step moves time by dt in the given direction and never below zero", () => {
    const t = load();
    t.send({ type: "step", dt: 0.5 });
    expect(t.win.time()).toBe(0.5);
    t.send({ type: "step" });
    expect(t.win.time()).toBeCloseTo(0.5 + 1 / 60);
    t.send({ type: "step", dt: 10, direction: -1 });
    expect(t.win.time()).toBe(0);
    expect(t.calls.redraw).toBe(3);
  });

  test("setTime clamps to zero and redraws, or re-runs setup when asked to replay", () => {
    const t = load();
    t.send({ type: "setTime", time: 3 });
    expect(t.win.time()).toBe(3);
    t.send({ type: "setTime", time: -5 });
    expect(t.win.time()).toBe(0);
    expect(t.calls.redraw).toBe(2);
    expect(t.calls.setup).toBe(0);
    t.send({ type: "setTime", time: 1, replay: true });
    expect(t.calls.setup).toBe(1);
  });

  test("setSeed changes the seed, rewinds time and reseeds", () => {
    const t = load({ init: { seed: 1 } });
    t.send({ type: "setTime", time: 4 });
    t.send({ type: "setSeed", seed: 77 });
    expect(t.win.seed()).toBe(77);
    expect(t.win.time()).toBe(0);
    expect(t.calls.randomSeed).toEqual([77]);
    expect(t.calls.setup).toBe(1);
  });

  test("restart rewinds time and re-runs setup", () => {
    const t = load();
    t.send({ type: "setTime", time: 4 });
    t.send({ type: "restart" });
    expect(t.win.time()).toBe(0);
    expect(t.calls.setup).toBe(1);
  });

  test("renderFrame pauses at the requested time and sends back the canvas", () => {
    const canvas = { width: 400, height: 300, toDataURL: () => "data:image/png;base64,AAA" };
    const t = load({ canvas });
    t.send({ type: "renderFrame", time: 2.5, requestId: 9 });
    expect(t.win.time()).toBe(2.5);
    expect(t.isLooping()).toBe(false);
    expect(t.sent("frame")).toEqual([
      expect.objectContaining({ dataUrl: "data:image/png;base64,AAA", requestId: 9, width: 400, height: 300 }),
    ]);
  });

  test("renderFrame evaluates animations at that time", () => {
    const canvas = { width: 1, height: 1, toDataURL: () => "" };
    const t = load({ canvas, init: { animations: { a: { kind: "oscillate", from: 0, to: 10, period: 4 } } } });
    const p = t.win.knobs({ a: 5 });
    t.send({ type: "renderFrame", time: 2, requestId: 1 });
    expect(p.a).toBeCloseTo(10);
  });

  test("capture at a new scale re-runs setup and restores the old density afterward", () => {
    const canvas = { width: 800, height: 800, toDataURL: () => "data:x" };
    const density: number[] = [];
    let current = 1;
    const t = load({
      canvas,
      extra: {
        pixelDensity: (d?: number) => {
          if (d === undefined) return current;
          current = d;
          density.push(d);
        },
      },
    });
    t.send({ type: "capture", scale: 2, requestId: 5 });
    expect(density).toEqual([2, 1]);
    expect(t.calls.setup).toBe(2);
    expect(t.sent("frame")).toEqual([expect.objectContaining({ requestId: 5, dataUrl: "data:x" })]);
  });

  test("capture reports a failure instead of throwing", () => {
    const t = load({ canvas: null, extra: { pixelDensity: () => 1 } });
    t.send({ type: "capture", requestId: 3 });
    expect(t.sent("frame")).toEqual([expect.objectContaining({ requestId: 3, error: expect.any(String) })]);
  });

  test("capture at a given time restores the previous time", () => {
    const canvas = { width: 1, height: 1, toDataURL: () => "x" };
    const t = load({ canvas, extra: { pixelDensity: () => 1 } });
    t.send({ type: "setTime", time: 1 });
    t.send({ type: "capture", time: 5, requestId: 1 });
    expect(t.win.time()).toBe(1);
  });

  test("capture resumes a looping live sketch but leaves a paused one stopped", () => {
    const canvas = { width: 1, height: 1, toDataURL: () => "x" };
    const live = load({ canvas, extra: { pixelDensity: () => 1 } });
    live.send({ type: "capture", requestId: 1 });
    expect(live.isLooping()).toBe(true);
    const paused = load({ canvas, init: { paused: true }, extra: { pixelDensity: () => 1 } });
    paused.setLooping(false);
    paused.send({ type: "capture", requestId: 1 });
    expect(paused.isLooping()).toBe(false);
  });

  describe("wait for p5, which draws a moment after redraw() is called", () => {
    const setup = () => {
      const canvas = { width: 1, height: 1, toDataURL: () => "" };
      const t = load({ canvas });
      let drawn = 0;
      canvas.toDataURL = () => `drawn ${drawn}`;
      t.win.redraw = async () => {
        await Promise.resolve();
        drawn++;
      };
      return t;
    };

    test("before sending a frame", async () => {
      const t = setup();
      t.send({ type: "renderFrame", time: 1, requestId: 1 });
      expect(t.sent("frame")).toEqual([]);
      await vi.waitFor(() => expect(t.sent("frame")).toEqual([expect.objectContaining({ dataUrl: "drawn 1" })]));
    });

    test("before sending a capture and starting the loop again", async () => {
      const t = setup();
      t.send({ type: "capture", scale: 2, requestId: 1 });
      expect(t.isLooping()).toBe(false);
      await vi.waitFor(() => expect(t.isLooping()).toBe(true));
      expect(t.sent("frame")).toEqual([expect.objectContaining({ dataUrl: "drawn 1" })]);
    });

    test("and say when drawing a frame fails", async () => {
      const t = setup();
      t.win.redraw = () => Promise.reject(new Error("boom"));
      t.send({ type: "renderFrame", time: 1, requestId: 3 });
      await vi.waitFor(() => expect(t.sent("frame")).toEqual([expect.objectContaining({ requestId: 3, error: "boom" })]));
    });
  });

  test("restarting a sketch with an async setup draws once setup is done", async () => {
    const t = load();
    t.setLooping(false);
    let loaded!: () => void;
    t.win.setup = () => new Promise<void>((r) => (loaded = r));
    t.send({ type: "restart" });
    expect(t.calls.redraw).toBe(0);
    loaded();
    await vi.waitFor(() => expect(t.calls.redraw).toBe(1));
  });
});

describe("seeded randomness", () => {
  const sequence = (t: ReturnType<typeof load>, n = 6) => Array.from({ length: n }, () => t.win.randInt(1000));

  test("seed() returns the host's seed", () => {
    expect(load({ init: { seed: 123 } }).win.seed()).toBe(123);
    expect(load({ init: { seed: 0 } }).win.seed()).toBe(0);
  });

  test("picks a whole-number seed when the host gives none", () => {
    const s = load({ init: {} }).win.seed();
    expect(Number.isInteger(s)).toBe(true);
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThan(100000);
  });

  test("the same seed replays the same sequence after a restart", () => {
    const t = load({ init: { seed: 5 } });
    t.send({ type: "restart" });
    const first = sequence(t);
    t.send({ type: "restart" });
    expect(sequence(t)).toEqual(first);
  });

  test("a different seed gives a different sequence", () => {
    const t = load({ init: { seed: 5 } });
    t.send({ type: "restart" });
    const first = sequence(t);
    t.send({ type: "setSeed", seed: 6 });
    expect(sequence(t)).not.toEqual(first);
  });

  test("setKnobs restarts from the same random sequence", () => {
    const t = load({ init: { seed: 9 } });
    t.win.knobs({ n: 1 });
    t.send({ type: "setKnobs", values: { n: 2 } });
    const first = sequence(t);
    t.send({ type: "setKnobs", values: { n: 3 } });
    expect(sequence(t)).toEqual(first);
  });

  test("rand with no arguments returns a value in [0, 1)", () => {
    const { win } = load();
    for (let i = 0; i < 50; i++) {
      const r = win.rand();
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(1);
    }
  });

  test("rand scales by one or two arguments", () => {
    const { win } = load();
    for (let i = 0; i < 50; i++) {
      expect(win.rand(10)).toBeLessThan(10);
      const r = win.rand(5, 7);
      expect(r).toBeGreaterThanOrEqual(5);
      expect(r).toBeLessThan(7);
    }
  });

  test("rand of an array picks one of its items", () => {
    const { win } = load();
    for (let i = 0; i < 20; i++) expect(["a", "b", "c"]).toContain(win.rand(["a", "b", "c"]));
  });

  test("randInt returns whole numbers, from 0 with one argument and from the first with two", () => {
    const { win } = load();
    for (let i = 0; i < 100; i++) {
      const a = win.randInt(3);
      expect([0, 1, 2]).toContain(a);
      const b = win.randInt(10, 13);
      expect([10, 11, 12]).toContain(b);
    }
  });

  test("randInt covers every value in its range", () => {
    const { win } = load();
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++) seen.add(win.randInt(4));
    expect([...seen].sort()).toEqual([0, 1, 2, 3]);
  });

  test("randInt handles negative ranges", () => {
    const { win } = load();
    for (let i = 0; i < 100; i++) {
      const n = win.randInt(-3, 0);
      expect([-3, -2, -1]).toContain(n);
    }
  });
});

describe("deprecated functions", () => {
  test("say so once each in the browser's console, and still work", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { win } = load({ hosted: false });
    for (let i = 0; i < 3; i++) expect(["a", "b"]).toContain(win.pick(["a", "b"]));
    win.randInt(4);
    win.chance(0.5);
    expect(warn.mock.calls.map(([text]) => text.split(" ")[0])).toEqual(["pick()", "randInt()"]);
    warn.mockRestore();
  });

  test("stay quiet in Tendril, which says so itself", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    load().win.rand(4);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe("pick and chance edges", () => {
  const withRandom = (value: number) => load({ extra: { random: (a?: number) => (a === undefined ? value : value * a) } }).win;

  test("pick returns the first item when the random value is 0", () => {
    expect(withRandom(0).pick(["a", "b", "c"])).toBe("a");
  });

  test("pick returns the last item when the random value is just under 1", () => {
    expect(withRandom(0.999999).pick(["a", "b", "c"])).toBe("c");
  });

  test("pick of a one-item list always returns it", () => {
    expect(withRandom(0.5).pick(["only"])).toBe("only");
  });

  test("pick of an empty list returns undefined", () => {
    expect(withRandom(0.5).pick([])).toBeUndefined();
  });

  test("pick reaches every item of a list over many draws", () => {
    const { win } = load();
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) seen.add(win.pick(["a", "b", "c", "d"]));
    expect(seen.size).toBe(4);
  });

  test("chance(0) is never true and chance(1) is always true", () => {
    for (const r of [0, 0.5, 0.999999]) {
      expect(withRandom(r).chance(0)).toBe(false);
      expect(withRandom(r).chance(1)).toBe(true);
    }
  });

  test("chance compares strictly below the probability", () => {
    expect(withRandom(0.5).chance(0.5)).toBe(false);
    expect(withRandom(0.49).chance(0.5)).toBe(true);
  });

  test("chance treats out-of-range probabilities as never or always", () => {
    expect(withRandom(0).chance(-1)).toBe(false);
    expect(withRandom(0.999).chance(2)).toBe(true);
  });

  test("chance(0.25) is true for roughly a quarter of draws", () => {
    const { win } = load({ init: { seed: 3 } });
    win.randomSeed(3);
    let hits = 0;
    for (let i = 0; i < 4000; i++) if (win.chance(0.25)) hits++;
    expect(hits / 4000).toBeGreaterThan(0.2);
    expect(hits / 4000).toBeLessThan(0.3);
  });
});

describe("canvasSize", () => {
  test("defaults to 800 by 800", () => {
    expect(load().win.canvasSize()).toEqual([800, 800]);
  });

  test("returns the sketch's own size when the host gives none", () => {
    expect(load().win.canvasSize(1200, 600)).toEqual([1200, 600]);
  });

  test("fills in a missing height with the default", () => {
    expect(load().win.canvasSize(500)).toEqual([500, 800]);
  });

  test("lets the host's size override the sketch's", () => {
    expect(load({ init: { size: [300, 400] } }).win.canvasSize(1200, 600)).toEqual([300, 400]);
  });

  test("returns a copy that callers can change safely", () => {
    const { win } = load({ init: { size: [300, 400] } });
    win.canvasSize()[0] = 1;
    expect(win.canvasSize()).toEqual([300, 400]);
  });

  test("ignores a null host size", () => {
    expect(load({ init: { size: null } }).win.canvasSize(10, 20)).toEqual([10, 20]);
  });
});

describe("a canvas size that isn't a number", () => {
  const withCanvas = (init: Record<string, unknown> = {}) => {
    const made = { createCanvas: vi.fn(), resizeCanvas: vi.fn() };
    const t = load({ p5: true, init, extra: made });
    const p5 = { noLoop: vi.fn(), randomSeed: vi.fn(), noiseSeed: vi.fn() };
    const setup = (fn: (win: Any) => void) => {
      t.win.setup = () => fn(t.win);
      t.hooks.presetup.call(p5);
      return () => t.win.setup();
    };
    return { ...t, made, setup };
  };

  test.each([
    ["height", (win: Any) => win.createCanvas(...win.canvasSize(1080, { size: 4 }))],
    ["width", (win: Any) => win.createCanvas(...win.canvasSize("#ff0000", 1080))],
    ["height", (win: Any) => win.createCanvas(1080, { size: 4 })],
    ["height", (win: Any) => win.createCanvas(1080)],
    ["width", (win: Any) => win.createCanvas([400, 400])],
    ["height", (win: Any) => win.resizeCanvas(1080, NaN)],
    ["width", (win: Any) => win.createCanvas(null, 1080)],
    ["height", (win: Any) => win.createCanvas(1080, "")],
  ])("says the %s needs to be one", (side, make) => {
    const t = withCanvas();
    expect(t.setup(make)).toThrow();
    expect(t.sent("error").map((m) => m.message)).toEqual([`The canvas ${side} needs to be a number, such as 800.`]);
    expect(t.made.createCanvas).not.toHaveBeenCalled();
    expect(t.made.resizeCanvas).not.toHaveBeenCalled();
  });

  test("is fine when it's a number in quotes, which p5 accepts", () => {
    const t = withCanvas();
    t.setup((win) => {
      win.createCanvas(...win.canvasSize("500", "300"));
      win.resizeCanvas("600", 0);
    })();
    expect(t.made.createCanvas).toHaveBeenCalledWith("500", "300");
    expect(t.made.resizeCanvas).toHaveBeenCalledWith("600", 0);
    expect(t.sent("error")).toEqual([]);
  });

  test("doesn't matter when the host sets the size", () => {
    const t = withCanvas({ size: [300, 400] });
    t.setup((win) => win.createCanvas(...win.canvasSize(1080, { size: 4 })))();
    expect(t.made.createCanvas).toHaveBeenCalledWith(300, 400);
    expect(t.sent("error")).toEqual([]);
  });
});

describe("data", () => {
  test("returns the host's data", () => {
    expect(load({ init: { data: [{ a: 1 }] } }).win.data()).toEqual([{ a: 1 }]);
  });

  test("falls back to the TENDRIL_DATA global, read when asked", () => {
    const { win } = load();
    expect(win.data()).toEqual([]);
    win.TENDRIL_DATA = [{ b: 2 }];
    expect(win.data()).toEqual([{ b: 2 }]);
  });

  test("prefers the host's data over the global", () => {
    const { win } = load({ init: { data: [1] } });
    win.TENDRIL_DATA = [2];
    expect(win.data()).toEqual([1]);
  });

  test("returns an empty array when there is no data", () => {
    expect(load().win.data()).toEqual([]);
  });
});

describe("loadJSON", () => {
  const loader = (opts: LoadOptions = {}) => {
    const fetched = vi.fn(async () => "fetched");
    const t = load({ p5: true, ...opts, extra: { loadJSON: fetched } });
    t.hooks.presetup.call({ noLoop: vi.fn(), randomSeed: vi.fn(), noiseSeed: vi.fn() });
    return { ...t, fetched };
  };

  test.each(["data.json", "./data.json"])("gives the sketch's data for %s without fetching it", async (path) => {
    const { win, fetched } = loader({ init: { data: [{ a: 1 }] } });
    await expect(win.loadJSON(path)).resolves.toEqual([{ a: 1 }]);
    expect(fetched).not.toHaveBeenCalled();
  });

  test("reads data.js on a page outside the app", async () => {
    const { win, fetched } = loader({ hosted: false });
    win.TENDRIL_DATA = [{ b: 2 }];
    await expect(win.loadJSON("data.json")).resolves.toEqual([{ b: 2 }]);
    expect(fetched).not.toHaveBeenCalled();
  });

  test("gives a fresh copy each time, so setup can change the rows and run again", async () => {
    const { win } = loader({ init: { data: [{ a: 1 }] } });
    const rows = await win.loadJSON("data.json");
    rows[0].a = 2;
    rows.push({ a: 3 });
    await expect(win.loadJSON("data.json")).resolves.toEqual([{ a: 1 }]);
  });

  test("passes the rows to a callback and gives back what it returns, like p5", async () => {
    const { win } = loader({ init: { data: [1, 2] } });
    await expect(win.loadJSON("data.json", (rows: number[]) => rows.length)).resolves.toBe(2);
  });

  test("gives no rows in the app when the sketch has no data", async () => {
    await expect(loader().win.loadJSON("data.json")).resolves.toEqual([]);
  });

  test("leaves other files, and a data.json only the server has, to p5", async () => {
    const onLoad = () => undefined;
    const inApp = loader({ init: { data: [1] } });
    await expect(inApp.win.loadJSON("other/data.json", onLoad)).resolves.toBe("fetched");
    expect(inApp.fetched).toHaveBeenCalledExactlyOnceWith("other/data.json", onLoad);
    await expect(loader({ hosted: false }).win.loadJSON("data.json")).resolves.toBe("fetched");
  });
});

describe("time, phase and looping", () => {
  test("time starts at the host's time or 0", () => {
    expect(load().win.time()).toBe(0);
    expect(load({ init: { time: 2.5 } }).win.time()).toBe(2.5);
  });

  test("loopLength tells the host", () => {
    const t = load();
    t.win.loopLength(6);
    expect(t.sent("loop")).toEqual([expect.objectContaining({ seconds: 6 })]);
  });

  test("phase is 0 without a loop length", () => {
    const t = load({ init: { time: 3 } });
    expect(t.win.phase()).toBe(0);
  });

  test("phase runs 0 to 1 through each loop and wraps", () => {
    const t = load();
    t.win.loopLength(4);
    t.send({ type: "setTime", time: 1 });
    expect(t.win.phase()).toBeCloseTo(0.25);
    t.send({ type: "setTime", time: 4 });
    expect(t.win.phase()).toBe(0);
    t.send({ type: "setTime", time: 5 });
    expect(t.win.phase()).toBeCloseTo(0.25);
  });

  test("loopNoise samples the same spot at the start and end of a loop", () => {
    const t = load();
    t.win.loopLength(4);
    const start = t.win.loopNoise(1, 2, 3);
    t.send({ type: "setTime", time: 4 });
    const end = t.win.loopNoise(1, 2, 3);
    expect(end[0]).toBeCloseTo(start[0]);
    expect(end[1]).toBeCloseTo(start[1]);
  });

  test("loopNoise moves around a circle of the given radius", () => {
    const t = load();
    t.win.loopLength(4);
    t.send({ type: "setTime", time: 1 });
    const [x, y] = t.win.loopNoise(0, 0, 2);
    expect(x).toBeCloseTo(1000);
    expect(y).toBeCloseTo(1002);
  });

  test("loopNoise defaults to a radius of 1 and tolerates missing coordinates", () => {
    const t = load();
    expect(t.win.loopNoise()).toEqual([1001, 1000]);
  });

  test("osc swings between its limits over its period", () => {
    const t = load();
    t.send({ type: "setTime", time: 0 });
    expect(t.win.osc(0, 10, 4)).toBeCloseTo(0);
    t.send({ type: "setTime", time: 1 });
    expect(t.win.osc(0, 10, 4)).toBeCloseTo(5);
    t.send({ type: "setTime", time: 2 });
    expect(t.win.osc(0, 10, 4)).toBeCloseTo(10);
    t.send({ type: "setTime", time: 4 });
    expect(t.win.osc(0, 10, 4)).toBeCloseTo(0);
  });

  test("osc defaults to -1 to 1 over 2 seconds, or over the loop length", () => {
    const t = load();
    t.send({ type: "setTime", time: 1 });
    expect(t.win.osc()).toBeCloseTo(1);
    t.win.loopLength(8);
    t.send({ type: "setTime", time: 4 });
    expect(t.win.osc()).toBeCloseTo(1);
  });
});

describe("ease", () => {
  const names = ["linear", "in", "out", "inOut", "inOutCubic", "sine"];

  test.each(names)("%s starts at 0 and ends at 1", (name) => {
    const { win } = load();
    expect(win.ease(name, 0)).toBeCloseTo(0);
    expect(win.ease(name, 1)).toBeCloseTo(1);
  });

  test.each(names)("%s never decreases", (name) => {
    const { win } = load();
    let last = -1;
    for (let i = 0; i <= 20; i++) {
      const v = win.ease(name, i / 20);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });

  test("known curves hit their midpoints", () => {
    const { win } = load();
    expect(win.ease("linear", 0.25)).toBe(0.25);
    expect(win.ease("in", 0.5)).toBe(0.25);
    expect(win.ease("out", 0.5)).toBe(0.75);
    expect(win.ease("inOut", 0.5)).toBe(0.5);
    expect(win.ease("inOutCubic", 0.5)).toBe(0.5);
    expect(win.ease("sine", 0.5)).toBeCloseTo(0.5);
  });

  test("a lone number is eased with inOut", () => {
    const { win } = load();
    expect(win.ease(0.25)).toBe(win.ease("inOut", 0.25));
  });

  test("an unknown name falls back to inOut", () => {
    const { win } = load();
    expect(win.ease("bounce", 0.25)).toBe(win.ease("inOut", 0.25));
  });
});

describe("knob animation", () => {
  const animated = (animation: unknown, spec: unknown = { type: "range", min: 0, max: 10, value: 5 }, extra: Record<string, unknown> = {}) => {
    const t = load({ init: { animations: { a: animation }, ...extra } });
    const p = t.win.knobs({ a: spec });
    const at = (time: number) => {
      t.send({ type: "setTime", time });
      return p.a as number;
    };
    return { t, p, at };
  };

  test("oscillate starts at from, peaks at to halfway through the period and returns", () => {
    const { at } = animated({ kind: "oscillate", from: 2, to: 10, period: 4 });
    expect(at(0)).toBeCloseTo(2);
    expect(at(1)).toBeCloseTo(6);
    expect(at(2)).toBeCloseTo(10);
    expect(at(4)).toBeCloseTo(2);
  });

  test("oscillate uses the loop length when it has no period", () => {
    const { t, at } = animated({ kind: "oscillate", from: 0, to: 8 });
    t.win.loopLength(2);
    expect(at(1)).toBeCloseTo(8);
  });

  test("oscillate falls back to a 4 second period without a loop length", () => {
    const { at } = animated({ kind: "oscillate", from: 0, to: 8 });
    expect(at(2)).toBeCloseTo(8);
  });

  test("the value at time zero is applied as soon as knobs() is called", () => {
    const { p } = animated({ kind: "oscillate", from: 3, to: 9, period: 4 });
    expect(p.a).toBeCloseTo(3);
  });

  test("ease goes there and back by default", () => {
    const { at } = animated({ kind: "ease", from: 0, to: 10, period: 4, easing: "linear" });
    expect(at(0)).toBeCloseTo(0);
    expect(at(1)).toBeCloseTo(5);
    expect(at(2)).toBeCloseTo(10);
    expect(at(3)).toBeCloseTo(5);
  });

  test("ease with pingpong off runs one way then jumps back", () => {
    const { at } = animated({ kind: "ease", from: 0, to: 10, period: 4, easing: "linear", pingpong: false });
    expect(at(2)).toBeCloseTo(5);
    expect(at(3.9)).toBeCloseTo(9.75);
    expect(at(4)).toBeCloseTo(0);
  });

  test("ease uses the named curve and falls back to inOut for unknown names", () => {
    expect(animated({ kind: "ease", from: 0, to: 10, period: 4, easing: "in" }).at(1)).toBeCloseTo(2.5);
    expect(animated({ kind: "ease", from: 0, to: 10, period: 4, easing: "wobble" }).at(1)).toBeCloseTo(5);
    expect(animated({ kind: "ease", from: 0, to: 10, period: 4 }).at(1)).toBeCloseTo(5);
  });

  describe("keyframes", () => {
    const keys = [
      { t: 0.5, value: 10 },
      { t: 0, value: 0 },
    ];

    test("sorts keys by time and interpolates between them", () => {
      const { at } = animated({ kind: "keyframes", keys, period: 4, easing: "linear" });
      expect(at(0)).toBeCloseTo(0);
      expect(at(1)).toBeCloseTo(5);
      expect(at(2)).toBeCloseTo(10);
    });

    test("loops back to the first key after the last", () => {
      const { at } = animated({ kind: "keyframes", keys, period: 4, easing: "linear" });
      expect(at(3)).toBeCloseTo(5);
      expect(at(4)).toBeCloseTo(0);
    });

    test("holds the last value when loop is off", () => {
      const { at } = animated({ kind: "keyframes", keys, period: 4, easing: "linear", loop: false });
      expect(at(3)).toBe(10);
    });

    test("holds the first value before the first key", () => {
      const { at } = animated({ kind: "keyframes", keys: [{ t: 0.5, value: 7 }, { t: 1, value: 9 }], period: 4, easing: "linear" });
      expect(at(0)).toBe(7);
      expect(at(1)).toBe(7);
    });

    test("a segment's own easing applies to the segment ending at that key", () => {
      const { at } = animated({
        kind: "keyframes",
        keys: [{ t: 0, value: 0 }, { t: 0.5, value: 10, easing: "in" }],
        period: 4,
        easing: "linear",
      });
      expect(at(1)).toBeCloseTo(2.5);
    });

    test("a single key holds its value", () => {
      const { at } = animated({ kind: "keyframes", keys: [{ t: 0.2, value: 4 }], period: 4 });
      expect(at(0)).toBe(4);
      expect(at(3)).toBeCloseTo(4);
    });

    test("an empty key list leaves the base value alone", () => {
      const { at } = animated({ kind: "keyframes", keys: [], period: 4 });
      expect(at(1)).toBe(5);
    });
  });

  test("an unknown animation kind leaves the base value alone", () => {
    const { at } = animated({ kind: "wiggle", from: 0, to: 1 });
    expect(at(1)).toBe(5);
  });

  test("int knobs are rounded to whole numbers", () => {
    const { at } = animated({ kind: "oscillate", from: 0, to: 10, period: 4 }, { type: "int", min: 0, max: 10, value: 3 });
    expect(at(0.7)).toBe(Math.round(10 * (0.5 - 0.5 * Math.cos((2 * Math.PI * 0.7) / 4))));
    expect(at(1)).toBe(5);
  });

  test("knobs that are not numbers ignore animations", () => {
    const t = load({ init: { animations: { on: { kind: "oscillate", from: 0, to: 1, period: 2 }, mode: { kind: "ease", from: 0, to: 1 } } } });
    const p = t.win.knobs({ on: true, mode: ["a", "b"] });
    t.send({ type: "setTime", time: 1 });
    expect(p).toEqual({ on: true, mode: "a" });
  });

  test("animating from a host value uses the host value as the base once the animation is removed", () => {
    const t = load({ init: { params: { a: 8 }, animations: { a: { kind: "oscillate", from: 0, to: 1, period: 2 } } } });
    const p = t.win.knobs({ a: 5 });
    t.send({ type: "setTime", time: 1 });
    expect(p.a).toBeCloseTo(1);
    t.send({ type: "setAnimations", animations: {} });
    expect(p.a).toBe(8);
  });

  test("setAnimations starts animating and redraws a stopped sketch", () => {
    const t = load();
    const p = t.win.knobs({ a: { type: "range", min: 0, max: 10, value: 5 } });
    t.setLooping(false);
    t.send({ type: "setAnimations", animations: { a: { kind: "oscillate", from: 6, to: 9, period: 4 } } });
    expect(p.a).toBeCloseTo(6);
    expect(t.calls.redraw).toBe(1);
  });

  test("setAnimations with null clears them", () => {
    const t = load({ init: { animations: { a: { kind: "oscillate", from: 6, to: 9, period: 4 } } } });
    const p = t.win.knobs({ a: { type: "range", min: 0, max: 10, value: 5 } });
    t.send({ type: "setAnimations", animations: null });
    expect(p.a).toBe(5);
  });

  test("setKnobs changes the base value that an unanimated knob falls back to", () => {
    const t = load();
    const p = t.win.knobs({ a: 5, b: 1 });
    t.send({ type: "setKnobs", values: { a: 6 } });
    expect(p).toEqual({ a: 6, b: 1 });
  });
});

describe("p5 hooks", () => {
  const frame = (over: Record<string, unknown> = {}) => {
    const calls = { noLoop: 0, loop: 0 };
    const self = {
      noLoop: () => calls.noLoop++,
      loop: () => calls.loop++,
      randomSeed: (s: number) => s,
      noiseSeed: (s: number) => s,
      isLooping: () => true,
      width: 640,
      height: 480,
      frameCount: 1,
      deltaTime: 20,
      frameRate: () => 60,
      ...over,
    };
    return { self, calls };
  };

  test("registers its hooks only when p5 is present", () => {
    expect(Object.keys(load({ p5: true }).hooks).sort()).toEqual(["postdraw", "postsetup", "predraw", "presetup"]);
    expect(Object.keys(load().hooks)).toEqual([]);
  });

  test("presetup seeds random and noise", () => {
    const t = load({ p5: true, init: { seed: 11 } });
    const { self } = frame({ randomSeed: (s: number) => t.calls.randomSeed.push(s), noiseSeed: (s: number) => t.calls.noiseSeed.push(s) });
    t.hooks.presetup.call(self);
    expect(t.calls.randomSeed).toEqual([11]);
    expect(t.calls.noiseSeed).toEqual([11]);
  });

  describe("pixel density", () => {
    /** p5 gives every new canvas the display's density, 3 here. */
    const withCanvas = (init: Record<string, unknown> = {}) => {
      let density = 3;
      const t = load({
        p5: true,
        init,
        extra: { createCanvas: () => void (density = 3), pixelDensity: (d?: number) => (d === undefined ? density : void (density = d)) },
      });
      t.hooks.presetup.call(frame().self);
      return { ...t, density: () => density };
    };

    test("is what the host asks for, or 1, for every canvas the sketch makes", () => {
      for (const [init, expected] of [[{}, 1], [{ density: 2 }, 2]] as const) {
        const t = withCanvas(init);
        t.win.createCanvas(400, 400);
        t.win.createCanvas(400, 400);
        expect(t.density()).toBe(expected);
      }
    });

    test("is what the sketch asks for, before or after it makes the canvas", () => {
      const t = withCanvas();
      t.win.pixelDensity(2);
      t.win.createCanvas(400, 400);
      expect(t.density()).toBe(2);
    });

    test("applies to p5's own canvas when the sketch doesn't make one", () => {
      const t = withCanvas();
      t.hooks.postsetup.call(frame().self);
      expect(t.density()).toBe(1);
    });
  });

  test("errors in setup and draw are reported once, and p5 still sees them", async () => {
    const t = load({ p5: true });
    t.win.setup = async () => {
      throw new Error("no setup");
    };
    t.win.draw = () => {
      throw new Error("no draw");
    };
    const { self } = frame();
    t.hooks.presetup.call(self);
    await expect(t.win.setup()).rejects.toThrow("no setup");
    expect(() => t.win.draw()).toThrow("no draw");
    expect(t.sent("error").map((m) => m.message)).toEqual(["no setup", "no draw"]);
    t.send({ type: "restart" });
    await vi.waitFor(() => expect(t.sent("error")).toHaveLength(3));
  });

  test("errors that follow from a sketch that didn't load aren't reported", () => {
    const t = load({ p5: true });
    t.win.draw = () => {
      throw new Error("Cannot access 'P' before initialization");
    };
    t.listeners.error[0]({ message: "oops", lineno: 1 });
    t.hooks.presetup.call(frame().self);
    expect(() => t.win.draw()).toThrow();
    expect(t.sent("error").map((m) => m.message)).toEqual(["oops"]);
  });

  test("says when the sketch has a function with one of p5's names", () => {
    const t = load({ p5: true });
    t.win.p5.prototype = { circle: () => undefined, shape: () => undefined };
    t.win.circle = () => undefined;
    t.listeners.p5Ready[0]({});
    expect(t.sent("error")).toEqual([]);
    Object.defineProperty(t.win, "shape", { value: () => undefined, configurable: false });
    t.listeners.p5Ready[0]({});
    expect(t.sent("error")).toEqual([expect.objectContaining({ message: "p5.js already uses the name shape. Give yours another name." })]);
  });

  test("a sketch whose setup fails isn't reported as ready", () => {
    const t = load({ p5: true });
    t.win.setup = () => {
      throw new Error("no");
    };
    const { self } = frame();
    t.hooks.presetup.call(self);
    expect(() => t.win.setup()).toThrow("no");
    t.hooks.postsetup.call(self);
    expect(t.sent("ready")).toEqual([]);
  });

  test("the SVG holds what's drawn from the last canvas on, including in setup", () => {
    const shapes: Any[] = [];
    const t = load({
      p5: true,
      init: { mode: "svg", requestId: 4 },
      extra: {
        createCanvas: () => undefined,
        createShape: () => {
          const shape = { begin: vi.fn(), end: vi.fn() };
          shapes.push(shape);
          return shape;
        },
        getSVG: (shape: Any) => `<svg>${shapes.indexOf(shape)}</svg>`,
      },
    });
    const { self } = frame();
    t.hooks.presetup.call(self);
    t.win.createCanvas(400, 400);
    t.win.createCanvas(400, 400);
    t.hooks.postsetup.call(self);
    t.hooks.predraw.call(self);
    t.hooks.postdraw.call(self);
    expect(shapes).toHaveLength(2);
    for (const shape of shapes) expect(shape.end).toHaveBeenCalledTimes(1);
    expect(t.sent("svg")).toEqual([expect.objectContaining({ svg: "<svg>1</svg>", requestId: 4 })]);
  });

  test("says what went wrong when the SVG can't be made", () => {
    const t = load({
      p5: true,
      init: { mode: "svg", requestId: 4 },
      extra: {
        createShape: () => ({ begin: () => undefined, end: () => undefined }),
        getSVG: () => {
          throw new Error("no svg");
        },
      },
    });
    const { self } = frame();
    t.hooks.predraw.call(self);
    t.hooks.postdraw.call(self);
    expect(t.sent("svg")).toEqual([expect.objectContaining({ error: "no svg", requestId: 4 })]);
  });

  test("text is added to the SVG", () => {
    const t = load({ p5: true, init: { mode: "svg" } });
    const drawn = vi.fn();
    const ctx: Any = { fillText: drawn, strokeText: vi.fn(), fillStyle: "#000000", font: "40px serif", textAlign: "center", textBaseline: "top" };
    const nodes: Any[] = [];
    const recorder = { active: true, addNode: (n: Any) => nodes.push(n), p5: { _svgCaptureState: () => "state" } };
    const restore = t.fn._svgCaptureAdapters().text.intercept({ drawingContext: ctx }, recorder);
    ctx.fillText("Hi", 10, 20);
    restore();
    expect(ctx.fillText).toBe(drawn);
    expect(drawn).toHaveBeenCalledWith("Hi", 10, 20);

    const attrs: Record<string, unknown> = {};
    const el = { setAttribute: (k: string, v: unknown) => (attrs[k] = v), textContent: "" };
    const visitor = {
      _createElement: (_: string, a: object) => (Object.assign(attrs, a), el),
      _applyStyle: () => Object.assign(attrs, { fill: "#ffffff", stroke: "#111111" }),
      _appendShapeElement: vi.fn(),
    };
    nodes[0].toSVGElement(visitor);
    expect(visitor._appendShapeElement).toHaveBeenCalledWith(el);
    expect(el.textContent).toBe("Hi");
    expect(attrs).toEqual({ x: 10, y: 20, style: "font: 40px serif; white-space: pre", "text-anchor": "middle", "dominant-baseline": "text-before-edge", fill: "#000000", stroke: "none" });
  });

  test("a live sketch keeps looping and a paused or fixed-time one stops", () => {
    for (const [init, stops] of [[{}, false], [{ paused: true }, true], [{ mode: "export" }, true], [{ mode: "svg" }, true]] as const) {
      const t = load({ p5: true, init });
      const { self, calls } = frame();
      t.hooks.presetup.call(self);
      t.hooks.postsetup.call(self);
      expect(calls.noLoop > 0).toBe(stops);
    }
  });

  test("postsetup tells the host the canvas size, seed and schema", () => {
    const t = load({ p5: true, init: { seed: 8 } });
    t.win.knobs({ n: 3 });
    t.win.loopLength(5);
    const { self } = frame();
    t.hooks.presetup.call(self);
    t.hooks.postsetup.call(self);
    expect(t.sent("ready")).toEqual([
      expect.objectContaining({ width: 640, height: 480, seed: 8, loopSeconds: 5, still: false, values: { n: 3 }, schema: { n: expect.any(Object) } }),
    ]);
  });

  test("a sketch that calls noLoop in setup is reported as still", () => {
    const t = load({ p5: true });
    const { self } = frame();
    t.hooks.presetup.call(self);
    t.win.noLoop();
    t.hooks.postsetup.call(self);
    expect(t.sent("ready")[0].still).toBe(true);
  });

  test("noLoop called after setup does not mark the sketch as still", () => {
    const t = load({ p5: true });
    const { self } = frame();
    t.hooks.presetup.call(self);
    t.hooks.postsetup.call(self);
    t.win.noLoop();
    expect(t.sent("ready")[0].still).toBe(false);
  });

  test("a still sketch with animations keeps looping, and reseeds each frame", () => {
    const t = load({ p5: true, init: { seed: 4, animations: { a: { kind: "oscillate", from: 0, to: 1, period: 2 } } } });
    t.win.knobs({ a: 0.5 });
    const { self, calls } = frame({ randomSeed: (s: number) => t.calls.randomSeed.push(s), noiseSeed: () => undefined });
    t.hooks.presetup.call(self);
    t.win.noLoop();
    t.hooks.postsetup.call(self);
    expect(calls.loop).toBe(1);
    t.calls.randomSeed.length = 0;
    t.hooks.predraw.call(self);
    expect(t.calls.randomSeed).toEqual([4]);
  });

  test("a still sketch without animations stays stopped", () => {
    const t = load({ p5: true });
    const { self, calls } = frame();
    t.hooks.presetup.call(self);
    t.win.noLoop();
    t.hooks.postsetup.call(self);
    expect(calls.loop).toBe(0);
  });

  test("predraw advances time by the frame's delta, scaled by speed", () => {
    const t = load({ p5: true });
    const { self } = frame({ deltaTime: 500, frameCount: 2 });
    t.hooks.predraw.call(self);
    expect(t.win.time()).toBeCloseTo(0.1);
    t.send({ type: "setSpeed", speed: 2 });
    t.hooks.predraw.call({ ...self, deltaTime: 50, frameCount: 2 });
    expect(t.win.time()).toBeCloseTo(0.2);
  });

  test("predraw does not advance time on the first frame, when paused or when the loop is stopped", () => {
    const t = load({ p5: true });
    t.hooks.predraw.call(frame({ frameCount: 1, deltaTime: 50 }).self);
    expect(t.win.time()).toBeCloseTo(0);
    t.hooks.predraw.call(frame({ frameCount: 2, deltaTime: 50, isLooping: () => false }).self);
    expect(t.win.time()).toBe(0);
    t.send({ type: "pause" });
    t.hooks.predraw.call(frame({ frameCount: 2, deltaTime: 50 }).self);
    expect(t.win.time()).toBe(0);
  });

  test("predraw does not advance time in a fixed-time mode", () => {
    const t = load({ p5: true, init: { mode: "export" } });
    t.hooks.predraw.call(frame({ frameCount: 5 }).self);
    expect(t.win.time()).toBe(0);
  });

  test("predraw applies animations at the current time", () => {
    const t = load({ p5: true, init: { animations: { a: { kind: "oscillate", from: 0, to: 10, period: 2 } } } });
    const p = t.win.knobs({ a: 5 });
    t.hooks.predraw.call(frame({ frameCount: 2, deltaTime: 100 }).self);
    expect(p.a).toBeGreaterThan(0);
  });

  test("postdraw announces the first frame once and throttles ticks", () => {
    const t = load({ p5: true });
    const { self } = frame();
    t.hooks.postdraw.call(self);
    t.hooks.postdraw.call(self);
    expect(t.sent("firstFrame")).toHaveLength(1);
    expect(t.sent("tick")).toEqual([expect.objectContaining({ time: 0, fps: 60, frameCount: 1, playing: true })]);
    t.clock.now += 50;
    t.hooks.postdraw.call(self);
    expect(t.sent("tick")).toHaveLength(1);
    t.clock.now += 100;
    t.hooks.postdraw.call(self);
    expect(t.sent("tick")).toHaveLength(2);
  });

  test("a tick's frame rate averages the frames since the last one", () => {
    const t = load({ p5: true });
    const { self } = frame();
    t.hooks.postdraw.call(self);
    for (const ms of [10, 30, 10, 30, 10, 30]) {
      t.clock.now += ms;
      t.hooks.postdraw.call(self);
    }
    expect(t.sent("tick")[1].fps).toBe(50);
  });

  test("time spent paused doesn't count toward the frame rate", () => {
    const t = load({ p5: true });
    const { self } = frame();
    t.hooks.postdraw.call(self);
    t.send({ type: "pause" });
    t.clock.now += 10000;
    t.send({ type: "play" });
    t.hooks.postdraw.call(self);
    expect(t.sent("tick")[1].fps).toBe(60);
  });
});

describe("animation frames", () => {
  test("come from the app, once for everything that asked", () => {
    const t = load({ init: { mode: "live" } });
    const ran: string[] = [];
    t.win.requestAnimationFrame(() => {
      ran.push("a");
      t.win.requestAnimationFrame(() => ran.push("next"));
    });
    t.win.requestAnimationFrame(() => ran.push("b"));
    expect(t.sent("wantFrame")).toHaveLength(1);
    t.send({ type: "animationFrame" });
    expect(ran).toEqual(["a", "b"]);
    expect(t.sent("wantFrame")).toHaveLength(2);
    t.send({ type: "animationFrame" });
    expect(ran).toEqual(["a", "b", "next"]);
  });

  test("can be canceled, even by one that runs in the same frame", () => {
    const t = load({ init: { mode: "live" } });
    const later = vi.fn();
    let id = 0;
    t.win.requestAnimationFrame(() => t.win.cancelAnimationFrame(id));
    id = t.win.requestAnimationFrame(later);
    t.send({ type: "animationFrame" });
    expect(later).not.toHaveBeenCalled();
  });

  test("keep going after one fails, which is reported", () => {
    const t = load({ init: { mode: "live" } });
    const next = vi.fn();
    t.win.requestAnimationFrame(() => {
      throw new Error("oops");
    });
    t.win.requestAnimationFrame(next);
    t.send({ type: "animationFrame" });
    expect(next).toHaveBeenCalledOnce();
    expect(t.sent("error")).toEqual([expect.objectContaining({ message: "oops" })]);
  });

  test.each([["a thumbnail", { init: { mode: "thumbnail" } }], ["a page outside Tendril", { hosted: false }]])("are the browser's own in %s", (_, opts) => {
    expect(load(opts).win.requestAnimationFrame).toBeUndefined();
  });
});

describe("localStorage", () => {
  test("works in the app's frame, which has none of its own", () => {
    const { localStorage } = load({ noStorage: true }).win;
    expect(localStorage.getItem("best")).toBeNull();
    localStorage.setItem("best", 12);
    expect(localStorage.getItem("best")).toBe("12");
    expect([localStorage.length, localStorage.key(0), localStorage.key(1)]).toEqual([1, "best", null]);
    localStorage.removeItem("best");
    expect(localStorage.length).toBe(0);
  });

  test("lists what's kept as properties, which p5's clearStorage() goes by", () => {
    const { localStorage } = load({ noStorage: true }).win;
    localStorage.setItem("score", 3);
    localStorage.best = 5;
    expect(Object.keys(localStorage)).toEqual(["score", "best"]);
    expect([localStorage.score, localStorage.getItem("best"), localStorage.missing]).toEqual(["3", "5", undefined]);
    expect(["score" in localStorage, "missing" in localStorage]).toEqual([true, false]);
    delete localStorage.score;
    expect(localStorage.getItem("score")).toBeNull();
    localStorage.clear();
    expect(Object.keys(localStorage)).toEqual([]);
  });

  test("is the browser's own outside Tendril", () => {
    const own = {};
    expect(load({ hosted: false, extra: { localStorage: own } }).win.localStorage).toBe(own);
  });
});

describe("keys pressed in the sketch", () => {
  function press(t: ReturnType<typeof load>, key: string, more: Record<string, unknown> = {}) {
    const ev = { key, target: { closest: () => null }, preventDefault: vi.fn(), ...more };
    t.listeners.keydown?.forEach((fn) => fn(ev));
    return { prevented: ev.preventDefault.mock.calls.length > 0, sent: t.sent("key").map((m) => m.pressed.key) };
  }
  const inField = (matches: string) => ({ target: { closest: (fields: string) => (fields.split(", ").includes(matches) ? {} : null) } });
  const live = (sketch = false) => load({ init: { mode: "live", keys: { app: ["k", "z"], sketch } } });

  test("go to the app, which gets to use its own shortcuts first", () => {
    expect(press(live(), "k", { metaKey: true })).toEqual({ prevented: true, sent: ["k"] });
    expect(press(live(), " ")).toEqual({ prevented: true, sent: [" "] });
    expect(press(live(), "f")).toEqual({ prevented: false, sent: ["f"] });
  });

  test("leave shortcuts the app doesn't have to the system", () => {
    expect(press(live(), "q", { metaKey: true }).prevented).toBe(false);
  });

  test("stay with a sketch that listens for them, except shortcuts and Escape", () => {
    expect(press(live(true), "f").sent).toEqual([]);
    expect(press(live(true), "k", { ctrlKey: true }).sent).toEqual(["k"]);
    expect(press(live(true), "Escape").sent).toEqual(["Escape"]);
  });

  test("stay with a field the sketch made, along with its undo", () => {
    expect(press(live(), "f", inField("textarea")).sent).toEqual([]);
    expect(press(live(), "z", { metaKey: true, ...inField("textarea") })).toEqual({ prevented: false, sent: [] });
    expect(press(live(), "k", { metaKey: true, ...inField("textarea") }).sent).toEqual(["k"]);
  });

  test("aren't listened for in a thumbnail", () => {
    expect(load({ init: { mode: "thumbnail" } }).listeners.keydown).toBeUndefined();
  });
});

describe("right-clicking", () => {
  const rightClick = (t: ReturnType<typeof load>, defaultPrevented = false) => {
    const ev = { clientX: 12, clientY: 34, defaultPrevented, preventDefault: vi.fn() };
    t.listeners.contextmenu?.forEach((fn) => fn(ev));
    return ev;
  };

  test("tells the app where, in place of the browser's menu", () => {
    const t = load();
    expect(rightClick(t).preventDefault).toHaveBeenCalled();
    expect(t.sent("contextmenu")).toEqual([expect.objectContaining({ x: 12, y: 34 })]);
  });

  test("leaves a sketch that uses right-clicks itself alone", () => {
    const t = load();
    rightClick(t, true);
    expect(t.sent("contextmenu")).toHaveLength(0);
  });

  test("keeps the browser's menu outside the app", () => {
    expect(rightClick(load({ hosted: false })).preventDefault).not.toHaveBeenCalled();
  });
});
