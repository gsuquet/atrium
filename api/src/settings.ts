import { inSmallLetters } from "@atrium/adapters/cloudflare-access";
import { type Database, keptInD1 } from "@atrium/adapters/passkeys";
import type { Alone, Memory } from "./open.ts";

export interface AloneEnv {
  GITHUB_APP_ID?: string;
  GITHUB_APP_INSTALLATION?: string;
  GITHUB_APP_PRIVATE_KEY?: string;
  TEAM_DOMAIN?: string;
  POLICY_AUD?: string;
  PEOPLE?: string;
  PASSKEYS?: Database;
  INDEX?: Database;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_READ_TOKEN?: string;
}

const names = [
  "GITHUB_APP_ID",
  "GITHUB_APP_INSTALLATION",
  "GITHUB_APP_PRIVATE_KEY",
  "TEAM_DOMAIN",
  "POLICY_AUD",
  "PEOPLE",
  "PASSKEYS",
  "INDEX",
] as const;

function peopleIn(written: string): Record<string, string> | undefined {
  try {
    const found: unknown = JSON.parse(written);
    const isPeople =
      typeof found === "object" &&
      found !== null &&
      !Array.isArray(found) &&
      Object.values(found).every((name) => typeof name === "string" && name !== "");
    return isPeople ? (found as Record<string, string>) : undefined;
  } catch {
    return undefined;
  }
}

function hasAnAddressTwice(people: Record<string, string>): boolean {
  const addresses = Object.keys(people);
  return new Set(addresses.map(inSmallLetters)).size < addresses.length;
}

export function aloneIn(
  env: AloneEnv & { GITHUB_REPOSITORY?: string },
  memory: Memory,
): Alone | { missing: string[] } | undefined {
  if (names.every((name) => !env[name])) return undefined;
  const people = peopleIn(env.PEOPLE ?? "");
  const {
    GITHUB_APP_ID: id = "",
    GITHUB_APP_INSTALLATION: installation = "",
    GITHUB_APP_PRIVATE_KEY: privateKey = "",
    TEAM_DOMAIN: domain = "",
    POLICY_AUD: audience = "",
    PASSKEYS: database,
    INDEX: index,
    CLOUDFLARE_ACCOUNT_ID: account = "",
    CLOUDFLARE_READ_TOKEN: token = "",
  } = env;
  const team = domain.replace(/\/+$/, "");
  const missing = [
    ...names.filter((name) => !env[name]),
    ...(env.PEOPLE && !people ? ["PEOPLE, as JSON"] : []),
    ...(people && hasAnAddressTwice(people) ? ["PEOPLE, with each address once"] : []),
    ...(domain && !/^https:\/\/[a-z0-9.-]+$/.test(team) ? ["TEAM_DOMAIN, as https://…"] : []),
    ...(/^[^/\s]+\/[^/\s]+$/.test(env.GITHUB_REPOSITORY ?? "") ? [] : ["GITHUB_REPOSITORY"]),
  ];
  if (missing.length > 0 || !people || !database || !index) return { missing };
  return {
    app: { id, installation, privateKey },
    access: { team, audience, people },
    passkeys: keptInD1(database),
    index,
    cloudflare: { account, token },
    memory,
  };
}
