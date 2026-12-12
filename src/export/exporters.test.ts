import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { P5_VERSIONS, type Sketch } from "../lib/sketchFormat";

const flags = vi.hoisted(() => ({ mac: false, tauri: false, params: {} as Record<string, unknown> }));
const backend = vi.hoisted(() => ({ writeBinaryFile: vi.fn(), writeTextFile: vi.fn() }));
const live = vi.hoisted(() => ({ capture: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/path", () => ({ join: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn(), save: vi.fn() }));
vi.mock("@tauri-apps/plugin-opener", () => ({ revealItemInDir: vi.fn() }));
vi.mock("../app/commands", () => ({
  get isMac() {
    return flags.mac;
  },
}));
vi.mock("../lib/backend", () => ({
  backend,
  get inTauri() {
    return flags.tauri;
  },
  invoke: vi.fn(),
}));
vi.mock("../sketch/LiveFrame", () => ({ liveController: { current: live } }));
vi.mock("../sketch/offscreen", () => ({ mountExportFrame: vi.fn(), renderSvg: vi.fn() }));
vi.mock("../state/store", () => ({
  currentKnobs: () => flags.params,
  getState: vi.fn(),
  runtimeJs: async () => "/* runtime */",
}));

const { save } = await import("@tauri-apps/plugin-dialog");
const { renderSvg } = await import("../sketch/offscreen");
const { getState } = await import("../state/store");
const { exportPng, exportSingleHtml, exportSvg, revealLabel, singleHtml, usesPixelFeatures } = await import("./exporters");

describe("usesPixelFeatures", () => {
  test.each([
    "loadPixels();",
    "updatePixels();",
    "blendMode(ADD);",
    "drawingContext.shadowBlur = 20;",
    "const g = createGraphics(100, 100);",
    "createCanvas(400, 400, WEBGL);",
    "tint(255, 100);",
    "pixels[i] = 255;",
    "pixels [i + 1] = 0;",
    "filter(BLUR, 3);",
    "image(img, 0, 0);",
    "  image(img, 0, 0);",
    "image (img, 0, 0);",
    "const c = get(10, 10);",
    "set(1, 1, color(255));",
    "if (x) { filter(GRAY); }",
    "fill(0);\nimage(img, 0, 0);",
  ])("flags pixel-only code: %s", (code) => {
    expect(usesPixelFeatures(code)).toBe(true);
  });

  test.each([
    "",
    "circle(width / 2, height / 2, 100);",
    "fill(255, 0, 0); rect(0, 0, 10, 10); line(0, 0, 5, 5);",
    "const seen = new Map(); seen.set(key, 1); seen.get(key);",
    "const odd = values.filter((v) => v % 2);",
    "const x = myfilter(3);",
    "imageMode(CENTER);",
    "const pixelsPerCell = 4;",
    "const pixelCount = pixels.length;",
    "const getValue = () => 1;",
    "noFill(); beginShape(); vertex(1, 2); endShape();",
    "const settings = {};",
  ])("lets plain vector code through: %s", (code) => {
    expect(usesPixelFeatures(code)).toBe(false);
  });

  test("finds a pixel call anywhere in a longer sketch", () => {
    const code = ["function setup() {", "  createCanvas(400, 400);", "}", "function draw() {", "  circle(1, 2, 3);", "  filter(INVERT);", "}"].join("\n");
    expect(usesPixelFeatures(code)).toBe(true);
  });
});

describe("revealLabel", () => {
  test("names Finder on a Mac", () => {
    flags.mac = true;
    expect(revealLabel()).toBe("Reveal in Finder");
    flags.mac = false;
  });

  test("names a file manager elsewhere", () => {
    flags.mac = false;
    expect(["Show in Explorer", "Show in file manager"]).toContain(revealLabel());
  });
});

describe("singleHtml", () => {
  const sketch = (over: Partial<Sketch> & { files?: Record<string, string> } = {}): Sketch => ({
    id: "demo",
    path: "/sketches/demo",
    files: { "sketch.js": "function draw() {}", ...over.files },
    meta: { title: "Demo", seed: 42, ...over.meta },
  });

  const assets: Record<string, string> = { [`vendor/p5-${P5_VERSIONS[0]}.min.js`]: "/* p5 */", "vendor/lil-gui.umd.min.js": "/* gui */" };

  afterEach(() => {
    vi.unstubAllGlobals();
    flags.params = {};
  });

  function stubFetch(files: Record<string, string> = assets) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const path = Object.keys(files).find((p) => url.endsWith(p));
        return path ? { ok: true, text: async () => files[path] } : { ok: false, text: async () => "" };
      }),
    );
  }

  test("inlines p5, lil-gui, the init script, the runtime and the sketch in that order", async () => {
    stubFetch();
    const html = await singleHtml(sketch());
    const order = ["/* p5 */", "/* gui */", "window.__TENDRIL_INIT__", "/* runtime */", "function draw() {}"].map((s) => html.indexOf(s));
    expect(order.every((i) => i > -1)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  test("starts the page from the sketch's seed, params and animations, with live params winning", async () => {
    stubFetch();
    flags.params = { size: 9 };
    const animations = { a: { kind: "oscillate", from: 0, to: 1 } };
    const html = await singleHtml(sketch({ meta: { title: "Demo", seed: 42, params: { size: 1, color: "#fff" }, animations: animations as never, size: [300, 200] } }));
    const init = JSON.parse(/window\.__TENDRIL_INIT__ = (.*);/.exec(html)![1]);
    expect(init).toEqual({ seed: 42, params: { size: 9, color: "#fff" }, animations, size: [300, 200] });
  });

  test("defaults the init animations and size when the sketch has none", async () => {
    stubFetch();
    const html = await singleHtml(sketch());
    const init = JSON.parse(/window\.__TENDRIL_INIT__ = (.*);/.exec(html)![1]);
    expect(init).toEqual({ seed: 42, params: {}, animations: {}, size: null });
  });

  test("escapes the title", async () => {
    stubFetch();
    const html = await singleHtml(sketch({ meta: { title: 'A <b> & "c"', seed: 1 } }));
    expect(html).toContain("<title>A &lt;b&gt; &amp; &quot;c&quot;</title>");
  });

  test("keeps a closing script tag in the sketch from ending its script early", async () => {
    stubFetch();
    const html = await singleHtml(sketch({ files: { "sketch.js": 'const s = "</script><b>"; // </script>' } }));
    expect(html).toContain('const s = "<\\/script><b>"; // <\\/script>');
    expect(html.match(/<\/script>/gi)).toHaveLength(html.match(/<script>/gi)!.length);
  });

  test("keeps a closing style tag in the CSS from ending its style early", async () => {
    stubFetch();
    const html = await singleHtml(sketch({ files: { "sketch.js": "", "style.css": "body{} /* </style> */" } }));
    expect(html).toContain("<\\/style>");
    expect(html.match(/<\/style>/gi)).toHaveLength(1);
  });

  test("keeps the case of escaped closing tags", async () => {
    stubFetch();
    const html = await singleHtml(sketch({ files: { "sketch.js": 'const s = "</SCRIPT>";', "style.css": "/* </Style> */" } }));
    expect(html).toContain('const s = "<\\/SCRIPT>";');
    expect(html).toContain("/* <\\/Style> */");
  });

  test("uses the default style when the sketch has no CSS", async () => {
    stubFetch();
    const html = await singleHtml(sketch());
    expect(html).toContain("place-items: center;");
  });

  test("escapes angle brackets in params so they cannot close the init script", async () => {
    stubFetch();
    flags.params = { label: "</script><script>alert(1)</script>" };
    const html = await singleHtml(sketch());
    expect(html).not.toContain("</script><script>alert");
    const init = JSON.parse(/window\.__TENDRIL_INIT__ = (.*);/.exec(html)![1]);
    expect(init.params.label).toBe("</script><script>alert(1)</script>");
  });

  test("includes the data file as a global when the sketch has valid data", async () => {
    stubFetch();
    const html = await singleHtml(sketch({ files: { "sketch.js": "", "data.json": '[{"name":"</script>"}]' } }));
    expect(html).toContain('window.TENDRIL_DATA = [{"name":"\\u003c/script>"}];');
    expect(JSON.parse(/window\.__TENDRIL_INIT__ = (.*);/.exec(html)![1])).not.toHaveProperty("data");
  });

  test("leaves the data script out when there is no data or it is not valid JSON", async () => {
    stubFetch();
    expect(await singleHtml(sketch())).not.toContain("TENDRIL_DATA");
    expect(await singleHtml(sketch({ files: { "sketch.js": "", "data.json": "not json" } }))).not.toContain("TENDRIL_DATA");
  });

  test("still includes data that is the JSON value null", async () => {
    stubFetch();
    const html = await singleHtml(sketch({ files: { "sketch.js": "", "data.json": "null" } }));
    expect(html).toContain("window.TENDRIL_DATA = null;");
  });

  test("fails with a readable message when a vendor file is missing", async () => {
    stubFetch({ [`vendor/p5-${P5_VERSIONS[0]}.min.js`]: "/* p5 */" });
    await expect(singleHtml(sketch())).rejects.toThrow("Couldn’t load vendor/lil-gui.umd.min.js.");
  });
});

describe("saving an export", () => {
  const dataUrl = "data:image/png;base64,AAAA";
  const exports = [
    { label: "PNG image", ext: "png", name: "demo-42.png", run: () => exportPng(1) },
    { label: "PNG image", ext: "png", name: "demo-42@2x.png", run: () => exportPng(2) },
    { label: "SVG image", ext: "svg", name: "demo-42.svg", run: exportSvg },
    { label: "Web page", ext: "html", name: "demo.html", run: exportSingleHtml },
  ];

  beforeEach(() => {
    const current: Sketch = { id: "demo", path: "/sketches/demo", files: { "sketch.js": "" }, meta: { title: "Demo", seed: 42 } };
    vi.mocked(getState).mockReturnValue({ current, runtime: { time: 0 } } as never);
    live.capture.mockResolvedValue({ dataUrl });
    vi.mocked(renderSvg).mockResolvedValue("<svg/>");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, text: async () => "" })),
    );
  });

  afterEach(() => {
    flags.tauri = false;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  describe("in the app", () => {
    beforeEach(() => {
      flags.tauri = true;
    });

    test.each(exports)("asks where to save $name and returns the path", async ({ label, ext, name, run }) => {
      vi.mocked(save).mockResolvedValue(`/art/${name}`);
      expect(await run()).toEqual({ path: `/art/${name}` });
      expect(save).toHaveBeenCalledWith({ defaultPath: name, filters: [{ name: label, extensions: [ext] }] });
    });

    test.each(exports)("writes nothing when saving $name is canceled", async ({ run }) => {
      vi.mocked(save).mockResolvedValue(null);
      expect(await run()).toBeNull();
      expect(backend.writeBinaryFile).not.toHaveBeenCalled();
      expect(backend.writeTextFile).not.toHaveBeenCalled();
    });

    test("writes a PNG as binary, and SVG and HTML as text", async () => {
      vi.mocked(save).mockResolvedValue("/art/out");
      await exportPng(1);
      expect(backend.writeBinaryFile).toHaveBeenCalledExactlyOnceWith("/art/out", dataUrl);
      expect(backend.writeTextFile).not.toHaveBeenCalled();
      await exportSvg();
      expect(backend.writeTextFile).toHaveBeenLastCalledWith("/art/out", "<svg/>");
      await exportSingleHtml();
      expect(backend.writeTextFile).toHaveBeenLastCalledWith("/art/out", expect.stringContaining("<title>Demo</title>"));
      expect(backend.writeBinaryFile).toHaveBeenCalledOnce();
    });
  });

  describe("in a browser", () => {
    const link = { href: "", download: "", click: vi.fn(), remove: vi.fn() };
    let blobs: Blob[];

    beforeEach(() => {
      vi.useFakeTimers();
      blobs = [];
      vi.stubGlobal("document", { createElement: () => link, body: { appendChild: vi.fn() } });
      vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
        blobs.push(blob as Blob);
        return "blob:export";
      });
      vi.spyOn(URL, "revokeObjectURL").mockReturnValue();
    });

    test.each(exports)("downloads $name without asking", async ({ name, run }) => {
      expect(await run()).toEqual({ downloaded: true });
      expect(link.download).toBe(name);
      expect(link.click).toHaveBeenCalledOnce();
      expect(save).not.toHaveBeenCalled();
    });

    test("downloads a PNG from its data URL, and SVG and HTML as typed blobs", async () => {
      await exportPng(1);
      expect(link.href).toBe(dataUrl);
      await exportSvg();
      await exportSingleHtml();
      expect(link.href).toBe("blob:export");
      expect(blobs.map((b) => b.type)).toEqual(["image/svg+xml", "text/html"]);
      expect(await blobs[0].text()).toBe("<svg/>");
    });
  });
});
