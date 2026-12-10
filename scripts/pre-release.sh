#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ ${1:-} == --check ]]; then
  command -v npm >/dev/null || { echo "pre-release: npm isn't installed" >&2; exit 1; }
  command -v cargo >/dev/null || { echo "pre-release: cargo isn't installed" >&2; exit 1; }
  exit 0
fi

version=${1:?usage: scripts/pre-release.sh X.Y.Z | --check}

npm version "$version" --no-git-tag-version --allow-same-version >/dev/null
sed -i '' "1,/^version = /s/^version = \".*\"/version = \"$version\"/" src-tauri/Cargo.toml
cargo update --manifest-path src-tauri/Cargo.toml --workspace --quiet
