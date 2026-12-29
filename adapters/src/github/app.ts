import { GitHubFault, type Told } from "./client.ts";

export interface App {
  id: string;
  installation: string;
  privateKey: string;
}

export type May = "read" | "write";

export type KeptKeys = Map<string, { token: string; until: number }>;

export interface KeySetting {
  app: App;
  repository: string;
  may: May;
  kept: KeptKeys;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  tell?: (told: Told) => void;
  now?: () => number;
  patience?: number;
}

const minute = 60_000;
const keptFor = 10 * minute;
const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const url = { alphabet: "base64url", omitPadding: true } as const;

const permissions = {
  read: { contents: "read", pull_requests: "read", checks: "read", statuses: "read" },
  write: { contents: "write", pull_requests: "write", checks: "read", statuses: "read" },
} satisfies Record<May, object>;

const lengthOf = (size: number) => [0x82, size >> 8, size & 0xff];
const rsaVersionAndName = [
  0x02, 0x01, 0x00, 0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01,
  0x05, 0x00,
];

function wrapped(rsaKey: Uint8Array): Uint8Array<ArrayBuffer> {
  const inside = [...rsaVersionAndName, 0x04, ...lengthOf(rsaKey.length), ...rsaKey];
  return new Uint8Array([0x30, ...lengthOf(inside.length), ...inside]);
}

async function readPrivateKey(pem: string): Promise<CryptoKey> {
  try {
    const bytes = Uint8Array.fromBase64(pem.replace(/-----[^-]+-----|\\n|\s/g, ""));
    const key = /^\s*-+BEGIN RSA /.test(pem) ? wrapped(bytes) : bytes;
    return await crypto.subtle.importKey("pkcs8", key, algorithm, false, ["sign"]);
  } catch {
    throw new GitHubFault("The private key of the App cannot be read");
  }
}

const encoded = (text: string) => new TextEncoder().encode(text);
const part = (value: object) => encoded(JSON.stringify(value)).toBase64(url);

async function signedBy({ id, privateKey }: App, now: number): Promise<string> {
  const seconds = Math.floor(now / 1000);
  const claims = { iss: id, iat: seconds - 60, exp: seconds + 5 * 60 };
  const text = `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}`;
  const key = await readPrivateKey(privateKey);
  const signature = await crypto.subtle.sign(algorithm, key, encoded(text));
  return `${text}.${new Uint8Array(signature).toBase64(url)}`;
}

export function keyOf({
  app,
  repository,
  may,
  kept,
  fetch = (address, init) => globalThis.fetch(address, init),
  tell,
  now = Date.now,
  patience = 10_000,
}: KeySetting): () => Promise<string> {
  const place = `${app.id} ${app.installation} ${repository}`;
  let own: string | undefined;

  async function made(): Promise<string> {
    const response = await fetch(
      `https://api.github.com/app/installations/${app.installation}/access_tokens`,
      {
        method: "POST",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${await signedBy(app, now())}`,
          "Content-Type": "application/json",
          "User-Agent": "atrium",
        },
        body: JSON.stringify({
          repositories: [repository.split("/")[1]],
          permissions: permissions[may],
        }),
        signal: AbortSignal.timeout(patience),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      throw new GitHubFault(`GitHub gave the App no key: ${response.status}`);
    }
    const { token } = (await response.json()) as { token?: unknown };
    if (typeof token !== "string") throw new GitHubFault("GitHub gave the App no key");
    return token;
  }

  async function timed(): Promise<string> {
    const start = performance.now();
    const passed = () => Math.round(performance.now() - start);
    try {
      const token = await made();
      tell?.({ doing: "key", milliseconds: passed() });
      return token;
    } catch (error) {
      tell?.({ doing: "key", milliseconds: passed(), fault: String((error as Error).message) });
      throw error;
    }
  }

  return async () => {
    if (own) return own;
    const known = may === "read" ? kept.get(place) : undefined;
    if (known && known.until > now()) return known.token;
    own = await timed();
    if (may === "read") kept.set(place, { token: own, until: now() + keptFor });
    return own;
  };
}
