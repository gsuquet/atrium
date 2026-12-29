import { expect, it } from "vitest";
import { type Adapter, type Adapters, ports, status } from "./index.ts";

const working: Adapter = { tool: "a tool", works: async () => true };
const everyPort = Object.fromEntries(ports.map((port) => [port, working])) as Adapters;

it("says which tool is behind each port, in the order of the ports", async () => {
  expect(await status(everyPort)).toEqual(
    ports.map((port) => ({ port, tool: "a tool", works: true })),
  );
});

it("says that a port does not work when its tool says so", async () => {
  const cost: Adapter = { tool: "a tool", works: async () => false };
  expect(await status({ ...everyPort, cost })).toContainEqual({
    port: "cost",
    tool: "a tool",
    works: false,
  });
});

it("says that a port does not work when its tool does not answer, and still tells the others", async () => {
  const code: Adapter = {
    tool: "a tool",
    works: async () => {
      throw new Error("no answer");
    },
  };
  const answer = await status({ ...everyPort, code });
  expect(answer).toContainEqual({ port: "code", tool: "a tool", works: false });
  expect(answer.filter(({ works }) => works)).toHaveLength(ports.length - 1);
});
