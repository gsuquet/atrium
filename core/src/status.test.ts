import { expect, it } from "vitest";
import { documents } from "./example.test-support.ts";
import { noAnswer, tools } from "./example-tools.test-support.ts";
import { type Adapter, type Adapters, type Code, ports, status } from "./index.ts";

const working: Adapter = { tool: "a tool", works: async () => true };
const { code: held, delivery, "sign-in": signIn } = tools().adapters;
const everyPort: Adapters = {
  code: { ...held, ...working },
  runtime: working,
  delivery: { ...delivery, ...working },
  "sign-in": { ...signIn, ...working },
  secrets: working,
  signals: working,
  cost: working,
};

const as = (name: string) => ({ who: { name, agent: false }, now: "2026-12-29T12:00:00Z" });
const lea = as("lea");

it("says which tool is behind each port, in the order of the ports", async () => {
  expect(await status(everyPort, lea)).toEqual(
    ports.map((port) => ({ port, tool: "a tool", works: true })),
  );
});

it("says that a port does not work when its tool says so", async () => {
  const cost: Adapter = { tool: "a tool", works: async () => false };
  expect(await status({ ...everyPort, cost }, lea)).toContainEqual({
    port: "cost",
    tool: "a tool",
    works: false,
  });
});

it("says that a port does not work when its tool does not answer, and still tells the others", async () => {
  const code: Code = {
    ...held,
    tool: "a tool",
    works: async () => {
      throw new Error("no answer");
    },
  };
  const answer = await status({ ...everyPort, code }, lea);
  if (!Array.isArray(answer)) throw new Error(answer.title);
  expect(answer).toContainEqual({ port: "code", tool: "a tool", works: false });
  expect(answer.filter(({ works }) => works)).toHaveLength(ports.length - 1);
});

it("tells nothing of the tools to who has no access", async () => {
  expect(await status(everyPort, as("noa"))).toMatchObject({ title: "noa has no access yet" });
  const silent = { ...everyPort, code: { ...held, read: noAnswer } };
  expect(await status(silent, lea)).toMatchObject({ title: "The code tool does not answer" });
});

it("still answers when the platform has a mistake", async () => {
  const { code } = tools({ documents: documents({ "platform.yaml": "none" }) }).adapters;
  expect(await status({ ...everyPort, code }, lea)).toHaveLength(ports.length);
});
