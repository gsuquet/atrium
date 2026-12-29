import { ports } from "@atrium/core";
import { expect, it } from "vitest";
import {
  keepsTheContractOf,
  keepsTheContractOfCode,
  keepsTheContractOfDelivery,
  pressed,
} from "../contract.ts";
import { createPretend, pretend } from "./index.ts";

const start = () => ({
  adapters: createPretend().adapters,
  repository: "code.example.com/lea/storefront",
});

for (const port of ports) {
  keepsTheContractOf(port, pretend[port]);
}
keepsTheContractOfCode("pretend", start);
keepsTheContractOfDelivery("pretend", start);

const proposal = {
  edit: { kind: "write", documents: { "people/kim.yaml": {} } },
  base: "1",
  pressed,
} as const;

it("changes nothing until its checks finish", async () => {
  const { adapters, finishChecks } = createPretend({ checks: "wait" });
  const has = async () => (await adapters.code.read()).documents.has("people/kim.yaml");
  expect(await adapters.code.save(proposal)).toEqual({ id: "1" });
  expect(await adapters.code.change("1")).toMatchObject({ state: "checking" });
  expect(await has()).toBe(false);
  finishChecks("1");
  expect(await adapters.code.change("1")).toMatchObject({ state: "merged" });
  expect(await has()).toBe(true);
});

it("stops a change when a check fails, or when another one was merged first", async () => {
  const { adapters, finishChecks } = createPretend({ checks: "wait" });
  for (let change = 0; change < 3; change += 1) await adapters.code.save(proposal);
  finishChecks("1", "types");
  finishChecks("2");
  finishChecks("3");
  expect(await adapters.code.changes()).toMatchObject([
    { id: "3", state: "stopped", because: "moved" },
    { id: "2", state: "merged" },
    { id: "1", state: "stopped", because: "check", check: "types" },
  ]);
  expect(() => finishChecks("2")).toThrow("waits for no check");
});
