import { describe, expect, it } from "vitest";
import { type Changed, exampleAuthenticator } from "./example-authenticator.test-support.ts";
import { createPasskeys, type KeptPasskeys, type Passkey } from "./index.ts";

const origin = "https://atrium.example";
const now = "2026-12-29T12:00:00.000Z";
const later = (minutes: number) => new Date(Date.parse(now) + minutes * 60_000).toISOString();
const retire = { person: "lea", what: "retire storefront", now };

function inMemory(): KeptPasskeys {
  const all: { person: string; passkey: Passkey }[] = [];
  const of = async (person: string) =>
    all.filter((one) => one.person === person).map(({ passkey }) => passkey);
  return {
    of,
    async add(person, passkey, { onlyAsFirst }) {
      const isTaken = all.some((one) => one.passkey.id === passkey.id);
      if (isTaken || (onlyAsFirst && (await of(person)).length > 0)) return false;
      all.push({ person, passkey });
      return true;
    },
  };
}

function start(kept = inMemory(), secret = "the secret of Atrium") {
  const { confirms, passkeys } = createPasskeys(kept, origin, secret);
  const askFor = async (asked = retire) => {
    const answer = await confirms(asked);
    if (typeof answer === "string") throw new Error(`It answered ${answer}`);
    return answer.ask;
  };
  const add = async (made: string, proof?: string, person = "lea") =>
    passkeys.add({ person, now, made, ...(proof === undefined ? {} : { proof }) });
  const challenge = async (person = "lea") => (await passkeys.askForNew(person, now)).challenge;
  return { kept, confirms, passkeys, askFor, add, challenge };
}

type Phone = Awaited<ReturnType<typeof exampleAuthenticator>>;

async function withOne(algorithm = -7) {
  const phone = await exampleAuthenticator(origin, { algorithm });
  const started = start();
  expect(await started.add(await phone.make(await started.challenge()))).toBe("added");
  return { ...started, phone };
}

const isAskedAgain = (answer: unknown) =>
  expect(answer).toEqual({ ask: { challenge: expect.any(String), passkeys: expect.any(Array) } });

describe("The confirmation with a passkey", () => {
  it.each([-7, -257])("takes a signature of the kind %d", async (algorithm) => {
    const { phone, confirms, askFor, passkeys } = await withOne(algorithm);
    const { challenge, passkeys: ids } = await askFor();
    expect(ids).toEqual([phone.id]);
    expect(await confirms({ ...retire, now: later(1), proof: await phone.sign(challenge) })).toBe(
      "yes",
    );
    expect(await passkeys.of("lea")).toEqual([{ addedAt: now }]);
  });

  it("reads every signature, also one with short numbers", async () => {
    const { phone, confirms, askFor } = await withOne();
    const { challenge } = await askFor();
    for (let time = 0; time < 300; time += 1) {
      expect(await confirms({ ...retire, proof: await phone.sign(challenge) })).toBe("yes");
    }
  });

  it("is not possible without a passkey", async () => {
    const { confirms } = start();
    expect(await confirms(retire)).toBe("no-passkey");
    expect(await confirms({ ...retire, proof: "{}" })).toBe("no-passkey");
  });

  it("holds for one person, one change and five minutes", async () => {
    const { phone, confirms, askFor, add, challenge: forNew } = await withOne();
    const { challenge } = await askFor();
    const proof = await phone.sign(challenge);
    isAskedAgain(await confirms({ ...retire, proof, what: "retire orders" }));
    isAskedAgain(await confirms({ ...retire, proof, now: later(6) }));
    isAskedAgain(await confirms({ ...retire, proof, now: later(-1) }));
    const ofSam = await exampleAuthenticator(origin, { id: "c2Ft" });
    await add(await ofSam.make(await forNew("sam")), undefined, "sam");
    expect(await confirms({ ...retire, person: "sam", proof })).toBe("no");
    expect(await confirms({ ...retire, proof: await ofSam.sign(challenge) })).toBe("no");
  });

  it("does not take a challenge that Atrium did not make", async () => {
    const { phone, confirms } = await withOne();
    for (const challenge of ["", "YWJj", "%", btoa(`${Date.parse(now)}.x`)]) {
      isAskedAgain(await confirms({ ...retire, proof: await phone.sign(challenge) }));
    }
  });

  it("does not take a challenge made with another secret", async () => {
    const { kept, phone, confirms } = await withOne();
    const { challenge } = await start(kept, "a guess").askFor();
    isAskedAgain(await confirms({ ...retire, proof: await phone.sign(challenge) }));
  });

  const wrong: [string, Changed][] = [
    ["for another site", { origin: "https://atrium.example.org" }],
    ["for another address of the site", { site: "example" }],
    ["inside another page", { crossOrigin: true }],
    ["made to add a passkey", { type: "webauthn.create" }],
    ["without a finger, a face or a code", { flags: 0b001 }],
    ["without anybody there", { flags: 0b100 }],
    ["of another passkey", { id: "b3RoZXI" }],
  ];
  it.each(wrong)("does not take a signature %s", async (_, changed) => {
    const { phone, confirms, askFor } = await withOne();
    const { challenge } = await askFor();
    expect(await confirms({ ...retire, proof: await phone.sign(challenge, changed) })).toBe("no");
  });

  it("does not take a signature by another key, or one that was changed", async () => {
    const { phone, confirms, askFor } = await withOne();
    const { challenge } = await askFor();
    const other: Phone = await exampleAuthenticator(origin);
    expect(await confirms({ ...retire, proof: await other.sign(challenge) })).toBe("no");
    const { id, response } = JSON.parse(await phone.sign(challenge));
    for (const signature of ["", "MAA", "MAYCAQACAQA", response.clientDataJSON]) {
      const proof = JSON.stringify({ id, response: { ...response, signature } });
      expect(await confirms({ ...retire, proof })).toBe("no");
    }
    for (const proof of ["", "null", "[]", "{}", '{"id":"cGFzc2tleQ","response":{}}']) {
      expect(await confirms({ ...retire, proof })).toBe("no");
    }
  });
});

describe("A new passkey", () => {
  it("needs one that is there already, unless it is the first", async () => {
    const { phone, add, challenge, passkeys } = await withOne();
    const laptop = await exampleAuthenticator(origin, { id: "bGFwdG9w" });
    const made = await laptop.make(await challenge());
    const asked = await add(made);
    isAskedAgain(asked);
    const { ask } = asked as { ask: { challenge: string } };
    expect(await add(made, await laptop.sign(ask.challenge))).toBe("no");
    const third = await exampleAuthenticator(origin, { id: "dGhpcmQ" });
    isAskedAgain(await add(await third.make(await challenge()), await phone.sign(ask.challenge)));
    expect(await passkeys.of("lea")).toHaveLength(1);
    expect(await add(made, await phone.sign(ask.challenge))).toBe("added");
    expect(await passkeys.of("lea")).toHaveLength(2);
  });

  it("cannot be the first one twice", async () => {
    const kept = inMemory();
    const { add, challenge, passkeys } = start({ ...kept, of: async () => [] });
    const [one, other] = await Promise.all([
      exampleAuthenticator(origin, { id: "b25l" }),
      exampleAuthenticator(origin, { id: "b3RoZXI" }),
    ]);
    expect(await add(await one.make(await challenge()))).toBe("added");
    expect(await add(await other.make(await challenge()))).toBe("no");
    expect(await passkeys.of("lea")).toEqual([]);
    expect(await kept.of("lea")).toHaveLength(1);
  });

  it("is made here, now, by who asked", async () => {
    const { add, challenge, askFor } = await withOne();
    const laptop = await exampleAuthenticator(origin, { id: "bGFwdG9w" });
    const good = await challenge();
    const refused = [
      await laptop.make((await askFor()).challenge),
      await laptop.make(await challenge("sam")),
      await laptop.make(good, { origin: "https://atrium.example.org" }),
      await laptop.make(good, { type: "webauthn.get" }),
      await laptop.make(good, { flags: 0b001 }),
      (await laptop.make(good)).replace("-7", "-8"),
      "{}",
      "no JSON",
    ];
    for (const made of refused) expect(await add(made)).toBe("no");
  });

  it("is one of ten at most", async () => {
    const { phone, add, challenge } = await withOne();
    const addNumber = async (number: number) => {
      const next = await exampleAuthenticator(origin, { id: btoa(`number ${number}`) });
      const made = await next.make(await challenge());
      const asked = await add(made);
      if (typeof asked === "string") return asked;
      return add(made, await phone.sign(asked.ask.challenge));
    };
    for (let number = 2; number <= 10; number += 1) expect(await addNumber(number)).toBe("added");
    expect(await addNumber(11)).toBe("too-many");
  });
});
