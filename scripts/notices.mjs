import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { packages } = JSON.parse(readFileSync(join(root, "package-lock.json"), "utf8"));

const bundled = new Map(
  Object.entries(packages)
    .filter(([path, p]) => path && !p.dev && !p.devOptional && !p.optional)
    .map(([path]) => [path.replace(/^.*node_modules\//, ""), path]),
);

/** The license of a package that names it in package.json but leaves out the file. */
function mitLicense(author) {
  return `MIT License

Copyright (c) ${author}

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;
}

const rule = "=".repeat(80);
const sections = [...bundled.keys()].sort().map((name) => {
  const dir = join(root, bundled.get(name));
  const files = readdirSync(dir).filter((f) => /^(licen[sc]e|copying|notice)/i.test(f)).sort();
  const { license, author } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const texts = files.map((f) => readFileSync(join(dir, f), "utf8").replace(/\r\n/g, "\n").trim());
  if (files.length === 0) {
    if (license !== "MIT" || !author) throw new Error(`${name} has no license file`);
    texts.push(mitLicense((author.name ?? author).replace(/ <.*>$/, "")));
  }
  return `${rule}\n${name}\n${rule}\n\nLicense: ${license}\n\n${texts.join("\n\n")}\n`;
});

const intro = "Tendril includes these npm packages and fonts, under the licenses below.\n";
writeFileSync(join(root, "THIRD_PARTY_NOTICES.txt"), [intro, ...sections].join("\n"));
