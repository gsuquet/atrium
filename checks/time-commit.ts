import { timeCommit } from "./timed-commit.ts";

const { ATRIUM_URL = "", GITHUB_TOKEN = "" } = process.env;
const [name = ""] = process.argv.slice(2);

const { run, parts, milliseconds } = await timeCommit({
  ask: (path, init) => fetch(new URL(path, ATRIUM_URL), init),
  key: GITHUB_TOKEN,
  name,
});

console.log(`Change ${run} is saved in GitHub`);
for (const { part, milliseconds } of parts) console.log(`${part.padEnd(24)} ${milliseconds} ms`);
console.log(`${"From here, in all".padEnd(24)} ${milliseconds} ms`);
