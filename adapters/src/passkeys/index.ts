import type { Confirmed, Passkeys, SignIn } from "@atrium/core";
import { type Made, madeIn, type Signed, signedIn, verifies } from "./webauthn.ts";

export interface Passkey {
  id: string;
  algorithm: number;
  key: string;
  addedAt: string;
}

export interface KeptPasskeys {
  of(person: string): Promise<readonly Passkey[]>;
  add(person: string, passkey: Passkey, how: { onlyAsFirst: boolean }): Promise<boolean>;
}

export type { Database } from "../database.ts";
export { keptInD1 } from "./d1.ts";

const url = { alphabet: "base64url", omitPadding: true } as const;
const longest = 5 * 60_000;
const most = 10;
const adding = "add a passkey";

const seal = { name: "HMAC", hash: "SHA-256" };
const purpose = "the challenge of a passkey in Atrium";
const encoded = (text: string) => new TextEncoder().encode(text);

async function challengeAt(secret: string, at: number, person: string, what: string) {
  const key = await crypto.subtle.importKey("raw", encoded(secret), seal, false, ["sign"]);
  const said = encoded(JSON.stringify([purpose, at, person, what]));
  const sealed = new Uint8Array(await crypto.subtle.sign(seal, key, said));
  return encoded(`${at}.${sealed.toBase64(url)}`).toBase64(url);
}

function timeIn(challenge: string): number {
  try {
    const bytes = Uint8Array.fromBase64(challenge, { alphabet: "base64url" });
    return Number(new TextDecoder().decode(bytes).split(".")[0]);
  } catch {
    return Number.NaN;
  }
}

export function createPasskeys(
  kept: KeptPasskeys,
  origin: string,
  secret: string,
): Pick<SignIn, "confirms"> & { passkeys: Passkeys } {
  async function answersNow(challenge: string, person: string, what: string, now: string) {
    const at = timeIn(challenge);
    const age = Date.parse(now) - at;
    const isRecent = age >= 0 && age <= longest;
    return isRecent && challenge === (await challengeAt(secret, at, person, what));
  }

  const asking = async (person: string, what: string, now: string, known: readonly Passkey[]) => ({
    challenge: await challengeAt(secret, Date.parse(now), person, what),
    passkeys: known.map(({ id }) => id),
  });

  async function confirmedWith(
    known: readonly Passkey[],
    { person, what, now, proof }: Parameters<SignIn["confirms"]>[0],
  ): Promise<Confirmed> {
    if (known.length === 0) return "no-passkey";
    if (proof === undefined) return { ask: await asking(person, what, now, known) };
    const signed: Signed | undefined = signedIn(proof);
    const passkey = known.find(({ id }) => id === signed?.id);
    if (!signed || !passkey || !(await verifies(signed, passkey, origin))) return "no";
    return (await answersNow(signed.client.challenge, person, what, now))
      ? "yes"
      : { ask: await asking(person, what, now, known) };
  }

  const passkeys: Passkeys = {
    of: async (person) => (await kept.of(person)).map(({ addedAt }) => ({ addedAt })),
    askForNew: async (person, now) => ({
      ...(await asking(person, adding, now, await kept.of(person))),
      person,
    }),
    async add({ person, now, made: written, proof }) {
      const made: Made | undefined = await madeIn(written, origin);
      if (!made || !(await answersNow(made.client.challenge, person, adding, now))) return "no";
      const known = await kept.of(person);
      if (known.length >= most) return "too-many";
      const { id, algorithm, key } = made;
      if (known.length > 0) {
        const what = JSON.stringify([adding, id, algorithm, key]);
        const asked = { person, what, now };
        const answer = await confirmedWith(
          known,
          proof === undefined ? asked : { ...asked, proof },
        );
        if (answer === "no" || answer === "no-passkey") return "no";
        if (answer !== "yes") return answer;
      }
      const passkey = { id, algorithm, key, addedAt: now };
      return (await kept.add(person, passkey, { onlyAsFirst: known.length === 0 }))
        ? "added"
        : "no";
    },
  };

  return {
    confirms: async (asked) => confirmedWith(await kept.of(asked.person), asked),
    passkeys,
  };
}
