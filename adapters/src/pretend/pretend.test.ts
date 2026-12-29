import { type MergedChange, type Pressed, ports } from "@atrium/core";
import { expect, it } from "vitest";
import {
  type DeliveryStart,
  keepsTheContractOf,
  keepsTheContractOfChecks,
  keepsTheContractOfCode,
  keepsTheContractOfDelivery,
  keepsTheContractOfSignIn,
  keepsTheContractOfVersions,
  keepsTheContractOfVersionsThatWait,
} from "../contract.ts";
import { versions } from "./example.ts";
import { createPretend, openPretend } from "./index.ts";

const begin = (checks: "pass" | "wait") => (): DeliveryStart => {
  const repository = "code.example.com/lea/storefront";
  const { [repository]: storefront, ...others } = versions;
  if (!storefront) throw new Error("The example has no storefront");
  const belongsTo = { ...storefront.belongsTo, projects: ["garden"] };
  const { adapters, finishChecks, deliver } = createPretend({
    checks,
    versions: { ...others, [repository]: { ...storefront, belongsTo } },
  });
  return {
    adapters,
    repository,
    another: "code.example.com/lea/orders",
    settle: finishChecks,
    deliver,
  };
};

for (const port of ports) {
  keepsTheContractOf(port, createPretend().adapters[port]);
}
keepsTheContractOfCode("pretend", begin("pass"));
keepsTheContractOfCode("pretend, with checks that take time", begin("wait"));
keepsTheContractOfChecks("pretend", begin("wait"));
keepsTheContractOfVersions("pretend", begin("pass"));
keepsTheContractOfVersions("pretend, with checks that take time", begin("wait"));
keepsTheContractOfVersionsThatWait("pretend", begin("wait"));
keepsTheContractOfDelivery("pretend", begin("pass"));
keepsTheContractOfSignIn("pretend", () => {
  const people = { sam: ["makers", "helpers"], lea: [] };
  const { adapters } = createPretend({ people });
  return { signIn: adapters["sign-in"], known: people, unknown: "noa" };
});

it("finishes the checks of a change once", () => {
  const { finishChecks } = createPretend({ checks: "wait" });
  expect(() => finishChecks("1")).toThrow("waits for no check");
});

it("brings a change to life step by step, at the pace it was given", async () => {
  let passed = 0;
  const start = Date.parse("2026-12-29T12:00:00Z");
  const { adapters } = createPretend({ pace: { step: 1000, clock: () => start + passed } });
  const change = {
    id: "1",
    state: "merged",
    at: "2026-12-29T12:00:00Z",
    revision: "2",
  } as MergedChange;
  const states = [];
  for (passed of [0, 1000, 2000]) {
    states.push((await adapters.delivery.progress([change])).get("1"));
  }
  expect(states).toEqual([
    { state: "building" },
    { state: "starting" },
    { state: "works", at: "2026-12-29T12:00:02.000Z" },
  ]);
});

const pressed = { by: "sam", project: "garden" } as Pressed;

it("starts again from the example after many changes, so that no visitor can fill it", async () => {
  const open = openPretend();
  const { revision: start } = await open().adapters.code.read();
  for (let saved = 0; saved < 200; saved += 1) {
    const { code } = open().adapters;
    const { revision: base } = await code.read();
    const edit = { kind: "write", documents: { "projects/garden/project.yaml": {} } } as const;
    expect(await code.save({ base, edit, pressed })).toMatchObject({ id: expect.any(String) });
  }
  const { revision, documents } = await open().adapters.code.read();
  expect(revision).toBe(start);
  expect(documents.has("projects/garden/project.yaml")).toBe(false);
});
