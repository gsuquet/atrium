import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { gzipSync } from "node:zlib";
import limits from "../limits.json" with { type: "json" };

const website = "website/dist";
const compressedKilobytes = (file: string) => gzipSync(readFileSync(file)).length / 1000;
const kilobytesOf = (files: Iterable<string>) =>
  [...new Set(files)].reduce((sum, file) => sum + compressedKilobytes(join(website, file)), 0);

const named = (file: string, pattern: RegExp) =>
  [...readFileSync(join(website, file), "utf8").matchAll(pattern)].map(([, name = ""]) =>
    join("assets", name),
  );

const page = "index.html";
const linked = named(page, /\/assets\/([\w.-]+)/g);
const letters = /@font-face\{[^}]*assets\/([\w.-]+)[^}]*unicode-range:U\+20-7E[,}]/g;
const fonts = linked
  .filter((file) => file.endsWith(".css"))
  .flatMap((file) => named(file, letters));

const isScript = (file: string) => file.endsWith(".js");

function withImports(files: readonly string[]) {
  const found = new Set(files);
  for (const file of found) {
    if (!isScript(file)) continue;
    for (const needed of named(file, /(?:from|import) *["'`]\.\/([\w.-]+)/g)) found.add(needed);
  }
  return found;
}

const start = withImports(linked);
const opened = [...start]
  .filter(isScript)
  .flatMap((file) => named(file, /import\(["'`]\.\/([\w.-]+)/g));
const visits = opened
  .map((file) => ({
    opens: basename(file).replace(/-[\w-]{8}\.js$/, ""),
    kilobytes: kilobytesOf([page, ...fonts, ...withImports([...start, file])]),
  }))
  .toSorted((a, b) => b.kilobytes - a.kilobytes);
const [heaviest] = visits;
if (!heaviest || fonts.length === 0) {
  throw new Error(`${website}/${page} leads to no page, or to no font with a to z`);
}
const all = readdirSync(join(website, "assets")).map((file) => join("assets", file));

const sizes = [
  {
    what: `Website, first visit, of the heaviest page (${heaviest.opens})`,
    kilobytes: heaviest.kilobytes,
    limit: limits.websiteFirstVisitCompressedKilobytes,
  },
  {
    what: "Website, every page",
    kilobytes: kilobytesOf([page, ...all]),
    limit: limits.websiteEveryPageCompressedKilobytes,
  },
  {
    what: "Worker",
    kilobytes: compressedKilobytes("api/dist/worker.js"),
    limit: limits.workerCompressedKilobytes,
  },
  {
    what: "CLI",
    kilobytes: compressedKilobytes("cli/atrium"),
    limit: limits.cliCompressedKilobytes,
  },
];

for (const { what, kilobytes, limit } of sizes) {
  const verdict = kilobytes > limit ? "TOO BIG" : "ok";
  console.log(`${verdict}  ${what}: ${kilobytes.toFixed(1)} kB, limit ${limit} kB`);
}

process.exitCode = sizes.some(({ kilobytes, limit }) => kilobytes > limit) ? 1 : 0;
