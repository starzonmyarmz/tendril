# Tendril architecture

Tendril is a Tauri 2 desktop app (Rust shell in `src-tauri/`) with a React + TypeScript front end (`src/`) and p5.js sketches running in iframes.

## Sketch format

A sketch is a folder in `~/Documents/Tendril/Sketches/<id>/`:

| File | Purpose |
| --- | --- |
| `index.html` | Plain p5 page: loads p5 from jsDelivr, `tendril.js`, optional `data.js`, then `sketch.js`. Works in any browser. |
| `sketch.js` | The sketch (p5 global mode). The source of truth: editing blocks rewrites it. |
| `style.css` | Page style. |
| `tendril.js` | Copy of the runtime (`runtime/tendril.js`). |
| `tendril.json` | Metadata: title, seed, param values, animations, presets, history, techniques, size. Type: `SketchMeta` in `src/lib/sketchFormat.ts`. |
| `blocks.json` | Workspace JSON (in the format Blockly used), saved after a block edit, plus `codeHash`, the fingerprint of the sketch.js it compiled to. |
| `data.json` | Loaded data, if any. Exports turn it into `data.js` (`window.TENDRIL_DATA = …`). |
| `thumb.png` | Library thumbnail. |

## Blocks and code

Every sketch can be shown as blocks (`src/blocks/`). `workspaceFor` in `sync.ts` uses `blocks.json` while its `codeHash` matches sketch.js; otherwise `decompile.ts` reads sketch.js into blocks. The reader matches statements and values against templates generated from each block's own generator, keeps anything else as text in the Code blocks (`defs/code.ts`: functions, lines, `if`/`for` headers, values), and checks its work by compiling the blocks back and comparing syntax trees. Viewing never writes; editing a block rewrites sketch.js. Workspaces that hold Code hats compile in program mode (`compileProgram` in `registry.ts`), which lays the hats out in order and adds nothing.

The editor is Tendril's own (`src/blocks/engine/` and `src/blocks/editor/`). `engine/spec.ts` turns the Blockly-style JSON definitions in `defs/` into block specs, `engine/model.ts` holds the workspace (blocks, variables, snapshot undo, editing operations) and reads and writes blocks.json, and `engine/codegen.ts` is a JavaScript generator that keeps Blockly's precedence, naming and comment rules, so generated code didn't change when Blockly was removed. `editor/` draws blocks as HTML: a toolbox, a flyout, and a canvas with pan, zoom and drag-and-drop.

## Runtime (`runtime/tendril.js`)

Loaded after p5 and before `sketch.js`. Globals: `params(schema)`, `seed()`, `rand`, `randInt`, `pick`, `chance`, `canvasSize(w, h)`, `loopLength(s)`, `time()`, `phase()`, `loopNoise(x, y, r)`, `osc(min, max, period)`, `ease(name, t)`, `data()`. Param types: `range`, `int`, `bool`, `color`, `palette`, `choice` (types in `runtime/tendril.d.ts`). Shorthands: number → range, boolean → bool, `"#hex"` → color, array of hex → palette, array of strings → choice.

Sketches should be a pure function of seed + params + `time()` so that any frame can be re-rendered: seeds are applied before `setup`, and param changes re-run `setup()`.

Inside the app the runtime reads `window.__TENDRIL_INIT__` (`FrameInit` in `src/sketch/srcdoc.ts`) and talks over `postMessage`:

- host → sketch (`{source: "tendril-host", type, …}`): `setParams`, `setSeed`, `setAnimations`, `play`, `pause`, `step`, `setTime`, `setSpeed`, `restart`, `capture {scale, time, requestId}`, `renderFrame {time, requestId}`, `getSvg`.
- sketch → host (`{source: "tendril-sketch", frameId, type, …}`): `ready`, `schema`, `loop`, `tick`, `error`, `firstFrame`, `thumbnail`, `svg`, `frame`.

Outside the app (browser, CodePen) it shows a lil-gui panel instead.

## Front end

- `src/state/store.ts`: one global store (`useStore(selector)`, `setState`, `actions`). `actions.updateFiles(files)` saves files and reloads the canvas. `sendLive(msg)` talks to the live iframe.
- `src/sketch/`: `buildSrcdoc` (iframe document), `bridge.ts` (`FrameController`, `onFrameMessage`), `LiveFrame.tsx` (stage iframe; `liveController.current` is its controller), `offscreen.ts` (`renderThumbnail`, `renderSvg`, `mountExportFrame` for frame-by-frame export), `useThumbnail`.
- `src/app/`: shell (TitleBar, Sidebar, Stage, PlaybackBar, SeedStrip, ParamPanel, CodeView).
- Extension points: `registerDialog(name, Component)` in `src/app/registry.ts` (open with `actions.openDialog(name, props)`), and `registerCommands(key, provider)` in `src/app/commands.ts` (feeds the ⌘K palette). Feature modules register themselves as side effects and are imported from `src/features/index.ts`.
- `src/lib/backend.ts`: Tauri `invoke` wrappers. In a plain browser (`npm run dev`) the library falls back to localStorage, so the UI can be developed without Tauri.

## Art direction

The app is the gallery wall; the art is the only color. Neutral paper/charcoal palette (tokens in `src/styles/tokens.css`), hairline borders, Instrument Sans for UI, Instrument Serif for sketch titles, DM Mono for numbers. No gradients, glow, emoji, or candy colors. Animations 150–200ms ease-out.

## Running

```sh
npm install
npm run app      # desktop app (Tauri)
npm run dev      # front end only, in a browser at http://localhost:1420
```
