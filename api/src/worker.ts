import { openPretend } from "@atrium/adapters/pretend";
import { createAtrium, createRefresh, type Setting } from "./atrium.ts";
import type { Memory } from "./open.ts";
import { type AloneEnv, aloneIn } from "./settings.ts";

interface Env extends AloneEnv {
  GITHUB_REPOSITORY?: string;
  VERSION?: { id: string };
}

interface Context {
  waitUntil(work: Promise<void>): void;
}

const memory: Memory = { keys: new Map(), certificates: new Map() };
let pretend: ReturnType<typeof openPretend> | undefined;

function settingIn(env: Env): Setting {
  pretend ??= openPretend();
  return {
    pretend,
    alone: aloneIn(env, memory),
    repository: env.GITHUB_REPOSITORY,
    version: env.VERSION?.id,
  };
}

export default {
  fetch(request: Request, env: Env, context?: Context): Promise<Response> {
    const later = (work: Promise<void>) => context?.waitUntil(work);
    return createAtrium({ ...settingIn(env), later })(request);
  },
  scheduled(_event: unknown, env: Env): Promise<void> {
    return createRefresh(settingIn(env))("timer");
  },
};
