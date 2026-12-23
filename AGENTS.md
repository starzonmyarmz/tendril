# Tendril

An open-source desktop app for making generative art with blocks and p5.js. It's a Tauri 2 app: a React + TypeScript front end in `src/` and a small Rust backend in `src-tauri/` for the sketch library, file watching, video export and opening editors. Every sketch is a plain p5.js folder, and the block editor compiles to readable p5.js and reads code back into blocks.

Read before working:
- `DESIGN.md` before touching anything people see.
- `ARCHITECTURE.md` for the sketch format, the runtime API, and how blocks and code stay in step.

## Commands

```sh
npm run app                 # desktop app in development mode
npm run dev                 # front end only, in a browser at http://localhost:1420
npm test                    # Vitest
npm run test:e2e            # Playwright, against npm run dev
npm run typecheck
npm run lint:css
cargo test --manifest-path src-tauri/Cargo.toml
node scripts/screenshot.ts  # retakes the README screenshot, docs/tendril.png
scripts/release --dry-run   # what the next release would be
```

## Layout

- `src/app/`: the shell (TitleBar, Sidebar, Stage, KnobPanel, BrowseView, PlaybackBar), the dialog registry, the ⌘K command registry, and `shortcuts.ts`, which has every app-wide shortcut. The block editor's own are in `src/blocks/`.
- `src/blocks/`: the block editor, its engine (model, codegen), block definitions, and `decompile.ts`, which reads code back into blocks.
- `src/state/store.ts`: the one global store. `createStore.ts` beside it is the helper that every small store in the front end is made with.
- `src/sketch/`: the live iframe, thumbnails and offscreen renders.
- `src/tutorials/`: lessons and the Coach card that walks through them.
- `src/features/`, `src/export/`, `src/data/`: feature modules that register dialogs and commands as side effects.
- `src/reference/`: the tendril.js reference window and the entries it shows. A new runtime function needs an entry here.
- `src/palette/`: the ⌘K command palette, which `App.tsx` renders.
- `runtime/tendril.js`: the runtime every sketch loads (knobs, seeds, loops).
- `examples/`: the gallery's example sketches.
- `src-tauri/`: the Rust backend and app icons.
- `packaging/tendril.rb`: the Homebrew cask template. `starzonmyarmz/homebrew-tap` renders it from each new release, so edit it here, not in the tap.
- `scripts/`: release tooling (`release`, `version.sh`, `pre-release.sh`, `changelog-notes`, `check-changelog`) `vendor.mjs`, which copies p5 and the runtime into `public/`, and `screenshot.ts`, which takes the README screenshot.

## Invariants and footguns

What was learned the hard way. Add to this list whenever something breaks in a way the code doesn't make obvious.

- Tags are always `v` + the exact version. A tag without the `v` never triggers the release workflow.
- The version lives in `package.json`. `tauri.conf.json` reads it from there, and `scripts/pre-release.sh` copies it into `src-tauri/Cargo.toml` at release.
- `package-lock.json` must resolve from registry.npmjs.org, or CI can't install. A pre-commit job rewrites proxy URLs in a staged lockfile.
- `THIRD_PARTY_NOTICES.txt` is generated. After adding, removing or updating a dependency, run `node scripts/notices.mjs`. A test fails if a bundled package is missing from it.
- Sketches are pinned to the p5 in their `index.html`. Never drop a version from `P5_VERSIONS` once it’s been released, or sketches on it change. `ARCHITECTURE.md` has the steps for adding one. The runtime’s SVG export uses p5 internals (`_svgCaptureAdapters`, `_svgCaptureState`), so check SVG export with text on each version.
- p5 2 can’t start when a sketch has a `function` or `var` with one of p5’s names (`const` and `let` are fine), and its min.js needs a UTF-8 page. Don’t generate top-level functions with p5 names.
- What a sketch posts to the app is whatever its code passed to p5, whatever types `SketchMessage` claims: `canvasSize(1080, P)` once reported an object as its height (the runtime now refuses sizes that aren’t numbers). Check values in `LiveFrame` before they reach the store. That object blanked the whole app: it made `Stage`'s ratio `NaN`, which never equals the last ratio, so `Stage` rendered forever.
- Never add `allow-same-origin` to an iframe that runs a sketch, or make one without `SKETCH_SANDBOX`. The sketch could then call the backend through the app’s page. `ARCHITECTURE.md` has what that costs and how the runtime makes up for it.
- Engines count a sketch error’s line differently. Chromium’s stacks count from the sketch’s script tag, but WebKit’s, and Chromium’s syntax errors, count from the top of the srcdoc page. `buildSrcdoc` passes the line the code starts on (`codeLine`) and `sketchLine` in the runtime uses it, so keep the sketch’s code right after its `<script>`. For errors outside `setup()` and `draw()`, WebKit says only “Script error.”, with no line.
- The Mac app runs in macOS’s own WebKit, which can be older than Safari’s or Playwright’s, so WebKit tests can pass on a layout that’s broken in the app. In macOS 26.7’s, a `flex: 1` child of a column `<dialog>` with no set height collapses to its padding, which hid every result in the command palette. Leave `flex` off so the child takes its content’s height and still shrinks to scroll.
- `@codemirror/view` is pinned to 6.44.0: 6.44.1 logs every key and click to the console.
- A tag's GitHub Actions cache can't be read by the next tag, only `main`'s can. So `warm-release-cache.yml` builds the release caches on `main` and `release.yml` only reads them: their `shared-key`s, matrix and toolchain setup must match.
- macOS sizes the traffic lights by the SDK the app was built with, so the Mac release runner has to be macOS 26 or later. Built on macOS 15, `trafficLightPosition` puts them 4px too low, though a local build looks right.
- The Playwright container image in `check.yml` must match `@playwright/test` in `package-lock.json`.
- The sketch library lives in `~/Documents/Tendril/Sketches/`, not in the app's data folder, so it doesn't depend on the bundle ID. Front-end state such as the last open sketch and lesson progress is in the webview's localStorage, which does.
- The theme is saved by `src-tauri/src/theme.rs`, not in localStorage, because it has to be applied before the page loads or the window flashes the other theme.
- The app icon is generated, not drawn: `src/ui/tendril.ts` builds the tendril's outline, which the About window and welcome screen also animate. To change it, edit that file, run `node scripts/make-icon.ts`, then `npx tauri icon src-tauri/icons/icon.svg -o src-tauri/icons`. A test fails if `icon.svg` drifts from the module.

## Conventions

- Conventional Commits with Title-Case scopes: `feat(Engine): …`. The body explains why.
- This repo is built from project-kit. The README keeps the kit's layout, releases are tagged `vX.Y.Z`, and the README screenshot has a drop shadow. Before adding infrastructure (CI, release scripts, tooling), check what project-kit already provides, and fix gaps in the kit rather than only here.
- Read a file with the Read tool, not `cat`, before editing it.
- Tests ship in the same commit as the change. Pure logic is tested; the UI or host shell stays thin.
- A `feat`, `fix` or `perf` commit that someone using Tendril would notice adds a line under `## [Unreleased]` in `CHANGELOG.md`, in the same commit, written for them, not as a code summary.
- "Breaking" for Tendril means sketches that no longer open or draw the same: the `tendril.json` format, the runtime API in `runtime/tendril.js`, or block programs the blocks can't read back.
- This repo is public. Keep real names, logins, paths and work data out of code, fixtures, docs, the changelog and commits.

## Releasing

Releases happen only when asked. Never bump, tag or publish on your own.

`scripts/release` works out the bump from commits since the last tag, finalizes the changelog, commits `chore(Release): X.Y.Z`, tags `vX.Y.Z` and pushes. The tag triggers `.github/workflows/release.yml`, which builds the macOS, Windows and Linux installers and attaches them to the GitHub release with a `SHA256SUMS` file.

The Mac build is signed with the long-lived self-signed certificate in the `SIGNING_CERT_P12` and `SIGNING_CERT_PASSWORD` secrets, and fails without them: an ad hoc signature changes with every build, so macOS would forget Tendril's permissions, such as access to `~/Documents`, after each update.

In-app updates read `latest.json` from the latest release. The release signs each update bundle with the `TAURI_SIGNING_PRIVATE_KEY` secret, and the app accepts only bundles that match the public key in `tauri.conf.json`. If that key is lost, installed copies can't update themselves anymore, and people have to download the next version by hand.
