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
const isScript = (file: string) => file.endsWith(".js");
const letterA = 0x61;

function hasLetters(fontFace: string) {
  const ranges = fontFace.match(/unicode-range:([^;}]*)/)?.[1];
  if (!ranges) return true;
  return ranges.split(",").some((range) => {
    const [first = "", last = first] = range.trim().slice(2).split("-");
    const from = Number.parseInt(first.replaceAll("?", "0"), 16);
    const to = Number.parseInt(last.replaceAll("?", "F"), 16);
    return from <= letterA && letterA <= to;
  });
}

const neededBy = (style: string) =>
  readFileSync(join(website, style), "utf8")
    .replace(/@font-face\s*\{[^}]*\}/g, (fontFace) => (hasLetters(fontFace) ? fontFace : ""))
    .match(/assets\/[\w.-]+/g) ?? [];

const importedAtOnce = /(?:from|import) *["'`]\.\/([\w.-]+)/g;
const importedLater = /import\(["'`]\.\/([\w.-]+)/g;

function withImports(files: readonly string[], before: ReadonlySet<string>, kinds: RegExp[]) {
  const found = new Set(files);
  for (const file of found) {
    if (!isScript(file) || before.has(file)) continue;
    for (const kind of kinds) for (const needed of named(file, kind)) found.add(needed);
  }
  return found;
}

const nameOf = (file: string) => basename(file).replace(/-[\w-]{8}\.js$/, "");
const pages = new Set(readdirSync("website/src/pages").map((file) => basename(file, ".tsx")));
const isPage = (file: string) => pages.has(nameOf(file));

const atOnce = withImports(linked, new Set(), [importedAtOnce]);
const later = [...atOnce].filter(isScript).flatMap((file) => named(file, importedLater));
const onEveryPage = later.filter((file) => !isPage(file));
const start = new Set([
  ...atOnce,
  ...withImports(onEveryPage, atOnce, [importedAtOnce, importedLater]),
]);
const styled = linked.filter((file) => file.endsWith(".css")).flatMap(neededBy);
if (styled.length === 0) throw new Error(`${website}/${page} leads to no font`);

const [heaviest] = later
  .filter(isPage)
  .map((file) => {
    const opened = withImports([file], start, [importedAtOnce, importedLater]);
    return { name: nameOf(file), kilobytes: kilobytesOf([page, ...start, ...styled, ...opened]) };
  })
  .toSorted((a, b) => b.kilobytes - a.kilobytes);
if (!heaviest) throw new Error(`${website}/${page} leads to no page`);
const all = readdirSync(join(website, "assets")).map((file) => join("assets", file));
const counted = new Set([...linked, ...styled]);
const unknown = all.filter((file) => !/\.(?:js|woff2)$/.test(file) && !counted.has(file));
if (unknown.length > 0) throw new Error(`No first visit counts ${unknown.join(", ")}`);

const sizes = [
  {
    what: `Website, first visit, of the heaviest page (${heaviest.name})`,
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
