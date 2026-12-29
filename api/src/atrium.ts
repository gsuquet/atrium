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
    const app = createApp(open((one) => void told.push(one)));
    app.onError((error, c) => {
      const isGitHub = told.at(-1)?.fault !== undefined;
      if (!isGitHub) log(JSON.stringify({ path: c.req.path, fault: String(error) }));
      const why = isGitHub ? "GitHub does not answer. Try again in a moment" : "Atrium has a fault";
      return c.json({ error: why }, isGitHub ? 503 : 500, { "Cache-Control": "no-store" });
    });
    const found = await app.fetch(request);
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
