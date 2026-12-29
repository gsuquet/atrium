import { expect, it } from "vitest";
import worker from "../src/worker.ts";

const status = (headers = {}) => new Request("https://atrium.example/api/v1/status", { headers });

it("answers the API from the Worker", async () => {
  const answer = await worker.fetch(status(), {});
  expect(answer.status).toBe(200);
});

it("takes no key when it knows no repository", async () => {
  const answer = await worker.fetch(status({ Authorization: "Bearer key-of-sam" }), {});
  expect(answer.status).toBe(401);
});
