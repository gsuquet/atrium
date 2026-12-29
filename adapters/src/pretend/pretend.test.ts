import { type MergedChange, ports } from "@atrium/core";
import { expect, it } from "vitest";
import {
  type DeliveryStart,
  keepsTheContractOf,
  keepsTheContractOfChecks,
  keepsTheContractOfCode,
  keepsTheContractOfDelivery,
  keepsTheContractOfVersions,
  keepsTheContractOfVersionsThatWait,
} from "../contract.ts";
import { createPretend } from "./index.ts";

const begin = (checks: "pass" | "wait") => (): DeliveryStart => {
  const { adapters, finishChecks, deliver } = createPretend({ checks });
  return {
    adapters,
    repository: "code.example.com/lea/storefront",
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
