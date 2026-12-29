import type { NewPasskeyAsk, PasskeyAsk } from "@atrium/core";

const kinds = [-7, -257];
const listed = (passkeys: readonly string[]) =>
  passkeys.map((id) => ({ type: "public-key" as const, id }));

const written = (credential: Credential | null) => {
  if (!(credential instanceof PublicKeyCredential)) throw new Error("No passkey was given");
  return JSON.stringify(credential.toJSON());
};

export async function confirmWith({ challenge, passkeys }: PasskeyAsk): Promise<string> {
  const publicKey = PublicKeyCredential.parseRequestOptionsFromJSON({
    challenge,
    allowCredentials: listed(passkeys),
    userVerification: "required",
  });
  return written(await navigator.credentials.get({ publicKey }));
}

export async function makePasskey({ challenge, passkeys, person }: NewPasskeyAsk): Promise<string> {
  const id = new TextEncoder()
    .encode(person)
    .toBase64({ alphabet: "base64url", omitPadding: true });
  const publicKey = PublicKeyCredential.parseCreationOptionsFromJSON({
    challenge,
    rp: { name: "Atrium" },
    user: { id, name: person, displayName: person },
    pubKeyCredParams: kinds.map((alg) => ({ type: "public-key" as const, alg })),
    excludeCredentials: listed(passkeys),
    authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
  });
  return written(await navigator.credentials.create({ publicKey }));
}
