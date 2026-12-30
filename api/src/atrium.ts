import type { Told } from "@atrium/adapters/github";
import type { Obstacle } from "@atrium/core";
import { createApp } from "./app.ts";
import { type Setting as Opened, openWith, refreshIndex } from "./open.ts";

export interface Setting extends Opened {
  version?: string | undefined;
  later?: ((work: Promise<void>) => void) | undefined;
}

type Log = (line: string) => void;

const noAnswer: Obstacle = {
  title: "GitHub does not answer",
  text: "Nothing changed. Try again in a moment.",
  silent: true,
};

const longestPath = 200;

const notSetUp = (missing: readonly string[]): Obstacle => ({
  title: "Atrium is not set up yet",
  text: `The people who run the platform still have to give it ${missing.join(", ")}.`,
  silent: true,
});

const nameOf = (doing: string) => doing.replaceAll(" ", "-");

export function createRefresh(setting: Setting, log: Log = console.log) {
  const { alone } = setting;
  return async (by: "timer" | "page" | "press"): Promise<void> => {
    if (!alone || "missing" in alone) return;
    const told: Told[] = [];
    try {
      await refreshIndex(alone, setting, (one) => void told.push(one), by);
    } catch (error) {
      told.push({ doing: "refresh", milliseconds: 0, fault: String(error) });
    }
    if (told.length > 0) log(JSON.stringify({ refresh: by, told }));
  };
}

export function createAtrium(setting: Setting, log: Log = console.log) {
  const { alone, version, later = () => {} } = setting;
  const refresh = createRefresh(setting, log);
  const open = openWith(setting, (by) => later(refresh(by)));
  return async (request: Request): Promise<Response> => {
    if (alone && "missing" in alone) {
      return Response.json(
        { obstacle: notSetUp(alone.missing) },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    const told: Told[] = [];
    const app = createApp(open((one) => void told.push(one)));
    app.onError((error, c) => {
      const isGitHub = told.at(-1)?.fault !== undefined;
      if (!isGitHub)
        log(JSON.stringify({ path: c.req.path.slice(0, longestPath), fault: String(error) }));
      const noStore = { "Cache-Control": "no-store" };
      return isGitHub
        ? c.json({ obstacle: noAnswer }, 503, noStore)
        : c.json({ error: "Atrium has a fault" }, 500, noStore);
    });
    const found = await app.fetch(request);
    const answer = new Response(found.body, found);
    if (version) answer.headers.set("Atrium-Version", version);
    if (told.length === 0) return answer;
    const path = new URL(request.url).pathname.slice(0, longestPath);
    log(JSON.stringify({ method: request.method, path, status: answer.status, told }));
    answer.headers.set(
      "Server-Timing",
      told.map(({ doing, milliseconds }) => `${nameOf(doing)};dur=${milliseconds}`).join(", "),
    );
    return answer;
  };
}
