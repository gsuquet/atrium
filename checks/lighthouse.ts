import { spawn } from "node:child_process";
import { once } from "node:events";
import { launch } from "chrome-launcher";
import lighthouse from "lighthouse";
import limits from "../limits.json" with { type: "json" };

const runs = 5;
const port = "8788";
const pages = ["/", "/projects/shop", "/paths/project"];
const categories = Object.keys(limits.lighthouse) as (keyof typeof limits.lighthouse)[];

const middle = (numbers: number[]) =>
  numbers.toSorted((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? Number.NaN;

const atrium = spawn(process.execPath, ["api/src/container.ts"], {
  env: { ...process.env, PORT: port },
  stdio: ["ignore", "pipe", "inherit"],
});
await once(atrium.stdout, "data");
const chrome = await launch({ chromeFlags: ["--headless=new", "--no-sandbox"] });

async function measure(url: string) {
  const result = await lighthouse(url, { port: chrome.port, onlyCategories: categories });
  if (!result || result.lhr.runtimeError) {
    throw new Error(`Lighthouse could not open ${url}: ${result?.lhr.runtimeError?.message}`);
  }
  const { lhr } = result;
  return {
    scores: categories.map((category) => (lhr.categories[category]?.score ?? 0) * 100),
    mainContent: lhr.audits["largest-contentful-paint"]?.numericValue ?? Number.POSITIVE_INFINITY,
  };
}

let failed = false;
function compare(what: string, value: number, passes: boolean, limit: string) {
  failed ||= !passes;
  console.log(`${passes ? "ok" : "FAILED"}  ${what}: ${value.toFixed(0)}, ${limit}`);
}

try {
  for (const page of pages) {
    const measures = [];
    for (let run = 0; run < runs; run++) {
      measures.push(await measure(`http://localhost:${port}${page}`));
    }
    for (const [index, category] of categories.entries()) {
      const score = middle(measures.map(({ scores }) => scores[index] ?? 0));
      const least = limits.lighthouse[category];
      compare(`${page} ${category}`, score, score >= least, `at least ${least}`);
    }
    const mainContent = middle(measures.map((measure) => measure.mainContent));
    const most = limits.websiteMainContentMilliseconds;
    compare(`${page} main content in ms`, mainContent, mainContent <= most, `at most ${most}`);
  }
} finally {
  chrome.kill();
  atrium.kill();
}

process.exitCode = failed ? 1 : 0;
