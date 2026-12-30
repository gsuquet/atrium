import { describe, expect, it } from "vitest";
import { keepsTheContractOf, keepsTheContractOfSignIn } from "../contract.ts";
import { audience, exampleAccess, team } from "./example-access.test-support.ts";
import { createAccess, type KeptCertificates } from "./index.ts";

let clock = Date.parse("2026-12-29T12:00:00Z");
const now = () => clock;
const people = { "lea@example.com": "lea", "Sam@Example.com": "sam", "kim@example.com": "kim" };

async function start() {
  const access = await exampleAccess(now);
  const kept: KeptCertificates = new Map();
  const { visitor } = createAccess({ team, audience, people, kept, fetch: access.fetch, now });
  return { access, visitor };
}

const { access: shared, visitor } = await start();
const groups = ["makers", "helpers"];
const signedIn = await visitor(await shared.sign({ custom: { groups } }));
if (!signedIn) throw new Error("Nobody is signed in");
const signIn = { ...signedIn.signIn, confirms: async () => "no" as const };
keepsTheContractOf("sign-in", signIn);
keepsTheContractOfSignIn("Cloudflare Access", () => ({
  signIn,
  known: { lea: groups },
  unknown: "sam",
}));

describe("Who Cloudflare Access lets in", () => {
  it("is called by the name that the platform gave to the e-mail address", async () => {
    expect(signedIn.name).toBe("lea");
    const sam = await visitor(await shared.sign({ email: "sam@example.com" }));
    expect(sam?.name).toBe("sam");
    expect(await sam?.signIn.groupsOf("sam")).toEqual([]);
  });

  it("has no access without such a name, whatever address they have", async () => {
    for (const email of ["lea@example.org", "lea", "constructor", "\u212aim@example.com"]) {
      const found = await visitor(await shared.sign({ email }));
      expect(found?.name).toBe(email);
      expect(await found?.signIn.groupsOf(email)).toBeUndefined();
      expect(await found?.signIn.groupsOf("lea")).toBeUndefined();
    }
  });

  it("reads only groups that are texts", async () => {
    for (const custom of [null, {}, { groups: "makers" }, { groups: [1, null] }]) {
      const found = await visitor(await shared.sign({ custom }));
      expect(await found?.signIn.groupsOf("lea")).toEqual([]);
    }
  });

  const seconds = now() / 1000;
  const wrong: [string, object, object?][] = [
    ["for another application", { aud: ["another"] }],
    ["for no application", { aud: undefined }],
    ["of another team", { iss: "https://other.cloudflareaccess.com" }],
    ["that ended", { exp: seconds }],
    ["that never ends", { exp: undefined }],
    ["that did not begin", { nbf: seconds + 600 }],
    ["for the whole team", { type: "org" }],
    ["of a program", { email: undefined, common_name: "a program", sub: "" }],
    ["that is not signed", {}, { alg: "none" }],
    ["signed another way", {}, { alg: "HS256" }],
    ["with an unknown key", {}, { kid: "two" }],
    ["without the name of its key", {}, { kid: undefined }],
  ];
  it.each(wrong)("shows no pass %s", async (_, claims, head) => {
    expect(await visitor(await shared.sign(claims, head))).toBeUndefined();
  });

  it("shows no pass that says nothing", async () => {
    const [head] = (await shared.sign()).split(".");
    for (const body of ["null", "1", "[]"]) {
      expect(await visitor(`${head}.${btoa(body).replaceAll("=", "")}.YQ`)).toBeUndefined();
    }
  });

  it("shows a pass that nobody changed", async () => {
    const good = await shared.sign();
    const [head = "", body = "", signature = ""] = good.split(".");
    const other = (await shared.sign({ email: "sam@example.com" })).split(".")[1];
    const forged = await (await exampleAccess(now)).sign();
    for (const token of [
      `${head}.${other}.${signature}`,
      `${head}.${body}.`,
      `${head}.${body}`,
      `${good}.more`,
      forged,
      "",
      "a.b.c",
    ]) {
      expect(await visitor(token)).toBeUndefined();
    }
  });
});

describe("The keys of Cloudflare Access", () => {
  it("are read once, and again when a new one comes", async () => {
    const { access, visitor: enter } = await start();
    await enter(await access.sign());
    await enter(await access.sign());
    expect(access.reads()).toBe(1);
    await access.rotate("two");
    expect(await enter(await access.sign())).toBeUndefined();
    expect(access.reads()).toBe(1);
    clock += 61_000;
    expect((await enter(await access.sign()))?.name).toBe("lea");
    expect(access.reads()).toBe(2);
  });

  it("are read again after an hour, so that an old one stops", async () => {
    const { access, visitor: enter } = await start();
    const old = await access.sign({ exp: now() / 1000 + 9000 });
    await enter(old);
    await access.rotate("two");
    clock += 3_601_000;
    expect(await enter(old)).toBeUndefined();
  });

  it("let nobody in while they cannot be read", async () => {
    const { access, visitor: enter } = await start();
    const token = await access.sign();
    access.goAway();
    await expect(enter(token)).rejects.toThrow();
  });
});
