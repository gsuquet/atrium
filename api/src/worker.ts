import { createAtrium } from "./atrium.ts";

interface Env {
  GITHUB_REPOSITORY?: string;
}

let atrium: ReturnType<typeof createAtrium> | undefined;

export default {
  fetch(request: Request, { GITHUB_REPOSITORY }: Env): Promise<Response> {
    atrium ??= createAtrium({ repository: GITHUB_REPOSITORY });
    return atrium(request);
  },
};
