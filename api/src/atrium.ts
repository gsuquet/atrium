import type { Told } from "@atrium/adapters/github";
import { createApp } from "./app.ts";
import { type Setting as Opened, openWith } from "./open.ts";

export interface Setting extends Opened {
  version?: string | undefined;
}

const nameOf = (doing: string) => doing.replaceAll(" ", "-");

export function createAtrium(
  { version, ...setting }: Setting,
  log: (line: string) => void = console.log,
) {
  const open = openWith(setting);
  return async (request: Request): Promise<Response> => {
    const told: Told[] = [];
    const found = await createApp(open((one) => void told.push(one))).fetch(request);
    const answer = new Response(found.body, found);
    if (version) answer.headers.set("Atrium-Version", version);
    if (told.length === 0) return answer;
    const { pathname } = new URL(request.url);
    log(JSON.stringify({ method: request.method, path: pathname, status: answer.status, told }));
    answer.headers.set(
      "Server-Timing",
      told.map(({ doing, milliseconds }) => `${nameOf(doing)};dur=${milliseconds}`).join(", "),
    );
    return answer;
  };
}
