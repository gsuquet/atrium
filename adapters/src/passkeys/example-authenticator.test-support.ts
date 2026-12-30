const url = { alphabet: "base64url", omitPadding: true } as const;
const text = (value: string) => new TextEncoder().encode(value);
const hash = async (bytes: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));

const curve = { name: "ECDSA", namedCurve: "P-256", hash: "SHA-256" };
const rsa = {
  name: "RSASSA-PKCS1-v1_5",
  hash: "SHA-256",
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
};

function derNumber(digits: Uint8Array): number[] {
  const first = digits.findIndex((byte) => byte !== 0);
  const short = [...digits.subarray(first)];
  const positive = (short[0] ?? 0) > 127 ? [0, ...short] : short;
  return [0x02, positive.length, ...positive];
}

function der(signature: Uint8Array): Uint8Array {
  const inside = [...derNumber(signature.subarray(0, 32)), ...derNumber(signature.subarray(32))];
  return new Uint8Array([0x30, inside.length, ...inside]);
}

export interface Changed {
  type?: string;
  origin?: string;
  crossOrigin?: boolean;
  flags?: number;
  site?: string;
  id?: string;
}

export async function exampleAuthenticator(
  origin: string,
  { id = "cGFzc2tleQ", algorithm = -7 } = {},
) {
  const how = algorithm === -7 ? curve : rsa;
  const pair = (await crypto.subtle.generateKey(how, true, ["sign", "verify"])) as CryptoKeyPair;
  const publicKey = new Uint8Array(
    (await crypto.subtle.exportKey("spki", pair.publicKey)) as ArrayBuffer,
  ).toBase64(url);

  async function answer(type: string, challenge: string, changed: Changed) {
    const client = text(
      JSON.stringify({
        type: changed.type ?? type,
        challenge,
        origin: changed.origin ?? origin,
        crossOrigin: changed.crossOrigin ?? false,
      }),
    );
    const site = await hash(text(changed.site ?? new URL(origin).hostname));
    const authenticator = new Uint8Array([...site, changed.flags ?? 0b101, 0, 0, 0, 0]);
    return { client, authenticator };
  }

  return {
    id,
    async make(challenge: string, changed: Changed = {}): Promise<string> {
      const { client, authenticator } = await answer("webauthn.create", challenge, changed);
      return JSON.stringify({
        id: changed.id ?? id,
        response: {
          clientDataJSON: client.toBase64(url),
          authenticatorData: authenticator.toBase64(url),
          publicKey,
          publicKeyAlgorithm: algorithm,
        },
      });
    },
    async sign(challenge: string, changed: Changed = {}): Promise<string> {
      const { client, authenticator } = await answer("webauthn.get", challenge, changed);
      const said = new Uint8Array([...authenticator, ...(await hash(client))]);
      const signature = new Uint8Array(await crypto.subtle.sign(how, pair.privateKey, said));
      return JSON.stringify({
        id: changed.id ?? id,
        response: {
          clientDataJSON: client.toBase64(url),
          authenticatorData: authenticator.toBase64(url),
          signature: (algorithm === -7 ? der(signature) : signature).toBase64(url),
        },
      });
    },
  };
}
