import { parseArgs } from "node:util";
import { Cloudflare } from "cloudflare";
import { documentsAt } from "./folder.ts";
import { run } from "./run.ts";
import { clean } from "./words.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { change: { type: "boolean", default: false } },
});
const [folder] = positionals;
const { CLOUDFLARE_ACCOUNT_ID: id, CLOUDFLARE_API_TOKEN: apiToken } = process.env;

function accountOf() {
  if (!id && !apiToken && !values.change) return {};
  if (!id || !apiToken) {
    throw new Error(
      "Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN, or neither to only read Git",
    );
  }
  if (!/^[0-9a-f]{32}$/.test(id)) throw new Error("CLOUDFLARE_ACCOUNT_ID is not an ID");
  if (!/^[\w.-]+$/.test(apiToken)) throw new Error("CLOUDFLARE_API_TOKEN is not a key");
  const cloudflare = new Cloudflare({
    apiToken,
    apiKey: null,
    apiEmail: null,
    userServiceKey: null,
    baseURL: "https://api.cloudflare.com/client/v4",
    logLevel: "off",
  });
  return { account: { id, cloudflare } };
}

try {
  if (!folder) throw new Error("Say which folder holds platform.yaml and projects/");
  const isFine = await run({
    documents: documentsAt(folder),
    today: new Date().toISOString().slice(0, 10),
    ...accountOf(),
    change: values.change,
    say: (line) => console.log(line),
  });
  process.exitCode = isFine ? 0 : 1;
} catch (error) {
  console.error(clean((error as Error).message));
  process.exitCode = 1;
}
