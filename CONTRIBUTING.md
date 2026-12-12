# Contributing to Tendril

## Develop

You need Node 24 (24.15 or later) and Rust (the repo pins a toolchain in `rust-toolchain.toml`). On Linux, also install the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

```sh
npm install
npm run app                 # starts the desktop app in development mode
npm run bundle              # builds an installable app into src-tauri/target/release/bundle
npm run dev                 # the front end only, in a browser at http://localhost:1420
npm test                    # unit tests (Vitest)
npm run test:e2e            # end-to-end tests (Playwright, against npm run dev)
npm run typecheck
npm run lint:css
node scripts/screenshot.ts  # retakes the README screenshot, docs/tendril.png
scripts/release --dry-run   # what the next release would be
```

In the browser (`npm run dev`) the library is kept in localStorage, and desktop-only features (video export, file dialogs, opening an editor) are unavailable.

Lefthook installs git hooks on `npm install`: the pre-push hook runs the typecheck, stylelint, unit tests and, when Rust files changed, `cargo fmt`, clippy and `cargo test`.

## Releases

Versions follow [SemVer](https://semver.org), and the commits since the last release decide the bump:

| Commits since the last release | Bump |
|---|---|
| a `!` or `BREAKING CHANGE:` footer | major (minor before 1.0) |
| `feat` | minor |
| `fix`, `perf`, `revert` | patch |
| anything else | no release |

`scripts/release` shows the computed bump and the changelog, then commits, tags `vX.Y.Z` and pushes. Pass `patch`, `minor`, `major` or an exact version to override, and `--dry-run` to only look. `scripts/pre-release.sh` writes the new version into `package.json` and `src-tauri/Cargo.toml`; `tauri.conf.json` reads it from `package.json`. The tag runs `.github/workflows/release.yml`, which builds the macOS, Windows and Linux installers and publishes them as a GitHub release with the changelog section.
