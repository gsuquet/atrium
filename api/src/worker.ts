import { openPretend } from "@atrium/adapters/pretend";
import { createAtrium } from "./atrium.ts";
import type { Memory } from "./open.ts";
import { type AloneEnv, aloneIn } from "./settings.ts";

interface Env extends AloneEnv {
  GITHUB_REPOSITORY?: string;
  VERSION?: { id: string };
}

const memory: Memory = { keys: new Map(), certificates: new Map() };
let pretend: ReturnType<typeof openPretend> | undefined;

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    const { GITHUB_REPOSITORY, VERSION } = env;
    pretend ??= openPretend();
    const atrium = createAtrium({
      pretend,
      alone: aloneIn(env, memory),
      repository: GITHUB_REPOSITORY,
      version: VERSION?.id,
    });
    return atrium(request);
  },
};
