import { expect, test } from "vitest";
import lockfile from "../../package-lock.json?raw";
import notices from "../../THIRD_PARTY_NOTICES.txt?raw";

interface LockedPackage {
  dev?: boolean;
  devOptional?: boolean;
  optional?: boolean;
}

test("the notices file covers every bundled package; if not, run node scripts/notices.mjs", () => {
  const packages: Record<string, LockedPackage> = JSON.parse(lockfile).packages;
  const bundled = Object.entries(packages)
    .filter(([path, p]) => path && !p.dev && !p.devOptional && !p.optional)
    .map(([path]) => path.replace(/^.*node_modules\//, ""));
  const listed = [...notices.matchAll(/^={80}\n(.+)\n={80}$/gm)].map((m) => m[1]);
  expect(listed).toEqual([...new Set(bundled)].sort());
});
