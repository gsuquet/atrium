import { createAccess, type KeptCertificates, tool } from "@atrium/adapters/cloudflare-access";
import { createCloudflareWorkers } from "@atrium/adapters/cloudflare-workers";
import {
  type App,
  createGitHub,
  isKey,
  type KeptKeys,
  keyOf,
  type Told,
} from "@atrium/adapters/github";
import {
  createIndexed,
  createIndexedDelivery,
  type Database,
  keptDeliveryInD1,
  keptInD1,
} from "@atrium/adapters/indexed";
import { createPasskeys, type KeptPasskeys } from "@atrium/adapters/passkeys";
import type { openPretend } from "@atrium/adapters/pretend";
import type { Adapters, Delivery, SignIn } from "@atrium/core";
import type { Open } from "./app.ts";

export interface Memory {
  keys: KeptKeys;
  certificates: KeptCertificates;
}

export interface Alone {
  app: App;
  access: { team: string; audience: string; people: Readonly<Record<string, string>> };
  passkeys: KeptPasskeys;
  index: Database;
  cloudflare: { account: string; token: string };
  memory: Memory;
}

export interface Setting {
  alone?: Alone | { missing: readonly string[] } | undefined;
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

const noSignIn = (error: unknown): SignIn => ({
  tool,
  works: async () => false,
  groupsOf: () => Promise.reject(error),
  confirms: () => Promise.reject(error),
});

type Tell = (told: Told) => void;

const applying = {
  name: "cloudflare",
  whyFailed: "Not everything that Git asks for is on Cloudflare",
};

function indexOf(
  { app, index, memory, cloudflare }: Alone,
  { repository = "", fetch: given }: Setting,
  tell: Tell,
  behind: () => void,
) {
  const fetch = given ? { fetch: given } : {};
  const keyTo = (may: "read" | "write") =>
    keyOf({ app, repository, may, kept: memory.keys, tell, ...fetch });
  const { code, lately, appliedBy } = createGitHub({
    token: keyTo("read"),
    tokenToWrite: keyTo("write"),
    repository,
    tell,
    alone: true,
    ...fetch,
  });
  return {
    files: createIndexed({
      source: code,
      lately,
      kept: keptInD1(index, repository, tell),
      behind,
    }),
    deliveries: createIndexedDelivery({
      source: createCloudflareWorkers({
        ...cloudflare,
        files: appliedBy(applying),
        tell,
        ...fetch,
      }),
      kept: keptDeliveryInD1(index, repository, tell),
      behind,
    }),
  };
}

export async function refreshIndex(
  alone: Alone,
  setting: Setting,
  tell: Tell,
  by: "timer" | "page",
): Promise<void> {
  const { files, deliveries } = indexOf(alone, setting, tell, () => {});
  const isPage = by === "page";
  try {
    if (isPage) await files.catchUp();
    else await (await files.refresh()).tidy();
  } finally {
    await (isPage ? deliveries.catchUp() : deliveries.refresh());
  }
}

function openAlone(alone: Alone, setting: Setting, tell: Tell, behind: () => void): Open {
  const { app, access, passkeys, memory } = alone;
  const { pretend, fetch } = setting;
  const { visitor } = createAccess({
    ...access,
    kept: memory.certificates,
    ...(fetch ? { fetch } : {}),
  });

  const adaptersFor = (signIn: SignIn): Adapters => {
    const { files, deliveries } = indexOf(alone, setting, tell, behind);
    return {
      ...pretend().adapters,
      code: files.code,
      delivery: deliveries.delivery,
      "sign-in": signIn,
    };
  };

  return async (request) => {
    const assertion = request.headers.get("Cf-Access-Jwt-Assertion");
    if (!assertion) return undefined;
    try {
      const found = await visitor(assertion);
      if (!found) return undefined;
      const { origin } = new URL(request.url);
      const confirming = createPasskeys(toldWhenAway(passkeys, tell), origin, app.privateKey);
      const signIn = { ...found.signIn, ...confirming };
      const who = { name: found.name, agent: false };
      return { adapters: adaptersFor(signIn), who };
    } catch (error) {
      tell({ doing: "sign in", milliseconds: 0, fault: String(error) });
      const who = { name: "", agent: false };
      return { adapters: { ...pretend().adapters, "sign-in": noSignIn(error) }, who };
    }
  };
}

function toldWhenAway(kept: KeptPasskeys, tell: Tell): KeptPasskeys {
  const told = <T>(asked: Promise<T>) =>
    asked.catch((error: unknown) => {
      tell({ doing: "passkeys", milliseconds: 0, fault: String(error) });
      throw error;
    });
  return {
    of: (person) => told(kept.of(person)),
    add: (...asked) => told(kept.add(...asked)),
  };
}

export function openWith(setting: Setting, behind: () => void) {
  const { alone, repository, pretend, fetch } = setting;
  return (tell: Tell): Open => {
    if (alone && "missing" in alone) return () => undefined;
    if (alone) return openAlone(alone, setting, tell, behind);
    return async (request) => {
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
  };
}
