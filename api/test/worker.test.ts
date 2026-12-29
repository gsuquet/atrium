import { expect, it } from "vitest";
import worker from "../src/worker.ts";

it("answers the API from the Worker", async () => {
  const answer = await worker.fetch(new Request("https://atrium.example/api/v1/status"));
  expect(answer.status).toBe(200);
});
