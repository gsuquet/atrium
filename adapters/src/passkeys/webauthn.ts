interface Client {
  type: string;
  challenge: string;
  origin: string;
  crossOrigin?: boolean;
}

export interface Signed {
  id: string;
  client: Client;
  clientBytes: Uint8Array<ArrayBuffer>;
  authenticator: Uint8Array<ArrayBuffer>;
  signature: Uint8Array<ArrayBuffer>;
}

export interface Made {
  id: string;
  algorithm: number;
  key: string;
  client: Client;
}

const url = { alphabet: "base64url" } as const;
const presentAndVerified = 0b101;
const flagsAt = 32;
const shortest = 37;
const half = 32;

const elliptic = { name: "ECDSA", namedCurve: "P-256", hash: "SHA-256" };
const rsa = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
const es256 = -7;
const algorithms = new Map([
  [es256, elliptic],
  [-257, rsa],
]);

export const sha256 = async (bytes: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));

const isFields = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function bytesIn(value: unknown): Uint8Array<ArrayBuffer> {
  if (typeof value !== "string") throw new TypeError("Not a text");
  return Uint8Array.fromBase64(value, url);
}

function clientIn(bytes: Uint8Array): Client {
  const client: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!isFields(client) || typeof client.challenge !== "string")
    throw new TypeError("No challenge");
  return client as unknown as Client;
}

function responseIn(written: string) {
  const found: unknown = JSON.parse(written);
  if (!isFields(found) || typeof found.id !== "string" || !isFields(found.response)) {
    throw new TypeError("Not a passkey");
  }
  return { id: found.id, response: found.response };
}

export function signedIn(written: string): Signed | undefined {
  try {
    const { id, response } = responseIn(written);
    const clientBytes = bytesIn(response.clientDataJSON);
    return {
      id,
      client: clientIn(clientBytes),
      clientBytes,
      authenticator: bytesIn(response.authenticatorData),
      signature: bytesIn(response.signature),
    };
  } catch {
    return undefined;
  }
}

async function isHere(
  type: "webauthn.get" | "webauthn.create",
  client: Client,
  authenticator: Uint8Array,
  origin: string,
): Promise<boolean> {
  const site = await sha256(new TextEncoder().encode(new URL(origin).hostname));
  return (
    client.type === type &&
    client.origin === origin &&
    client.crossOrigin !== true &&
    authenticator.length >= shortest &&
    site.every((byte, index) => byte === authenticator[index]) &&
    ((authenticator[flagsAt] ?? 0) & presentAndVerified) === presentAndVerified
  );
}

const importKey = (key: string, algorithm: number) => {
  const how = algorithms.get(algorithm);
  if (!how) throw new TypeError("Not an algorithm of Atrium");
  return crypto.subtle.importKey("spki", bytesIn(key), how, false, ["verify"]);
};

export async function madeIn(written: string, origin: string): Promise<Made | undefined> {
  try {
    const { id, response } = responseIn(written);
    const client = clientIn(bytesIn(response.clientDataJSON));
    const authenticator = bytesIn(response.authenticatorData);
    const { publicKey: key, publicKeyAlgorithm: algorithm } = response;
    if (typeof key !== "string" || typeof algorithm !== "number") return undefined;
    await importKey(key, algorithm);
    return (await isHere("webauthn.create", client, authenticator, origin))
      ? { id, algorithm, key, client }
      : undefined;
  } catch {
    return undefined;
  }
}

function numberAt(der: Uint8Array, start: number) {
  const size = der[start + 1] ?? 0;
  const end = start + 2 + size;
  if (der[start] !== 0x02 || size === 0 || size > half + 1 || end > der.length) {
    throw new TypeError("Not a signature");
  }
  const digits = der.subarray(start + 2, end);
  const shown = digits.length > half ? digits.subarray(digits.length - half) : digits;
  const fixed = new Uint8Array(half);
  fixed.set(shown, half - shown.length);
  return { fixed, end };
}

function withoutDer(der: Uint8Array): Uint8Array<ArrayBuffer> {
  if (der[0] !== 0x30) throw new TypeError("Not a signature");
  const first = numberAt(der, 2);
  const second = numberAt(der, first.end);
  return new Uint8Array([...first.fixed, ...second.fixed]);
}

export async function verifies(
  { client, clientBytes, authenticator, signature }: Signed,
  { algorithm, key }: { algorithm: number; key: string },
  origin: string,
): Promise<boolean> {
  try {
    if (!(await isHere("webauthn.get", client, authenticator, origin))) return false;
    const said = new Uint8Array([...authenticator, ...(await sha256(clientBytes))]);
    const isElliptic = algorithm === es256;
    return await crypto.subtle.verify(
      isElliptic ? elliptic : rsa,
      await importKey(key, algorithm),
      isElliptic ? withoutDer(signature) : signature,
      said,
    );
  } catch {
    return false;
  }
}
