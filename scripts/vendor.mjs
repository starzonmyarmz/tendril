import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "vendor");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const readJson = (path) => JSON.parse(readFileSync(join(root, path), "utf8"));

// Older versions of p5 are installed under names like p5-2.4.0.
const p5s = Object.keys(readJson("package.json").dependencies).filter((name) => /^p5(-\d|$)/.test(name));

const files = [
  ...p5s.map((name) => [`node_modules/${name}/lib/p5.min.js`, `p5-${readJson(`node_modules/${name}/package.json`).version}.min.js`]),
  ["node_modules/lil-gui/dist/lil-gui.umd.min.js", "lil-gui.umd.min.js"],
];
for (const [from, to] of files) copyFileSync(join(root, from), join(out, to));

copyFileSync(join(root, "runtime", "tendril.js"), join(root, "public", "tendril.js"));

const examplesOut = join(root, "public", "examples");
function copyDir(src, dest) {
  mkdirSync(dest, { recursive: true });
  for (const name of readdirSync(src)) {
    const s = join(src, name);
    const d = join(dest, name);
    if (statSync(s).isDirectory()) copyDir(s, d);
    else copyFileSync(s, d);
  }
}
copyDir(join(root, "examples"), examplesOut);
