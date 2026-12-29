import type { Confirmed, Passkeys, SignIn } from "@atrium/core";
import { type Made, madeIn, type Signed, sha256, signedIn, verifies } from "./webauthn.ts";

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

export { type Database, keptInD1 } from "./d1.ts";

const url = { alphabet: "base64url", omitPadding: true } as const;
const longest = 5 * 60_000;
const most = 10;
const adding = "add a passkey";

async function challengeAt(at: number, person: string, what: string): Promise<string> {
  const hash = await sha256(new TextEncoder().encode(JSON.stringify([at, person, what])));
  return new TextEncoder().encode(`${at}.${hash.toBase64(url)}`).toBase64(url);
}

function timeIn(challenge: string): number {
  try {
    const bytes = Uint8Array.fromBase64(challenge, { alphabet: "base64url" });
    return Number(new TextDecoder().decode(bytes).split(".")[0]);
  } catch {
    return Number.NaN;
  }
}

async function answersNow(challenge: string, person: string, what: string, now: string) {
  const at = timeIn(challenge);
  const age = Date.parse(now) - at;
  return age >= 0 && age <= longest && challenge === (await challengeAt(at, person, what));
}

export function createPasskeys(
  kept: KeptPasskeys,
  origin: string,
): Pick<SignIn, "confirms"> & { passkeys: Passkeys } {
  const asking = async (person: string, what: string, now: string, known: readonly Passkey[]) => ({
    challenge: await challengeAt(Date.parse(now), person, what),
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
