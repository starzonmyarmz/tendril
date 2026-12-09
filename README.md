# Tendril

An open-source desktop app for making generative art, built for curious beginners. You build artwork with drag-and-drop blocks, and every sketch is ordinary p5.js code underneath, so nothing is locked inside the app.

- **Blocks and code:** every sketch can be viewed as blocks or as p5.js code. The block editor compiles to readable p5.js, and hand-written sketches open as blocks too (code with no matching block shows as a code block). Hovering a block highlights its lines.
- **Knobs:** sketches declare `knobs({...})` (`params({...})` still works), and Tendril builds the knobs panel from them (ranges, integers, colors, palettes, switches, choices).
- **Seeds:** every image comes from a seed plus its parameters. Browse seed thumbnails, keep history, compare two versions side by side, and save presets.
- **Animation:** play, pause, step, scrub and change speed. Seamless loops come from `loopLength`, `phase()` and `loopNoise`. Any parameter can be animated (oscillate, ease, or keyframes).
- **Data:** load a JSON or CSV file. Tendril infers its shape and suggests block programs that turn it into art, all offline and rule-based.
- **Learning:** interactive tutorials, Learn links to The Coding Train, The Nature of Code and the p5.js reference, hover hints, and a gallery of examples labeled by technique.
- **Generators:** play with saved sketches by mutating parameters, trying palettes and keeping the results you like.
- **Export:** PNG at up to 4×, SVG for pen plotters, MP4/WebM/GIF video through your own ffmpeg, a PNG sequence, a standalone web folder, or a single offline HTML file.
- **Your editor:** reveal a sketch folder or open it in Zed, VS Code, Cursor or Sublime Text (whichever you have). Tendril reloads when the files change.
- **Command palette:** ⌘K / Ctrl+K searches every action, sketch, example and tutorial.

## Run it

You need Node 20+ and Rust (the repo pins a toolchain in `rust-toolchain.toml`). On Linux, also install the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```sh
npm install
npm run app        # starts the desktop app in development mode
npm run bundle     # builds an installable app into src-tauri/target/release/bundle
```

`npm run dev` runs only the front end in a browser at http://localhost:1420. There the library is kept in localStorage, and desktop-only features (video export, file dialogs, opening an editor) are unavailable.

Video export needs ffmpeg on your machine: `brew install ffmpeg` (macOS), `winget install ffmpeg` (Windows) or `sudo apt install ffmpeg` (Linux). PNG, SVG and PNG sequences work without it.

## Sketches

Sketches live in `~/Documents/Tendril/Sketches/`. Each one is a plain web sketch folder (`index.html`, `sketch.js`, `style.css`, `tendril.js`) plus `tendril.json` for Tendril's metadata, and it opens in any browser. See [ARCHITECTURE.md](ARCHITECTURE.md) for the format, the runtime API and how the app is put together.

## License

MIT. The bundled fonts (Instrument Sans, Instrument Serif, DM Mono) are under the SIL Open Font License.
