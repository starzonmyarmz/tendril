import { copyFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "vendor");
mkdirSync(out, { recursive: true });

const files = [
  ["node_modules/p5/lib/p5.min.js", "p5.min.js"],
  ["node_modules/p5.js-svg/dist/p5.svg.js", "p5.svg.js"],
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
copyDir(join(root, "node_modules/blockly/media"), join(out, "blockly"));
