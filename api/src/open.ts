import { createGitHub, isKey, type Told } from "@atrium/adapters/github";
import type { openPretend } from "@atrium/adapters/pretend";
import type { Adapters, Delivery } from "@atrium/core";
import type { Open } from "./app.ts";

export interface Setting {
  repository: string | undefined;
  pretend: ReturnType<typeof openPretend>;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
}

const notYet: Delivery = {
  tool: "none yet",
  works: async () => false,
  progress: async () => new Map(),
};

function keyIn(request: Request): string | undefined {
  const key = /^bearer +(\S+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
  return key && isKey(key) ? key : undefined;
}

export function openWith({ repository, pretend, fetch }: Setting) {
  return (tell: (told: Told) => void): Open =>
    async (request) => {
      if (!request.headers.has("Authorization")) return pretend();
      const token = keyIn(request);
      if (!token || !repository) return undefined;
      const { code, visitor } = createGitHub({
        token,
        repository,
        tell,
        ...(fetch ? { fetch } : {}),
      });
      const found = await visitor();
      if (!found) return undefined;
      const { name, signIn } = found;
      const adapters: Adapters = {
        ...pretend().adapters,
        code,
        delivery: notYet,
        "sign-in": signIn,
      };
      return { adapters, who: { name, agent: false } };
    };
}
