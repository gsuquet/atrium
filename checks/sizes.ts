import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import limits from "../limits.json" with { type: "json" };

const compressedKilobytes = (file: string) => gzipSync(readFileSync(file)).length / 1000;

const firstVisit = [
  "index.html",
  ...readdirSync("website/dist/assets").map((f) => join("assets", f)),
];

const sizes = [
  {
    what: "Website, first visit",
    kilobytes: firstVisit
      .map((file) => compressedKilobytes(join("website/dist", file)))
      .reduce((sum, size) => sum + size, 0),
    limit: limits.websiteFirstVisitCompressedKilobytes,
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
