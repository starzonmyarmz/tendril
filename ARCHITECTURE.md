# Tendril architecture

Tendril is a Tauri 2 desktop app (Rust shell in `src-tauri/`) with a React + TypeScript front end (`src/`) and p5.js sketches running in iframes.

## Sketch format

A sketch is a folder in `~/Documents/Tendril/Sketches/<id>/`:

| File | Purpose |
| --- | --- |
| `index.html` | Plain p5 page: loads p5 from jsDelivr (the version the sketch is pinned to), `tendril.js`, optional `data.js`, then `sketch.js`. Works in any browser. |
| `sketch.js` | The sketch (p5 global mode). The source of truth: edited as code or as blocks, and saved as typed even when it doesn’t parse. |
| `style.css` | Page style. |
| `tendril.js` | Copy of the runtime (`runtime/tendril.js`). |
| `tendril.json` | Metadata: title, seed, knob values, animations, history, techniques, size. Type: `SketchMeta` in `src/lib/sketchFormat.ts`. The canvas size normally lives in sketch.js, where choosing one in the app writes it (`src/lib/canvasSize.ts`). `size` overrides `canvasSize()` only when the code has no plain numbers to change, or in an older sketch that was saved with one, until its size next changes. |
| `blocks.json` | Workspace JSON (in the format Blockly used), plus `codeHash`, the fingerprint of the sketch.js it was saved with. Saved after every edit while the code parses, so it keeps the last good blocks. |
| `data.json` | Loaded data, if any. The app reads this one. |
| `data.js` | `data.json` as a script (`window.TENDRIL_DATA = …`), because a page opened from disk can’t fetch a JSON file. Written with `data.json`, and brought up to date when the sketch is opened or `data.json` changes on disk. |
| `thumb.png` | Library thumbnail. |

## p5.js

Each sketch is pinned to a p5.js version, because a new p5 can change how a sketch draws. The pin is the version its `index.html` loads, so a browser and the app agree and there’s nothing else to keep in step. `p5Version` in `src/lib/sketchFormat.ts` reads it. The canvas, thumbnails and exports all run it, duplicates keep it, and new sketches start on the newest.

Tendril comes with every version in `P5_VERSIONS`, so pinned sketches work offline. A sketch on any other version, such as p5 1, moves to the newest, and its `index.html` is updated the next time it’s edited.

To add a p5 version:

1. Keep the current one under an alias: `npm install --save-exact p5-2.4.0@npm:p5@2.4.0`.
2. Install the new one as `p5`, with `--save-exact`, and put it first in `P5_VERSIONS`. A test fails if the list and `package.json` differ.
3. Check that `runtime/tendril.js` works with every version in the list, since all sketches share one runtime.

## Blocks and code

Every sketch can be shown as blocks (`src/blocks/`). `workspaceFor` in `sync.ts` uses `blocks.json` while its `codeHash` matches sketch.js; otherwise `decompile.ts` reads sketch.js into blocks. The reader matches statements and values against templates generated from each block’s own generator, keeps anything else as text in the Code blocks (`defs/code.ts`: functions, lines, `if`/`for` headers, values), and checks its work by compiling the blocks back and comparing syntax trees. Code laid out the way the setup and draw blocks write it is read back into those hats. Older sketches’ `rand()`, `randInt()` and `pick()` are read as p5’s `random()` (`oldRandom.ts`), but only where it’s sure to draw the same: `pick("abc")` gives a letter and `random("abc")` gives `NaN`. `Math.round()`, `Math.ceil()` and `Math.floor()` are read as p5’s versions (`oldRounding.ts`), except in code that runs before p5 has loaded, where only `Math` exists. Viewing never changes sketch.js, with one exception: a block sketch saved before `codeHash` existed (the `legacy` source). Its blocks win, so opening it in Edit rewrites sketch.js if they compile to something different. Workspaces that hold Code hats compile in program mode (`compileProgram` in `registry.ts`), which lays the hats out in order and adds nothing.

Angle blocks always say degrees. In a sketch that doesn’t call `angleMode(DEGREES)`, p5 works in radians, so they write `rotate(radians(45))`, and only that reads back as a block (`TendrilGenerator.angle`). Each unit has its own set of templates. `rotate(45)` stays as text there, because the block would say 45 degrees. A generator for a block that takes an angle must pass it through `g.angle`.

When a block reads the data, the setup block loads it the p5 way: `rows = await loadJSON("data.json")` first in an `async setup()`. In program mode data blocks read the variable the sketch’s own `setup()` loads data.json into, or `data()` when it loads none (`rows.ts`). Block sketches from before this call `data()`. They still read back as setup and draw blocks, and the next block edit changes them to `loadJSON`.

The code panel under the blocks (`CodePanel.tsx`, `CodeEditor.tsx`) is a CodeMirror editor for sketch.js. Whichever side is edited drives the other (`BlocksView.tsx`): once typing pauses, the code is read into blocks (keeping stack positions, `positions.ts`, and the blocks the edit didn’t touch, `keepBlocks.ts`) and the stage re-runs; a block edit changes only the lines it changed (`rewriteLines` in `lines.ts`). Code that doesn’t parse is still saved, while the last good blocks stay, dimmed and locked (`workspaceFor` returns `paused`). The workspace’s undo steps hold the code with the blocks, so one history covers both panes. `BlocksView` keeps the last sketch’s workspace when it closes (`Session`), so the history survives a trip to Play. In a lesson the code is read-only. The same bar opens the data in its place (`src/data/DataTable.tsx`): the rows of data.json as the sketch sees them, read by `sketchData` in `src/data/store.ts`. Names are suggested while typing (`completions.ts`): knob names come from the editor’s own syntax tree, since code being typed rarely parses.

`suggest.ts` finds ways to make the code shorter or faster, with fixed rules on acorn’s syntax tree. A fix has to draw the same picture, so a rule that can’t be sure stays quiet, and in a sketch made of blocks it can’t turn a block into text (it’s checked with `decompile`). Before adding a rule about speed, time it on the p5 version in `package.json`: in p5 2.4.0, moving `fill()` out of a loop or replacing `dist()` saves next to nothing, while `loadPixels()` takes most of a millisecond on a 1080 × 1080 canvas.

The editor is Tendril’s own (`src/blocks/engine/` and `src/blocks/editor/`). `engine/spec.ts` turns the Blockly-style JSON definitions in `defs/` into block specs, `engine/model.ts` holds the workspace (blocks, variables, snapshot undo, editing operations) and reads and writes blocks.json, and `engine/codegen.ts` is a JavaScript generator that keeps Blockly’s precedence, naming and comment rules, so generated code didn’t change when Blockly was removed. `editor/` draws blocks as HTML: a toolbox, a flyout, and a canvas with pan and zoom (`useCanvasView.ts`) and drag-and-drop (`useBlockDrag.ts`). Each block redraws only when something it draws itself changes (`drawnKey` in `BlockView.tsx`), so anything new a block shows has to be part of that key or watched with `useRedrawOn`. A definition with `grows: true` (“pick one of”) repeats its last input: the inputs are a list named A, B, C and so on, with one empty input at the end, and `fitList` keeps it that way. Its length isn’t saved, since the inputs say it.

## Runtime (`runtime/tendril.js`)

Loaded after p5 and before `sketch.js`. Globals: `knobs(schema)` (`params(schema)` is the older name and still works), `seed()`, `chance(p)`, `canvasSize(w, h)`, `loopLength(s)`, `time()`, `phase()`, `loopNoise(x, y, r)`, `osc(min, max, period)`, `ease(name, t)`, `data()`. `rand`, `randInt` and `pick` are deprecated: p5’s `random()` does the same. They keep working until a breaking release. It also answers p5’s `loadJSON("data.json")` with the data it already has, since neither the app’s frame nor a page opened from disk can fetch the file. `setup()` re-runs on every knob change, so each call gives a new copy, as p5 does, and it settles before the browser can paint. Knob types: `range`, `int`, `bool`, `color`, `palette`, `choice` (types in `runtime/tendril.d.ts`). Shorthands: number → range, boolean → bool, `"#hex"` → color, array of hex → palette, array of strings → choice. A knob that depends on the canvas gives functions, e.g. `x: { min: 0, max: () => width, value: () => width / 2 }`: p5 has no `width` when `knobs()` runs, so the runtime calls them each time the sketch makes or resizes its canvas, and only then reports the schema. The functions can read other knobs too (`max: () => P.offset`), in any order: reading one that isn’t worked out yet works it out first (`computeKnobs`). They see knobs’ own values, not animated ones, so ranges hold still. When a range moves past a value someone set, the sketch and the panel show the end of the range, but the set value is kept for when the range grows back.

Sketches should be a pure function of seed + knobs + `time()` so that any frame can be re-rendered: seeds are applied before `setup`, and knob changes re-run `setup()`.

`src/reference/runtime.ts` documents each function. The reference window (`reference.html`, opened from Help by `menu.rs`), the code panel’s hover cards and its suggestions all read it, and a test fails if it and the runtime’s `api` don’t list the same functions. To deprecate one, mark its entry `deprecated` and wrap it in the runtime’s `deprecated()`: the reference and hover cards say so, the code panel stops offering it and suggests the replacement, and a page outside Tendril logs a warning.

Inside the app the runtime reads `window.__TENDRIL_INIT__` (`FrameInit` in `src/sketch/srcdoc.ts`) and talks over `postMessage`:

- host → sketch (`{source: "tendril-host", type, …}`): `setKnobs`, `setSeed`, `setAnimations`, `play`, `pause`, `step`, `setTime`, `setSpeed`, `restart`, `animationFrame`, `capture {scale, time, requestId}`, `picture {width, requestId}`, `renderFrame {time, requestId}`.
- sketch → host (`{source: "tendril-sketch", frameId, type, …}`): `ready`, `schema`, `loop`, `tick`, `error`, `contextmenu {x, y}`, `key {pressed}`, `wantFrame`, `firstFrame`, `thumbnail`, `svg`, `frame`.

A sketch can be code from anyone, and the app’s page can read and write files. So every iframe that runs one is sandboxed without `allow-same-origin` (`SKETCH_SANDBOX`), which gives it an origin of its own: the app can’t look inside it, and it can’t look at the app. `onFrameMessage` takes messages only from the frame they claim to be from. As a second guard, `picked.rs` opens the file dialogs itself and keeps what was picked, and the commands that read or write files outside the library refuse any other path. WebKit slows a page like that to about 20 frames a second until it’s clicked, so on the canvas the runtime replaces `requestAnimationFrame`: it sends `wantFrame`, and the app answers with `animationFrame` on its own next frame. `localStorage` isn’t available there either, so the runtime stands in one that lasts until the sketch reloads.

It hooks into p5 2 as an add-on (`registerAddon`). p5’s `redraw()` is async, so anything that reads the canvas waits for it. SVG export uses p5’s own recorder, which is experimental and leaves out text, so the runtime adds text.

Outside the app (in a browser) it shows a lil-gui panel instead.

## Front end

- `src/state/store.ts`: one global store (`useStore(selector)`, `setState`, `actions`). `actions.updateFiles(files)` saves files and reloads the canvas. `sendLive(msg)` talks to the live iframe.
- `src/state/undoSteps.ts`: undo for what’s set in Play (knobs, seeds, animations and canvas size), apart from the workspace’s undo in Edit. An action calls `remember` in the store with the values it’s about to replace. A step holds only those, so undoing it keeps what Edit changed since. Quick changes to one thing are one step, and a step adds at most one version to History.
- `src/sketch/`: `buildSrcdoc` (iframe document), `sketchInit` (the seed, params, animations, size and data a sketch starts from, for the canvas, thumbnails and exports), `bridge.ts` (`FrameController`, `onFrameMessage`), `LiveFrame.tsx` (stage iframe; `liveController.current` is its controller), `forwardKeys.ts` (repeats keys pressed in the stage iframe to the app; the runtime sends them, keeping plain ones for a sketch that handles keys), `offscreen.ts` (`renderThumbnail`, `renderSvg`, `mountExportFrame` for frame-by-frame export), `useThumbnail`.
- `src/app/`: shell (TitleBar, Sidebar, Stage, PlaybackBar, VariationStrip, KnobPanel).
- `src/tutorials/`: lessons (`tutorials.ts`), the runner that checks each step as the sketch changes, and the Coach card. A step’s `check` returns true once it’s done, a sentence saying what’s missing while the learner is partway, or false. Check what the numbers do, not only that a block is there (`dataChecks.ts`), or a step can be ticked while the picture is wrong. A lesson with `sampleData` starts with that file attached.
- Extension points: `registerDialog(name, Component)` in `src/app/registry.ts` (open with `actions.openDialog(name, props)`), and `registerCommands(key, provider)` in `src/app/commands.ts` (feeds the ⌘K palette). Feature modules register themselves as side effects and are imported from `src/features/index.ts`.
- `src/lib/backend.ts`: Tauri `invoke` wrappers. In a plain browser (`npm run dev`) the library falls back to localStorage, so the UI can be developed without Tauri.

## Art direction

The app is the gallery wall; the art is the only color. The design system (tokens, type, spacing, layers, components) is in `DESIGN.md`.

## Running

```sh
npm install
npm run app      # desktop app (Tauri)
npm run dev      # front end only, in a browser at http://localhost:1420
```
