import { passOf } from "./deployment.ts";
import { timeCommit } from "./timed-commit.ts";

const { ATRIUM_URL = "", GITHUB_TOKEN = "" } = process.env;
const [name = ""] = process.argv.slice(2);

const { run, first, parts, milliseconds } = await timeCommit({
  ask: (path, init) =>
    fetch(new URL(path, ATRIUM_URL), {
      ...init,
      headers: { ...init.headers, ...passOf(process.env) },
    }),
  key: GITHUB_TOKEN,
  name,
});

console.log(`Change ${run} is saved in GitHub`);
for (const { part, milliseconds } of parts) console.log(`${part.padEnd(24)} ${milliseconds} ms`);
console.log(`${"The commit, from here".padEnd(24)} ${milliseconds} ms`);
console.log(`${"The question before it".padEnd(24)} ${first} ms`);
