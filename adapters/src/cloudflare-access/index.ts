import type { SignIn } from "@atrium/core";

export type KeptCertificates = Map<string, { keys: readonly Certificate[]; readAt: number }>;

type Certificate = JsonWebKey & { kid?: string };

export interface AccessSetting {
  team: string;
  audience: string;
  people: Readonly<Record<string, string>>;
  kept: KeptCertificates;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  now?: () => number;
  patience?: number;
}

export interface Visitor {
  name: string;
  signIn: Omit<SignIn, "confirms">;
}

interface Claims {
  aud?: unknown;
  email?: unknown;
  exp?: unknown;
  iss?: unknown;
  nbf?: unknown;
  type?: unknown;
  custom?: { groups?: unknown } | null;
}

const minute = 60_000;
const oldest = 60 * minute;
const drift = minute;
const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const url = { alphabet: "base64url" } as const;

const bytesIn = (part: string) => Uint8Array.fromBase64(part, url);

function readParts(token: string) {
  try {
    const [head = "", body = "", signature = "", ...more] = token.split(".");
    if (more.length > 0) return undefined;
    const [{ alg, kid }, claims] = [head, body].map((part) =>
      JSON.parse(new TextDecoder().decode(bytesIn(part))),
    );
    if (alg !== "RS256" || typeof kid !== "string" || !claims) return undefined;
    const said = new TextEncoder().encode(`${head}.${body}`);
    return { kid, claims: claims as Claims, said, signature: bytesIn(signature) };
  } catch {
    return undefined;
  }
}

export const inSmallLetters = (email: string) =>
  email.replace(/[A-Z]/g, (letter) => letter.toLowerCase());

const namedIn = (people: Readonly<Record<string, string>>, email: string) =>
  Object.entries(people).find(([one]) => inSmallLetters(one) === inSmallLetters(email))?.[1];

const groupsIn = ({ custom }: Claims): string[] => {
  const groups = custom?.groups;
  return Array.isArray(groups) ? groups.filter((group) => typeof group === "string") : [];
};

export function createAccess({
  team,
  audience,
  people,
  kept,
  fetch = (address, init) => globalThis.fetch(address, init),
  now = Date.now,
  patience = 5_000,
}: AccessSetting) {
  async function readCertificates() {
    const answer = await fetch(`${team}/cdn-cgi/access/certs`, {
      signal: AbortSignal.timeout(patience),
    });
    if (!answer.ok) throw new Error(`Cloudflare Access answered ${answer.status}`);
    const { keys } = (await answer.json()) as { keys?: Certificate[] };
    if (!Array.isArray(keys)) throw new Error("Cloudflare Access gave no keys");
    const found = { keys, readAt: now() };
    kept.set(team, found);
    return found;
  }

  async function certificateOf(kid: string) {
    const known = kept.get(team);
    const age = now() - (known?.readAt ?? 0);
    const found = known?.keys.find((one) => one.kid === kid);
    const isEnough = known && (found ? age < oldest : age < minute);
    return isEnough ? found : (await readCertificates()).keys.find((one) => one.kid === kid);
  }

  const isForNow = ({ exp, nbf }: Claims) =>
    typeof exp === "number" &&
    exp * 1000 > now() &&
    (nbf === undefined || (typeof nbf === "number" && nbf * 1000 <= now() + drift));

  const isForAtrium = ({ iss, aud, type }: Claims) =>
    iss === team && type === "app" && [aud].flat().includes(audience);

  return {
    async visitor(token: string): Promise<Visitor | undefined> {
      const read = readParts(token);
      if (!read) return undefined;
      const { claims, kid, said, signature } = read;
      if (!isForNow(claims) || !isForAtrium(claims)) return undefined;
      const certificate = await certificateOf(kid);
      if (!certificate) return undefined;
      const { kty = "", n = "", e = "" } = certificate;
      const key = await crypto.subtle.importKey("jwk", { kty, n, e }, algorithm, false, ["verify"]);
      if (!(await crypto.subtle.verify(algorithm, key, signature, said))) return undefined;
      const { email } = claims;
      if (typeof email !== "string" || email === "") return undefined;
      const known = namedIn(people, email);
      const groups = groupsIn(claims);
      return {
        name: known ?? email,
        signIn: {
          tool,
          works: async () => true,
          groupsOf: async (person) =>
            known !== undefined && person === known ? groups : undefined,
        },
      };
    },
  };
}

export const tool = "Cloudflare Access";
