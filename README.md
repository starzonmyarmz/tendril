# <img src="src-tauri/icons/icon.png" width="40" height="40" alt="" align="top"> Tendril

An open-source desktop app for making generative art with blocks and p5.js

![Tendril's block editor beside the artwork it draws](docs/tendril.png)

Tendril is built for curious beginners. You build artwork with drag-and-drop blocks, and every sketch is ordinary p5.js code underneath, so nothing is locked inside the app.

- **Blocks and code:** every sketch can be viewed as blocks or as p5.js code. The block editor compiles to readable p5.js, and hand-written sketches open as blocks too (code with no matching block shows as a code block). Hovering a block highlights its lines.
- **Knobs:** sketches declare `knobs({...})` (`params({...})` still works), and Tendril builds the knobs panel from them (ranges, integers, colors, palettes, switches, choices).
- **Seeds:** every image comes from a seed plus its knobs. Browse seed thumbnails, keep history, and compare two versions side by side.
- **Animation:** play, pause, step, scrub and change speed. Seamless loops come from `loopLength`, `phase()` and `loopNoise`. Number knobs can be animated (oscillate, ease, or keyframes).
- **Data:** load a JSON or CSV file. Tendril infers its shape and suggests block programs that turn it into art, all offline and rule-based.
- **Learning:** interactive tutorials, Learn links to The Coding Train, The Nature of Code and the p5.js reference, hover hints, and a gallery of examples labeled by technique.
- **Generators:** play with saved sketches by mutating knobs and trying palettes. The versions you try are kept in the history.
- **Export:** PNG at up to 4×, SVG for pen plotters, MP4/WebM/GIF video through your own ffmpeg, a PNG sequence, a standalone web folder, or a single offline HTML file.
- **Your editor:** reveal a sketch folder or open it in Zed, VS Code, Cursor or Sublime Text (whichever you have). Tendril reloads when the files change.
- **Command palette:** ⌘K / Ctrl+K searches every action, sketch, example and tutorial.

## Install

On macOS, with [Homebrew](https://brew.sh):

```sh
brew install --cask starzonmyarmz/tap/tendril
```

Downloads for macOS (a universal `.dmg`), Windows (an installer) and Linux (an AppImage or a `.deb`) are on [Releases](https://github.com/starzonmyarmz/tendril/releases/latest), with a `SHA256SUMS` file to check them against.

Tendril is self-signed, not notarized: the cask clears the quarantine flag for you. If you downloaded the `.dmg`, run this once after dragging Tendril to Applications:

```sh
xattr -dr com.apple.quarantine /Applications/Tendril.app
```

Windows builds are unsigned, so SmartScreen warns on first run: click **More info** → **Run anyway**. On Linux, make the AppImage executable (`chmod +x Tendril_*.AppImage`) and run it, or install the `.deb` with `sudo apt install ./Tendril_*.deb`.

Tendril checks GitHub for a new version when it opens, at most once a day, and asks before installing it. To check now, choose **Tendril › Check for Updates…** (**Help › Check for Updates…** on Windows and Linux).

## Video export

Video export needs ffmpeg on your machine: `brew install ffmpeg` (macOS), `winget install ffmpeg` (Windows) or `sudo apt install ffmpeg` (Linux). PNG, SVG and PNG sequences work without it.

## Sketches

Sketches live in `~/Documents/Tendril/Sketches/`. Each one is a plain web sketch folder (`index.html`, `sketch.js`, `style.css`, `tendril.js`) plus `tendril.json` for Tendril’s metadata, and it opens in any browser. See [ARCHITECTURE.md](ARCHITECTURE.md) for the format, the runtime API and how the app is put together.

## Tendril and AI

Tendril is built with a lot of help from AI, including its example sketches and lessons. But it has no AI features, and it won’t make a sketch for you.

That might sound like a contradiction, but Tendril is for learning, teaching, exploring and making things. The wrong turns, the happy accidents and the moment it clicks are the whole point, and a prompt would skip them. AI has a place in learning and creativity, just not as a feature in here.

Building the app is a different job. AI helps make the tool, and the examples and lessons that get you started. What you make from there is up to you.

## License

MIT. The bundled fonts (Instrument Sans, Instrument Serif, DM Mono) are under the SIL Open Font License. Licenses for the bundled packages and fonts are in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt), which ships with the app.
