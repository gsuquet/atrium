import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import limits from "../limits.json" with { type: "json" };

const website = "website/dist";
const compressedKilobytes = (file: string) => gzipSync(readFileSync(file)).length / 1000;
const kilobytesOf = (files: readonly string[]) =>
  files.reduce((sum, file) => sum + compressedKilobytes(join(website, file)), 0);

const assetsNamedIn = (file: string) =>
  readFileSync(join(website, file), "utf8").match(/(?<=\/)assets\/[\w.-]+/g) ?? [];

const page = "index.html";
const linked = assetsNamedIn(page);
const fonts = linked.filter((file) => file.endsWith(".css")).flatMap(assetsNamedIn);
if (fonts.length === 0) throw new Error(`${website}/${page} leads to no style and no font`);
const all = readdirSync(join(website, "assets")).map((file) => join("assets", file));

const sizes = [
  {
    what: "Website, first visit",
    kilobytes: kilobytesOf([page, ...new Set([...linked, ...fonts])]),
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
