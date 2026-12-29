import { createGitHub, type Told } from "@atrium/adapters/github";
import { openPretend } from "@atrium/adapters/pretend";
import type { Adapters, Delivery } from "@atrium/core";
import type { Open } from "./app.ts";

export interface Setting {
  repository: string | undefined;
  person?: string | undefined;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
}

const notYet: Delivery = {
  tool: "none yet",
  works: async () => false,
  progress: async () => new Map(),
};

const keyIn = (request: Request) =>
  /^bearer +(\S+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1];

export function openWith({ repository, person: pretended, fetch }: Setting) {
  const pretend = openPretend(pretended);
  return (tell: (told: Told) => void): Open =>
    async (request) => {
      if (!request.headers.has("Authorization")) return pretend();
      const token = keyIn(request);
      if (!token || !repository) return undefined;
      const { code, person } = createGitHub({
        token,
        repository,
        tell,
        ...(fetch ? { fetch } : {}),
      });
      const name = await person();
      const adapters: Adapters = { ...pretend().adapters, code, delivery: notYet };
      return name === undefined ? undefined : { adapters, who: { name, agent: false } };
    };
}
