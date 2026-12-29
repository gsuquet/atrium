import type { Told } from "@atrium/adapters/github";
import { createApp } from "./app.ts";
import { openWith, type Setting } from "./open.ts";

const nameOf = (doing: string) => doing.replaceAll(" ", "-");

export function createAtrium(setting: Setting, log: (line: string) => void = console.log) {
  const open = openWith(setting);
  return async (request: Request): Promise<Response> => {
    const told: Told[] = [];
    const answer = await createApp(open((one) => void told.push(one))).fetch(request);
    if (told.length === 0) return answer;
    const { pathname } = new URL(request.url);
    log(JSON.stringify({ method: request.method, path: pathname, status: answer.status, told }));
    const timed = new Response(answer.body, answer);
    timed.headers.set(
      "Server-Timing",
      told.map(({ doing, milliseconds }) => `${nameOf(doing)};dur=${milliseconds}`).join(", "),
    );
    return timed;
  };
}
