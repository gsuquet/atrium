import { pretend } from "@atrium/adapters/pretend";
import { ports } from "@atrium/core";
import { expect, it } from "vitest";
import { createApp } from "../src/app.ts";

it("tells the status of every port", async () => {
  const answer = await createApp(pretend).request("/api/v1/status");
  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual({
    ports: ports.map((port) => ({ port, tool: "pretend", works: true })),
  });
});

it("does not know an address outside its version", async () => {
  const answer = await createApp(pretend).request("/api/status");
  expect(answer.status).toBe(404);
});
