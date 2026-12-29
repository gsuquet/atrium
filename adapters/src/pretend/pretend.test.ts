import { ports } from "@atrium/core";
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
import { createPretend, pretend } from "./index.ts";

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
  keepsTheContractOf(port, pretend[port]);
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
