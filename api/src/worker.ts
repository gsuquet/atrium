import { createAtrium } from "./atrium.ts";

interface Env {
  GITHUB_REPOSITORY?: string;
  VERSION?: { id: string };
}

let atrium: ReturnType<typeof createAtrium> | undefined;

export default {
  fetch(request: Request, { GITHUB_REPOSITORY, VERSION }: Env): Promise<Response> {
    atrium ??= createAtrium({ repository: GITHUB_REPOSITORY, version: VERSION?.id });
    return atrium(request);
  },
};
