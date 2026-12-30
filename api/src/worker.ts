import { openPretend } from "@atrium/adapters/pretend";
import { createAtrium } from "./atrium.ts";

interface Env {
  GITHUB_REPOSITORY?: string;
  VERSION?: { id: string };
}

let pretend: ReturnType<typeof openPretend> | undefined;

export default {
  fetch(request: Request, { GITHUB_REPOSITORY, VERSION }: Env): Promise<Response> {
    pretend ??= openPretend();
    const atrium = createAtrium({
      pretend,
      repository: GITHUB_REPOSITORY,
      version: VERSION?.id,
    });
    return atrium(request);
  },
};
