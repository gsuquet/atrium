import { parseArgs } from "node:util";
import { reportLine } from "@atrium/adapters/github/report";
import { Cloudflare } from "cloudflare";
import { documentsAt } from "./folder.ts";
import { type Asked, run } from "./run.ts";

type Settings = Readonly<Record<string, string | undefined>>;
type Connect = (apiToken: string) => Cloudflare;

const connect: Connect = (apiToken) =>
  new Cloudflare({
    apiToken,
    apiKey: null,
    apiEmail: null,
    userServiceKey: null,
    baseURL: "https://api.cloudflare.com/client/v4",
    logLevel: "off",
  });

function accountOf(settings: Settings, change: boolean, connectWith: Connect) {
  const { CLOUDFLARE_ACCOUNT_ID: id, CLOUDFLARE_API_TOKEN: apiToken } = settings;
  if (!id && !apiToken && !change) return {};
  if (!id || !apiToken) {
    throw new Error(
      "Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN, or neither to only read Git",
    );
  }
  if (!/^[0-9a-f]{32}$/.test(id)) throw new Error("CLOUDFLARE_ACCOUNT_ID is not an ID");
  if (!/^[\w.-]+$/.test(apiToken)) throw new Error("CLOUDFLARE_API_TOKEN is not a key");
  return { account: { id, cloudflare: connectWith(apiToken) } };
}

export async function start(
  args: string[],
  settings: Settings,
  { today, say }: Pick<Asked, "today" | "say">,
  connectWith: Connect = connect,
): Promise<boolean> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { change: { type: "boolean", default: false } },
  });
  const [folder] = positionals;
  if (!folder) throw new Error("Say which folder holds platform.yaml and projects/");
  const { isFine, report } = await run({
    documents: documentsAt(folder),
    today,
    ...accountOf(settings, values.change, connectWith),
    change: values.change,
    say,
  });
  if (!report || settings.GITHUB_ACTIONS !== "true") return isFine;
  const line = reportLine(report);
  if (line !== undefined) say(line);
  return isFine && (line !== undefined || report.waits.length === 0);
}
