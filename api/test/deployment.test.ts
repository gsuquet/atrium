import { describe, expect, it } from "vitest";
import { deploymentIn, whyNotLive } from "../../checks/deployment.ts";
import { start } from "./example-atrium.test-support.ts";

const line = (fields: object) => JSON.stringify(fields);
const deployed = { type: "deploy", version_id: "version-1" };
const session = line({ type: "wrangler-session", version: 1 });

describe("What Wrangler reports", () => {
  it("names the version and its address on workers.dev", () => {
    const targets = ["https://atrium.example.com", "https://atrium.sam.workers.dev"];
    expect(deploymentIn(`${session}\n${line({ ...deployed, targets })}\n`)).toEqual({
      address: "https://atrium.sam.workers.dev",
      version: "version-1",
    });
  });

  it.each([
    ["no deployment", session],
    ["no address", line({ ...deployed, targets: [] })],
    ["no version", line({ type: "deploy", targets: ["https://atrium.sam.workers.dev"] })],
  ])("does not pass with %s", (_, report) => {
    expect(() => deploymentIn(report)).toThrow("Wrangler");
  });
});

describe("The look at a new version", () => {
  const page = () => new Response("<!doctype html>");
  const look = (answers: (path: string, turn: number) => Response | Promise<Response>) => {
    let turn = 0;
    return whyNotLive({
      ask: async (path) => {
        turn += 1;
        return answers(path, turn);
      },
      version: "version-1",
      pause: async () => {},
      tries: 5,
    });
  };

  it("is content when Atrium and its website answer", async () => {
    const { askAt } = start();
    expect(await look((path) => (path === "/" ? page() : askAt(path)))).toBeUndefined();
  });

  it("waits until the new version answers instead of the old one", async () => {
    const { askAt } = start();
    const old = () => new Response("{}", { headers: { "Atrium-Version": "version-0" } });
    expect(
      await look((path, turn) => (turn < 4 ? old() : path === "/" ? page() : askAt(path))),
    ).toBeUndefined();
    expect(await look(old)).toContain("version-0");
  });

  it("says what is wrong when the API or the website does not answer", async () => {
    const { askAt } = start();
    expect(await look(() => new Response("", { status: 500 }))).toContain("500");
    expect(await look(() => Promise.reject(new Error("No such host")))).toContain("No such host");
    expect(
      await look((path) => (path === "/" ? new Response("", { status: 404 }) : askAt(path))),
    ).toContain("/ answered 404");
  });
});
