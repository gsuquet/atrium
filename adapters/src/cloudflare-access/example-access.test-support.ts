const url = { alphabet: "base64url", omitPadding: true } as const;
const algorithm = {
  name: "RSASSA-PKCS1-v1_5",
  hash: "SHA-256",
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
};
const encoded = (value: string) => new TextEncoder().encode(value);
const part = (value: object) => encoded(JSON.stringify(value)).toBase64(url);

export const team = "https://example.cloudflareaccess.com";
export const audience = "atrium-audience";

export async function exampleAccess(now: () => number) {
  const newPair = async () =>
    (await crypto.subtle.generateKey(algorithm, true, ["sign", "verify"])) as CryptoKeyPair;
  const pairs = new Map([["one", await newPair()]]);
  let isAway = false;
  let reads = 0;

  return {
    reads: () => reads,
    goAway: () => {
      isAway = true;
    },
    async rotate(kid: string) {
      pairs.clear();
      pairs.set(kid, await newPair());
    },
    async fetch(address: string): Promise<Response> {
      if (isAway) throw new TypeError("The network connection was lost");
      if (address !== `${team}/cdn-cgi/access/certs`) return new Response(null, { status: 404 });
      reads += 1;
      const keys = await Promise.all(
        [...pairs].map(async ([kid, { publicKey }]) => ({
          ...((await crypto.subtle.exportKey("jwk", publicKey)) as JsonWebKey),
          kid,
          alg: "RS256",
          use: "sig",
        })),
      );
      return Response.json({ keys, public_cert: {}, public_certs: [] });
    },
    async sign(claims: object = {}, head: object = {}): Promise<string> {
      const [[kid, { privateKey }] = ["", await newPair()] as const] = pairs;
      const seconds = Math.floor(now() / 1000);
      const all = {
        aud: [audience],
        email: "lea@example.com",
        exp: seconds + 3600,
        iat: seconds,
        nbf: seconds,
        iss: team,
        type: "app",
        sub: "a-person",
        ...claims,
      };
      const said = `${part({ alg: "RS256", kid, typ: "JWT", ...head })}.${part(all)}`;
      const signature = await crypto.subtle.sign(algorithm, privateKey, encoded(said));
      return `${said}.${new Uint8Array(signature).toBase64(url)}`;
    },
  };
}
