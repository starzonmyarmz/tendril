/*!
 * tendril.js — the Tendril sketch runtime (MIT License)
 *
 * Load after p5.js 2 and before sketch.js. It adds a few globals:
 *   knobs(schema)         typed knobs; returns a live object of values
 *                         a value that depends on the canvas or another knob is a function:
 *                         max: () => width, max: () => P.size
 *   seed()                the current seed
 *   chance(p)             true some of the time, 0..1. p5's random() and noise() follow the seed too
 *   canvasSize(w, h)      default size, which Tendril can override
 *   loopLength(seconds)   make the sketch a seamless loop
 *   time() phase()        seconds since start, and 0..1 through the loop
 *   loopNoise(x, y, r)    noise that returns to where it started each loop
 *   osc(min, max, period) oscillate between two values
 *   ease(name, t)         easing curves: linear, inOut, in, out, inOutCubic, sine
 *   data()                the loaded data file (an array of records)
 *                         p5's own loadJSON("data.json") gives the same rows
 *
 * Deprecated, and removed in a future version: rand(a, b), randInt(a, b) and pick(list).
 * Use p5's random(a, b), floor(random(a, b)) and random(list).
 *
 * In Tendril, Help > tendril.js Reference explains each one, with examples.
 *
 * Inside Tendril it talks to the app over postMessage. Anywhere else (a
 * browser) it shows a small panel so the sketch can still be tweaked.
 */
(function () {
  "use strict";

  var init = window.__TENDRIL_INIT__ || null;
  var hosted = !!(init && init.frameId) && window.parent !== window;
  var mode = (init && init.mode) || "live";

  var state = {
    seed: init && init.seed != null ? init.seed : Math.floor(Math.random() * 100000),
    declared: {},
    schema: {},
    values: {},
    baseValues: {},
    animations: (init && init.animations) || {},
    loopSeconds: 0,
    time: init && init.time ? init.time : 0,
    speed: 1,
    playing: !(init && init.paused),
    fixedTime: mode !== "live",
    lastTick: 0,
    frames: 0,
    size: init && init.size ? init.size : null,
    data: init && init.data !== undefined ? init.data : undefined,
    gui: null,
    controls: {},
    lastError: null,
    setupFailed: false,
    density: (init && init.density) || 1,
    recording: null,
    still: false,
    inSetup: false,
    canvasReady: false,
  };

  var live = {};

  function post(type, payload) {
    if (!hosted) return;
    var msg = Object.assign({ source: "tendril-sketch", type: type, frameId: init.frameId }, payload || {});
    window.parent.postMessage(msg, "*");
  }

  // ---------- the app's frame ----------

  // Sketches run in a page of their own origin, where reading localStorage throws. This one lasts until the sketch reloads.
  if (hosted) ["localStorage", "sessionStorage"].forEach(function (name) {
    try {
      if (window[name]) return;
    } catch (e) { /* The page has no storage. */ }
    Object.defineProperty(window, name, { configurable: true, value: memoryStorage() });
  });

  function memoryStorage() {
    var items = new Map();
    var storage = {
      get length() { return items.size; },
      key: function (i) { return Array.from(items.keys())[i] || null; },
      getItem: function (key) { return items.has(String(key)) ? items.get(String(key)) : null; },
      setItem: function (key, value) { items.set(String(key), String(value)); },
      removeItem: function (key) { items.delete(String(key)); },
      clear: function () { items.clear(); },
    };
    // Items are properties too, as in a browser's: p5's clearStorage() finds them with Object.keys().
    return new Proxy(storage, {
      get: function (target, key) { return key in target ? target[key] : items.get(key); },
      set: function (target, key, value) {
        if (!(key in target)) items.set(key, String(value));
        return true;
      },
      has: function (target, key) { return key in target || items.has(key); },
      deleteProperty: function (target, key) {
        items.delete(key);
        return true;
      },
      ownKeys: function () { return Array.from(items.keys()); },
      getOwnPropertyDescriptor: function (target, key) {
        return items.has(key) ? { value: items.get(key), writable: true, enumerable: true, configurable: true } : undefined;
      },
    });
  }

  var frames = { waiting: new Map(), running: new Map(), asked: false, lastId: 0 };

  // WebKit runs a page of another origin at about 20 frames a second until someone clicks it, so the app passes on its own frames.
  if (hosted && mode === "live") {
    window.requestAnimationFrame = function (callback) {
      frames.waiting.set(++frames.lastId, callback);
      if (!frames.asked) {
        frames.asked = true;
        post("wantFrame");
      }
      return frames.lastId;
    };
    window.cancelAnimationFrame = function (id) {
      frames.waiting.delete(id);
      frames.running.delete(id);
    };
  }

  function runAnimationFrame() {
    var now = performance.now();
    frames.asked = false;
    frames.running = frames.waiting;
    frames.waiting = new Map();
    frames.running.forEach(function (callback) {
      try {
        callback(now);
      } catch (e) {
        reportError(e);
      }
    });
  }

  // ---------- knobs ----------

  function isHex(v) {
    return typeof v === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v);
  }

  function labelFor(key) {
    var s = key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ");
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function normalize(key, spec) {
    var p;
    if (typeof spec === "number") {
      var max = spec === 0 ? 1 : Math.abs(spec) * 2;
      p = { type: "range", min: spec < 0 ? -max : 0, max: max, value: spec };
    } else if (typeof spec === "boolean") {
      p = { type: "bool", value: spec };
    } else if (isHex(spec)) {
      p = { type: "color", value: spec };
    } else if (Array.isArray(spec)) {
      if (spec.length && spec.every(isHex)) p = { type: "palette", value: spec.slice() };
      else p = { type: "choice", options: spec.slice(), value: spec[0] };
    } else if (spec && typeof spec === "object") {
      p = Object.assign({}, spec);
      if (!p.type) {
        if (p.options) p.type = "choice";
        else if (typeof p.value === "boolean") p.type = "bool";
        else if (isHex(p.value)) p.type = "color";
        else if (Array.isArray(p.value)) p.type = "palette";
        else p.type = "range";
      }
    } else {
      p = { type: "choice", options: [String(spec)], value: String(spec) };
    }
    if (isNumeric(p)) {
      if (p.min == null) p.min = 0;
      if (p.max == null) p.max = p.value != null ? Math.max(1, Math.abs(p.value) * 2) : 1;
      if (p.value == null) p.value = (p.min + p.max) / 2;
      if (p.step == null) p.step = p.type === "int" ? 1 : niceStep(p.max - p.min);
    }
    if (p.type === "choice" && p.value == null) p.value = p.options[0];
    if (p.type === "palette" && !p.value) p.value = ["#1a1917", "#f4f2ee"];
    if (!p.label) p.label = labelFor(key);
    return p;
  }

  function niceStep(span) {
    if (!(span > 0)) return 0.01;
    var raw = span / 200;
    var pow = Math.pow(10, Math.floor(Math.log10(raw)));
    var n = raw / pow;
    var nice = n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10;
    return nice * pow;
  }

  function has(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  /** True when a knob is written with functions, like `max: () => width`. */
  function isComputed(spec) {
    if (typeof spec === "function") return true;
    if (!spec || typeof spec !== "object" || Array.isArray(spec)) return false;
    return Object.keys(spec).some(function (k) { return typeof spec[k] === "function"; });
  }

  function isNumeric(p) {
    return p.type === "range" || p.type === "int";
  }

  function compute(key, spec) {
    var plain = spec;
    if (typeof spec === "function") plain = spec();
    else {
      plain = {};
      Object.keys(spec).forEach(function (k) {
        plain[k] = typeof spec[k] === "function" ? spec[k]() : spec[k];
      });
    }
    var p = normalize(key, plain);
    p.computed = true;
    if (p.type === "int") ["min", "max", "value"].forEach(function (k) { p[k] = Math.round(p[k]); });
    if (isNumeric(p)) p.value = Math.max(p.min, Math.min(p.max, p.value));
    return p;
  }

  function computedKeys() {
    return Object.keys(state.declared).filter(function (key) { return isComputed(state.declared[key]); });
  }

  function knobs(schema) {
    var initial = (init && init.params) || {};
    Object.keys(schema || {}).forEach(function (key) {
      state.declared[key] = schema[key];
      if (isComputed(schema[key])) {
        delete state.schema[key];
        if (has(initial, key)) live[key] = initial[key];
        return;
      }
      var p = normalize(key, schema[key]);
      state.schema[key] = p;
      var v = has(initial, key) ? initial[key] : p.value;
      state.baseValues[key] = v;
      live[key] = v;
    });
    if (!computedKeys().length) announceKnobs();
    else if (state.canvasReady) computeKnobs(true);
    return live;
  }

  function announceKnobs() {
    applyAnimations();
    post("schema", { schema: state.schema, values: state.baseValues });
    if (hosted) return;
    if (state.gui) updateGui();
    else scheduleGui();
  }

  /** A computed knob stays in range even when its range moved past the value someone set or animated it to. */
  function inRange(p, v) {
    return p && p.computed && isNumeric(p) ? Math.max(p.min, Math.min(p.max, v)) : v;
  }

  /** A knob's own value, before animation. */
  function settledValue(key) {
    return inRange(state.schema[key], state.baseValues[key]);
  }

  function cycleMessage(keys) {
    if (keys.length === 1) return "The knob " + keys[0] + " depends on itself. Give it a number instead.";
    return "The knobs " + keys.join(" and ") + " depend on each other. Give one of them a number instead.";
  }

  /** Works out the knobs that depend on the canvas or other knobs, each time setup runs. */
  function computeKnobs(announce) {
    state.canvasReady = true;
    var keys = computedKeys();
    if (!keys.length) return;
    var initial = (init && init.params) || {};
    var before = JSON.stringify(state.schema);
    var pending = [];
    var resolved = {};
    var cycle = null;

    function set(key, value) {
      Object.defineProperty(live, key, { value: value, writable: true, enumerable: true, configurable: true });
    }

    function resolve(key) {
      if (has(resolved, key)) return;
      var start = pending.indexOf(key);
      if (start >= 0) {
        cycle = cycle || pending.slice(start);
        return;
      }
      pending.push(key);
      var prev = state.schema[key];
      var p = compute(key, state.declared[key]);
      var untouched = prev ? JSON.stringify(state.baseValues[key]) === JSON.stringify(prev.value) : !has(initial, key);
      if (untouched) state.baseValues[key] = p.value;
      else if (!prev) state.baseValues[key] = initial[key];
      state.schema[key] = p;
      pending.pop();
      resolved[key] = true;
      set(key, settledValue(key));
    }

    // Knobs can be written in any order, so reading one that isn't worked out yet works it out first.
    Object.keys(state.schema).forEach(function (key) { live[key] = state.baseValues[key]; });
    keys.forEach(function (key) {
      Object.defineProperty(live, key, {
        get: function () {
          resolve(key);
          return has(resolved, key) ? live[key] : 0;
        },
        enumerable: true,
        configurable: true,
      });
    });
    try {
      keys.forEach(resolve);
    } finally {
      keys.forEach(function (key) { if (!has(resolved, key)) set(key, state.baseValues[key]); });
    }
    if (cycle) reportError(new Error(cycleMessage(cycle)));
    var ordered = {};
    Object.keys(state.declared).forEach(function (key) { ordered[key] = state.schema[key]; });
    state.schema = ordered;
    if (announce || JSON.stringify(state.schema) !== before) announceKnobs();
    else applyAnimations();
  }

  // ---------- knob animation ----------

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  var easings = {
    linear: function (t) { return t; },
    in: function (t) { return t * t; },
    out: function (t) { return 1 - (1 - t) * (1 - t); },
    inOut: function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; },
    inOutCubic: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    sine: function (t) { return 0.5 - Math.cos(Math.PI * t) / 2; },
  };

  function animatedValue(anim, base, t) {
    var period = anim.period || state.loopSeconds || 4;
    if (anim.kind === "oscillate") {
      var w = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / period);
      return lerp(anim.from, anim.to, w);
    }
    if (anim.kind === "ease") {
      var u = (t % period) / period;
      var back = anim.pingpong !== false ? (u < 0.5 ? u * 2 : 2 - u * 2) : u;
      return lerp(anim.from, anim.to, (easings[anim.easing] || easings.inOut)(back));
    }
    if (anim.kind === "keyframes" && anim.keys && anim.keys.length) {
      var keys = anim.keys.slice().sort(function (a, b) { return a.t - b.t; });
      var x = (t % period) / period;
      if (x <= keys[0].t) return keys[0].value;
      for (var i = 0; i < keys.length - 1; i++) {
        var k0 = keys[i], k1 = keys[i + 1];
        if (x >= k0.t && x <= k1.t) {
          var local = (x - k0.t) / Math.max(1e-6, k1.t - k0.t);
          return lerp(k0.value, k1.value, (easings[k1.easing || anim.easing] || easings.inOut)(local));
        }
      }
      if (anim.loop !== false) {
        var last = keys[keys.length - 1], first = keys[0];
        var span = 1 - last.t + first.t;
        var lx = (x - last.t) / Math.max(1e-6, span);
        return lerp(last.value, first.value, (easings[anim.easing] || easings.inOut)(lx));
      }
      return keys[keys.length - 1].value;
    }
    return base;
  }

  function applyAnimations() {
    Object.keys(state.schema).forEach(function (key) {
      var anim = state.animations[key];
      var base = state.baseValues[key];
      var p = state.schema[key];
      if (anim && isNumeric(p)) {
        var v = inRange(p, animatedValue(anim, base, state.time));
        live[key] = p.type === "int" ? Math.round(v) : v;
      } else {
        live[key] = settledValue(key);
      }
    });
  }

  // ---------- seeded randomness and time ----------

  function seed() {
    return state.seed;
  }

  /** Says once in the console that a function is going away. Tendril's code panel says so itself. */
  function deprecated(fn, notice) {
    var warned = hosted;
    return function () {
      if (!warned) {
        warned = true;
        console.warn(notice);
      }
      return fn.apply(this, arguments);
    };
  }

  function rand(a, b) {
    if (a === undefined) return window.random();
    if (Array.isArray(a)) return pick(a);
    if (b === undefined) return window.random(a);
    return window.random(a, b);
  }

  function randInt(a, b) {
    if (b === undefined) { b = a; a = 0; }
    return Math.floor(window.random(a, b));
  }

  function pick(list) {
    return list[Math.floor(window.random(list.length))];
  }

  function chance(p) {
    return window.random() < p;
  }

  function time() {
    return state.time;
  }

  function loopLength(seconds) {
    state.loopSeconds = seconds;
    post("loop", { seconds: seconds });
  }

  function phase() {
    if (!state.loopSeconds) return 0;
    var x = state.time / state.loopSeconds;
    return x - Math.floor(x);
  }

  function loopNoise(x, y, radius) {
    var a = phase() * Math.PI * 2;
    var r = radius == null ? 1 : radius;
    return window.noise((x || 0) + r * Math.cos(a) + 1000, (y || 0) + r * Math.sin(a) + 1000);
  }

  function osc(min, max, period) {
    var per = period || state.loopSeconds || 2;
    var w = 0.5 - 0.5 * Math.cos((2 * Math.PI * state.time) / per);
    return lerp(min == null ? -1 : min, max == null ? 1 : max, w);
  }

  function ease(name, t) {
    if (typeof name === "number") return easings.inOut(name);
    return (easings[name] || easings.inOut)(t);
  }

  function canvasSize(w, h) {
    if (state.size) return state.size.slice();
    return [w || 800, h || 800];
  }

  function data() {
    if (state.data !== undefined) return state.data;
    if (window.TENDRIL_DATA !== undefined) return window.TENDRIL_DATA;
    return [];
  }

  /** In the app there's no data.json to fetch, so one that's missing is answered too, with no rows. */
  function answersLoad(path) {
    return /^(\.\/)?data\.json$/.test(path) && (hosted || state.data !== undefined || window.TENDRIL_DATA !== undefined);
  }

  // ---------- p5 integration ----------

  function reseed() {
    if (typeof window.randomSeed === "function") window.randomSeed(state.seed);
    if (typeof window.noiseSeed === "function") window.noiseSeed(state.seed);
  }

  function hasAnimations() {
    return Object.keys(state.animations).some(function (k) { return !!state.animations[k]; });
  }

  // A still sketch (noLoop in setup) with animated knobs has to keep drawing,
  // and each of its frames must start from the same random sequence.
  function shouldAnimateStill() {
    return state.still && state.playing && !state.fixedTime && hasAnimations();
  }

  // p5's redraw() is a promise, and so is an async setup(). Runs next once it's done.
  function after(result, next) {
    return result && typeof result.then === "function" ? result.then(next) : next(result);
  }

  function attempt(fn, fail) {
    try {
      var out = fn();
      return out && typeof out.then === "function" ? out.then(null, fail) : out;
    } catch (e) {
      return fail(e);
    }
  }

  function redraw() {
    return attempt(function () { return window.redraw(); }, reportError);
  }

  function restart(resetTime) {
    if (resetTime) state.time = 0;
    applyAnimations();
    reseed();
    return attempt(function () {
      var wasLooping = window.isLooping();
      var sketch = window.p5 && window.p5.instance;
      if (sketch) sketch.frameCount = 0;
      if (sketch && sketch._renderer) window.resetMatrix();
      state.still = false;
      state.inSetup = true;
      if (state.canvasReady) computeKnobs();
      return after(typeof window.setup === "function" ? window.setup() : null, function () {
        state.inSetup = false;
        if ((wasLooping && state.playing && !state.fixedTime) || shouldAnimateStill()) window.loop();
        if (!window.isLooping() || !state.playing) return window.redraw();
      });
    }, function (e) {
      state.inSetup = false;
      reportError(e);
    });
  }

  function canvasEl() {
    return document.querySelector("canvas");
  }

  function reportError(e) {
    if (e && e === state.lastError) return;
    state.lastError = e;
    var message = (e && e.message) || String(e);
    post("error", { message: message, line: sketchLine(e && e.stack) || sketchLine(e && e.place) });
    if (!hosted) console.error(e);
  }

  /**
   * The line of sketch.js that a stack, or a place like "sketch.js:3", leads to first. WebKit counts lines
   * from the top of Tendril's page instead, and so does Chromium when the code doesn't parse.
   */
  function sketchLine(text) {
    var found = /\b(sketch\.js|about:srcdoc):(\d+)/.exec(text || "");
    if (!found || !hosted) return undefined;
    return found[1] === "sketch.js" ? Number(found[2]) : found[2] - init.codeLine + 1;
  }

  /** What to write instead when knobs({ … }) reads the canvas size or one of its own knobs directly, if that's what the error is about. */
  function readTooEarly(message) {
    // WebKit calls every error in the sketch "Script error.", so the code has to say what went wrong.
    if (Object.keys(state.declared).length || !/^Script error|\b(width|height)\b|before initialization|uninitialized variable/.test(message || "")) return null;
    for (var i = 0; i < document.scripts.length; i++) {
      var script = document.scripts[i];
      var call = script.src ? null : /\b(?:(?:const|let|var)\s+(\w+)\s*=\s*)?(?:knobs|params)\((\{[\s\S]*?\})\)/.exec(script.textContent);
      if (!call) continue;
      var values = call[2].replace(/=>[^,}]*/g, "");
      var size = /(?:^|[^.\w])(width|height)\b(?!\s*:)/.exec(values);
      if (size) return size[1] + " isn’t known until setup() makes the canvas. In knobs(), write () => " + size[1] + " instead.";
      var knob = call[1] && new RegExp("\\b" + call[1] + "\\.\\w+").exec(values);
      if (knob) return knob[0] + " isn’t known until knobs() is done. In knobs(), write () => " + knob[0] + " instead.";
    }
    return null;
  }

  window.addEventListener("error", function (ev) {
    reportError({ message: readTooEarly(ev.message) || ev.message, stack: ev.error && ev.error.stack, place: ev.filename + ":" + ev.lineno });
  });

  // p5 can't start when the sketch has a function or var with one of its names, and only says so in the console.
  window.addEventListener("p5Ready", function () {
    var taken = Object.getOwnPropertyNames(window.p5.prototype).find(function (name) {
      var own = name[0] !== "_" && Object.getOwnPropertyDescriptor(window, name);
      return own && !own.configurable;
    });
    if (taken) reportError({ message: "p5.js already uses the name " + taken + ". Give yours another name." });
  });

  /** Replaces one of p5's globals. They're read-only, so it can't be assigned. */
  function replaceGlobal(name, make) {
    var original = window[name];
    if (typeof original !== "function") return;
    Object.defineProperty(window, name, { configurable: true, enumerable: true, writable: true, value: make(original) });
  }

  // p5 runs setup and draw inside promises, so their errors never reach window's error event.
  function reportErrorsFrom(name) {
    var original = window[name];
    if (typeof original !== "function") return;
    window[name] = function () {
      var self = this;
      return attempt(function () { return original.call(self); }, function (e) {
        if (name === "setup") state.setupFailed = true;
        reportError(e);
        throw e;
      });
    };
  }

  /** p5 makes a canvas with no width or height from anything else, and says nothing. It does take "500". */
  function checkCanvasSize(size) {
    ["width", "height"].forEach(function (side, i) {
      if (size[i] === null || size[i] === "" || !isFinite(size[i])) throw new Error("The canvas " + side + " needs to be a number, such as 800.");
    });
  }

  function patchGlobals() {
    replaceGlobal("noLoop", function (noLoop) {
      return function () {
        if (state.inSetup) state.still = true;
        return noLoop.apply(this, arguments);
      };
    });
    // p5 goes back to the display's density with every new canvas.
    replaceGlobal("pixelDensity", function (pixelDensity) {
      return function (density) {
        if (typeof density === "number") state.density = density;
        return pixelDensity.apply(this, arguments);
      };
    });
    replaceGlobal("createCanvas", function (createCanvas) {
      return function () {
        checkCanvasSize(arguments);
        var out = createCanvas.apply(this, arguments);
        if (window.pixelDensity() !== state.density) window.pixelDensity(state.density);
        if (mode === "svg") startRecording();
        computeKnobs();
        return out;
      };
    });
    replaceGlobal("resizeCanvas", function (resizeCanvas) {
      return function () {
        checkCanvasSize(arguments);
        var out = resizeCanvas.apply(this, arguments);
        computeKnobs();
        return out;
      };
    });
    // A page opened from disk can't fetch data.json. Like p5, this gives a new copy each time, since setup() re-runs.
    replaceGlobal("loadJSON", function (loadJSON) {
      return function (path, onLoad) {
        if (!answersLoad(path)) return loadJSON.apply(this, arguments);
        return Promise.resolve(JSON.parse(JSON.stringify(data()))).then(onLoad);
      };
    });
    // After an error in the sketch's own lines, setup and draw only fail because of it.
    if (state.lastError) return;
    reportErrorsFrom("setup");
    reportErrorsFrom("draw");
  }

  if (window.p5 && window.p5.registerAddon) window.p5.registerAddon(function (p5, fn, lifecycles) {
    if (mode === "svg") recordText(fn);

    lifecycles.presetup = function () {
      if (state.fixedTime || !state.playing) this.noLoop();
      this.randomSeed(state.seed);
      this.noiseSeed(state.seed);
      patchGlobals();
      state.still = false;
      state.inSetup = true;
    };

    lifecycles.postsetup = function () {
      state.inSetup = false;
      if (state.setupFailed) return;
      if (!state.canvasReady) {
        window.pixelDensity(state.density);
        computeKnobs();
      }
      if (state.fixedTime || !state.playing) this.noLoop();
      else if (shouldAnimateStill()) this.loop();
      var c = canvasEl();
      post("ready", {
        schema: state.schema,
        values: state.baseValues,
        loopSeconds: state.loopSeconds,
        still: state.still,
        width: this.width,
        height: this.height,
        seed: state.seed,
      });
      if (c) c.setAttribute("aria-label", "Sketch canvas");
    };

    lifecycles.predraw = function () {
      if (mode === "svg" && !state.recording) startRecording();
      if (!state.fixedTime && state.playing && this.isLooping()) {
        var dt = Math.min(this.deltaTime || 16.7, 100) / 1000;
        if (this.frameCount > 1) state.time += dt * state.speed;
      }
      if (state.still) reseed();
      applyAnimations();
    };

    var firstDrawPosted = false;
    lifecycles.postdraw = function () {
      var now = performance.now();
      state.frames++;
      if (!firstDrawPosted) {
        firstDrawPosted = true;
        post("firstFrame", {});
        if (mode === "thumbnail") sendThumbnail();
        if (mode === "svg") sendSvg();
      }
      if (now - state.lastTick > 100) {
        var fps = state.lastTick ? (state.frames * 1000) / (now - state.lastTick) : this.frameRate();
        state.lastTick = now;
        state.frames = 0;
        post("tick", {
          time: state.time,
          fps: fps,
          frameCount: this.frameCount,
          playing: state.playing && this.isLooping(),
        });
      }
    };
  });

  function pictureOf(c, w) {
    var h = Math.round((w * c.height) / c.width);
    var off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    off.getContext("2d").drawImage(c, 0, 0, w, h);
    return off.toDataURL("image/png");
  }

  function sendThumbnail() {
    var c = canvasEl();
    if (!c) return;
    post("thumbnail", { dataUrl: pictureOf(c, (init && init.thumbWidth) || 240), requestId: init.requestId });
  }

  /** The canvas as it is, without drawing it again. */
  function sendPicture(width, requestId) {
    attempt(function () {
      var c = canvasEl();
      post("frame", { dataUrl: pictureOf(c, Math.min(width, c.width)), requestId: requestId });
    }, failFrame(requestId));
  }

  // ---------- SVG ----------

  // Starts again with each canvas, since p5 records one canvas at a time.
  function startRecording() {
    if (state.recording) state.recording.end();
    state.recording = window.createShape();
    state.recording.begin({ draw: true });
  }

  var BASELINES = { top: "text-before-edge", middle: "central", bottom: "text-after-edge" };
  var ANCHORS = { center: "middle", right: "end", end: "end" };

  /** p5 leaves text out of the shapes it records, so this adds it. */
  function recordText(fn) {
    var adapters = fn._svgCaptureAdapters;
    fn._svgCaptureAdapters = function () {
      return Object.assign({}, adapters.call(this), { text: { intercept: interceptText } });
    };
  }

  function interceptText(renderer, recorder) {
    var ctx = renderer.drawingContext;
    if (!ctx || !ctx.fillText) return null;
    var restores = ["fillText", "strokeText"].map(function (name) {
      var original = ctx[name];
      ctx[name] = function (text, x, y) {
        if (recorder.active) recorder.addNode(textNode(recorder, ctx, name === "fillText", text, x, y));
        return original.apply(ctx, arguments);
      };
      return function () { ctx[name] = original; };
    });
    return function () { restores.forEach(function (restore) { restore(); }); };
  }

  function textNode(recorder, ctx, filled, text, x, y) {
    var fill = ctx.fillStyle;
    var drawn = recorder.p5._svgCaptureState(recorder);
    var attrs = { x: x, y: y, style: "font: " + ctx.font + "; white-space: pre" };
    if (ANCHORS[ctx.textAlign]) attrs["text-anchor"] = ANCHORS[ctx.textAlign];
    if (BASELINES[ctx.textBaseline]) attrs["dominant-baseline"] = BASELINES[ctx.textBaseline];
    return {
      type: "text",
      toSVGElement: function (visitor) {
        visitor.currentState = drawn;
        var el = visitor._createElement("text", attrs);
        visitor._applyStyle(el);
        // Text is black until the sketch picks a fill, while p5's own fill starts out white.
        if (filled && /^#/.test(fill)) el.setAttribute("fill", fill);
        el.setAttribute(filled ? "stroke" : "fill", "none");
        el.textContent = text;
        visitor._appendShapeElement(el);
      },
    };
  }

  function sendSvg() {
    attempt(function () {
      state.recording.end();
      post("svg", { svg: window.getSVG(state.recording), requestId: init.requestId });
    }, function (e) {
      post("svg", { error: (e && e.message) || String(e), requestId: init.requestId });
    });
  }

  // ---------- frames ----------

  function captureFrame(scale, requestId, t) {
    return attempt(function () {
      var prevDensity = window.pixelDensity();
      var wasLooping = window.isLooping();
      var prevTime = state.time;
      var rescaled = scale && scale !== prevDensity;
      window.noLoop();
      if (t != null) state.time = t;
      if (rescaled) window.pixelDensity(scale);
      else applyAnimations();
      return after(rescaled ? restart(false) : window.redraw(), function () {
        postFrame(requestId);
        if (rescaled) window.pixelDensity(prevDensity);
        if (rescaled || t != null) state.time = prevTime;
        return after(rescaled ? restart(false) : null, function () {
          if (wasLooping && state.playing && !state.fixedTime) window.loop();
        });
      });
    }, failFrame(requestId));
  }

  function postFrame(requestId) {
    var c = canvasEl();
    post("frame", { dataUrl: c.toDataURL("image/png"), requestId: requestId, width: c.width, height: c.height });
  }

  function failFrame(requestId) {
    return function (e) {
      post("frame", { error: (e && e.message) || String(e), requestId: requestId });
    };
  }

  // ---------- messages from Tendril ----------

  window.addEventListener("message", function (ev) {
    var m = ev.data;
    if (!m || m.source !== "tendril-host") return;
    switch (m.type) {
      case "setKnobs":
        Object.keys(m.values || {}).forEach(function (k) {
          state.baseValues[k] = m.values[k];
        });
        restart(false);
        break;
      case "setSeed":
        state.seed = m.seed;
        restart(true);
        break;
      case "setAnimations":
        state.animations = m.animations || {};
        applyAnimations();
        if (shouldAnimateStill()) window.loop();
        else if (state.still && window.isLooping() && !hasAnimations()) window.noLoop();
        if (!window.isLooping()) redraw();
        break;
      case "play":
        state.playing = true;
        state.fixedTime = false;
        state.lastTick = 0;
        state.frames = 0;
        window.loop();
        break;
      case "pause":
        state.playing = false;
        window.noLoop();
        break;
      case "step":
        state.time += (m.dt || 1 / 60) * (m.direction || 1);
        if (state.time < 0) state.time = 0;
        applyAnimations();
        redraw();
        break;
      case "setTime":
        state.time = Math.max(0, m.time);
        applyAnimations();
        if (m.replay) restart(false);
        else redraw();
        break;
      case "setSpeed":
        state.speed = m.speed;
        break;
      case "restart":
        restart(true);
        break;
      case "capture":
        captureFrame(m.scale, m.requestId, m.time);
        break;
      case "animationFrame":
        runAnimationFrame();
        break;
      case "picture":
        sendPicture(m.width, m.requestId);
        break;
      case "renderFrame":
        state.fixedTime = true;
        state.playing = false;
        window.noLoop();
        state.time = m.time;
        applyAnimations();
        attempt(function () {
          return after(window.redraw(), function () { postFrame(m.requestId); });
        }, failFrame(m.requestId));
        break;
    }
  });

  // Events in an iframe never reach the app, so it's told where to open its menu.
  if (hosted && mode === "live") {
    window.addEventListener("contextmenu", function (ev) {
      if (ev.defaultPrevented) return;
      ev.preventDefault();
      post("contextmenu", { x: ev.clientX, y: ev.clientY });
    });

    var TEXT_FIELDS = "input:not([type=color]), textarea, [contenteditable]";
    var TAKES_KEYS = "input, textarea, select, button, a[href], [contenteditable]";

    // Neither do keys. Shortcuts with ⌘ or Ctrl, and Escape, always go to the app, except undo and redo in a text field the sketch made.
    window.addEventListener("keydown", function (ev) {
      if (!init.keys) return;
      var target = ev.target;
      var within = function (fields) { return !!(target.closest && target.closest(fields)); };
      var mod = ev.metaKey || ev.ctrlKey;
      if (!mod && ev.key !== "Escape" && (init.keys.sketch || within(TAKES_KEYS))) return;
      if (/^[zy]$/i.test(ev.key) && within(TEXT_FIELDS)) return;
      if (mod ? init.keys.app.indexOf(ev.key.toLowerCase()) !== -1 : ev.key === " ") ev.preventDefault();
      post("key", { pressed: { key: ev.key, code: ev.code, metaKey: ev.metaKey, ctrlKey: ev.ctrlKey, shiftKey: ev.shiftKey, altKey: ev.altKey, repeat: ev.repeat } });
    });
  }

  // ---------- standalone panel (outside Tendril) ----------

  var guiScheduled = false;
  function scheduleGui() {
    if (guiScheduled) return;
    guiScheduled = true;
    setTimeout(buildGui, 0);
  }

  function loadGui(cb) {
    if (window.lil && window.lil.GUI) return cb();
    var s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/lil-gui@0.21/dist/lil-gui.umd.min.js";
    s.onload = cb;
    document.head.appendChild(s);
  }

  /** Moves the panel's sliders for knobs whose range depends on another knob. */
  function updateGui() {
    computedKeys().forEach(function (key) {
      var p = state.schema[key];
      var ctl = state.controls[key];
      if (!ctl) return;
      if (isNumeric(p)) ctl.min(p.min).max(p.max).step(p.step);
      ctl.updateDisplay();
    });
  }

  function buildGui() {
    loadGui(function () {
      if (!window.lil) return;
      var gui = new window.lil.GUI({ title: "Tendril" });
      state.gui = gui;
      var model = { seed: state.seed, newSeed: function () {
        model.seed = Math.floor(Math.random() * 100000);
        state.seed = model.seed;
        gui.controllersRecursive().forEach(function (c) { c.updateDisplay(); });
        restart(true);
      } };
      gui.add(model, "seed", 0, 99999, 1).name("Seed").onFinishChange(function (v) {
        state.seed = v;
        restart(true);
      });
      gui.add(model, "newSeed").name("New seed");
      var shown = {};
      Object.keys(state.schema).forEach(function (key) {
        var p = state.schema[key];
        var ctl;
        Object.defineProperty(shown, key, {
          get: function () { return settledValue(key); },
          set: function (v) { state.baseValues[key] = v; },
          enumerable: true,
        });
        if (isNumeric(p)) ctl = gui.add(shown, key, p.min, p.max, p.step);
        else if (p.type === "bool") ctl = gui.add(shown, key);
        else if (p.type === "color") ctl = gui.addColor(shown, key);
        else if (p.type === "choice") ctl = gui.add(shown, key, p.options);
        else if (p.type === "palette") {
          var folder = gui.addFolder(p.label);
          state.baseValues[key].forEach(function (_, i) {
            folder.addColor(state.baseValues[key], i).name(String(i + 1)).onChange(function () { restart(false); });
          });
          return;
        }
        state.controls[key] = ctl;
        if (ctl) ctl.name(p.label).onChange(function () { restart(false); });
      });
    });
  }

  // ---------- exports ----------

  var api = {
    knobs: knobs,
    params: knobs,
    seed: seed,
    rand: deprecated(rand, "rand() is deprecated, and a future version of tendril.js will remove it. Use random() instead."),
    randInt: deprecated(randInt, "randInt() is deprecated, and a future version of tendril.js will remove it. Use floor(random(min, max)) instead."),
    pick: deprecated(pick, "pick() is deprecated, and a future version of tendril.js will remove it. Use random(list) instead."),
    chance: chance,
    time: time,
    phase: phase,
    loopLength: loopLength,
    loopNoise: loopNoise,
    osc: osc,
    ease: ease,
    canvasSize: canvasSize,
    data: data,
    hosted: hosted,
    mode: mode,
  };
  window.tendril = api;
  Object.keys(api).forEach(function (k) {
    if (k !== "hosted" && k !== "mode") window[k] = api[k];
  });
})();
