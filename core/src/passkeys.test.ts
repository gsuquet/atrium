import { expect, it } from "vitest";
import { noAnswer, tools } from "./example-tools.test-support.ts";
import { addPasskey, askForPasskey, passkeysOf } from "./passkeys.ts";
import type { AddedPasskey, NewPasskey, Passkeys } from "./ports.ts";

const now = "2026-12-29T12:00:00Z";
const lea = { who: { name: "lea", agent: false }, now };
const noa = { who: { name: "noa", agent: false }, now };
const agent = { who: { name: "lea", agent: true }, now };
const ask = { challenge: "abc", passkeys: ["one"] };

function holding(more: Partial<Passkeys> = {}) {
  const { adapters } = tools();
  const asked: NewPasskey[] = [];
  adapters["sign-in"].passkeys = {
    of: async () => [{ addedAt: now }],
    askForNew: async (person) => ({ ...ask, person }),
    add: async (one) => {
      asked.push(one);
      return "added";
    },
    ...more,
  };
  return { adapters, asked };
}

it("shows a person their own passkeys, and when they were added", async () => {
  expect(await passkeysOf(holding().adapters, lea)).toEqual({
    possible: true,
    passkeys: [{ addedAt: now }],
  });
  expect(await passkeysOf(tools().adapters, lea)).toEqual({ possible: false, passkeys: [] });
});

it("adds one for who is there, and passes the proof on", async () => {
  const { adapters, asked } = holding();
  expect(await askForPasskey(adapters, lea)).toEqual({ ...ask, person: "lea" });
  expect(await addPasskey(adapters, { ...lea, made: "new" })).toEqual({ outcome: "added" });
  await addPasskey(adapters, { ...lea, made: "new", proof: "signed" });
  expect(asked).toEqual([
    { person: "lea", now, made: "new" },
    { person: "lea", now, made: "new", proof: "signed" },
  ]);
});

it("lets in nobody without access, and no agent", async () => {
  const { adapters, asked } = holding();
  for (const who of [noa, agent]) {
    expect(await passkeysOf(adapters, who)).toHaveProperty("title");
    expect(await askForPasskey(adapters, who)).toHaveProperty("title");
    expect(await addPasskey(adapters, { ...who, made: "new" })).toMatchObject({
      outcome: "refused",
    });
  }
  expect(asked).toEqual([]);
});

it("says why nothing was added", async () => {
  const answerOf = (added: AddedPasskey) =>
    addPasskey(holding({ add: async () => added }).adapters, { ...lea, made: "new" });
  expect(await answerOf({ ask })).toEqual({ outcome: "confirm", ask });
  for (const added of ["no", "too-many"] as const) {
    expect(await answerOf(added)).toMatchObject({
      outcome: "refused",
      obstacle: { title: "The passkey was not added" },
    });
  }
  const { adapters } = holding({ of: noAnswer, askForNew: noAnswer, add: noAnswer });
  const silent = { title: "The sign-in tool does not answer", silent: true };
  expect(await passkeysOf(adapters, lea)).toMatchObject(silent);
  expect(await askForPasskey(adapters, lea)).toMatchObject(silent);
  expect(await addPasskey(adapters, { ...lea, made: "new" })).toMatchObject({ obstacle: silent });
  expect(await askForPasskey(tools().adapters, lea)).toMatchObject({
    title: "This Atrium has no passkeys",
  });
});
