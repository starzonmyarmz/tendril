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

const rule = "=".repeat(80);
const sections = [...bundled.keys()].sort().map((name) => {
  const dir = join(root, bundled.get(name));
  const files = readdirSync(dir).filter((f) => /^(licen[sc]e|copying|notice)/i.test(f)).sort();
  if (files.length === 0) throw new Error(`${name} has no license file`);
  const { license } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const texts = files.map((f) => readFileSync(join(dir, f), "utf8").replace(/\r\n/g, "\n").trim());
  return `${rule}\n${name}\n${rule}\n\nLicense: ${license}\n\n${texts.join("\n\n")}\n`;
});

const intro = "Tendril includes these npm packages and fonts, under the licenses below.\n";
writeFileSync(join(root, "THIRD_PARTY_NOTICES.txt"), [intro, ...sections].join("\n"));
