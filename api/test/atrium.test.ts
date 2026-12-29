import { expect, it } from "vitest";
import {
  exampleGitHub,
  type GitHubStart,
} from "../../adapters/src/github/example-github.test-support.ts";
import { timeCommit } from "../../checks/timed-commit.ts";
import { createAtrium } from "../src/atrium.ts";

const key = "key-of-sam";
const files = {
  "platform.yaml": `domains: [example.com]
first: cheapest
limits: { projects: 5, cost: 25 }
retired-days: 30
places:
  cloudflare: { name: Cloudflare, previews: true, backups: true, offers: { web-app: 0 } }
`,
  "people/sam.yaml": "runs-platform: true\n",
};
const answers = { name: "garden", audience: "me", need: "nothing", home: "no" };

function start(setting: GitHubStart = {}) {
  const github = exampleGitHub({ files, ...setting });
  const lines: string[] = [];
  const atrium = createAtrium(
    { repository: "example/projects", fetch: github.fetch },
    (line) => void lines.push(line),
  );
  const ask = (address: string, body?: object, authorization = `Bearer ${key}`) =>
    atrium(
      new Request(`https://atrium.example/api/v1/${address}`, {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          ...(authorization ? { Authorization: authorization } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
    );
  const press = async () => {
    const prepared = await ask("paths/project/prepare", { answers });
    const { seen } = (await prepared.json()) as { seen: string };
    return ask("paths/project/press", { answers, seen });
  };
  const askAt = (path: string, init: RequestInit) =>
    atrium(new Request(`https://atrium.example${path}`, init));
  return { github, lines, ask, askAt, press };
}

it("makes one commit in the name of who asks, and times each part of it", async () => {
  const { github, press, ask } = start();
  const answer = await press();
  expect(await answer.json()).toEqual({ outcome: "saved", run: "1" });
  expect(github.file("projects/garden/project.yaml")).toContain("owner: sam\n");
  expect(answer.headers.get("Server-Timing")).toMatch(
    /^sign-in;dur=\d+, read;dur=\d+, propose;dur=\d+, merge;dur=\d+$/,
  );
  expect(await (await ask("changes/1")).json()).toMatchObject({
    by: "sam",
    state: "running",
    noReport: true,
  });
});

it("writes down what it asked GitHub, and never the key", async () => {
  const { lines, press } = start({ people: { [key]: { login: "sam", rights: "read" } } });
  await press();
  expect(JSON.parse(lines.at(-1) ?? "")).toMatchObject({
    method: "POST",
    path: "/api/v1/paths/project/press",
    status: 200,
    told: [
      { doing: "sign in" },
      { doing: "read" },
      { doing: "propose", fault: expect.stringContaining("Resource") },
    ],
  });
  expect(lines.join()).not.toContain(key);
});

it("shows the pretend projects without a key, and does not ask GitHub", async () => {
  const { lines, ask } = start();
  const answer = await ask("me", undefined, "");
  expect(answer.status).toBe(200);
  expect(answer.headers.get("Server-Timing")).toBeNull();
  expect(lines).toEqual([]);
});

it.each(["Bearer another-key", "Bearer", "Basic c2FtOmtleQ=="])(
  "does not let %s in",
  async (authorization) => {
    expect((await start().ask("me", undefined, authorization)).status).toBe(401);
  },
);

it("says which tools are real", async () => {
  const { ports } = (await (await start().ask("status")).json()) as { ports: object[] };
  expect(ports).toContainEqual({ port: "code", tool: "GitHub", works: true });
  expect(ports).toContainEqual({ port: "delivery", tool: "none yet", works: false });
});

it("is timed from outside, with one real commit", async () => {
  const { github, askAt } = start();
  const { run, parts, milliseconds } = await timeCommit({ ask: askAt, key, name: "garden" });
  expect(run).toBe("1");
  expect(github.file("projects/garden/project.yaml")).toBeDefined();
  expect(parts.map(({ part }) => part)).toEqual(["sign-in", "read", "propose", "merge"]);
  expect(milliseconds).toBeGreaterThanOrEqual(0);
});

it("says why there is nothing to time", async () => {
  const { askAt } = start({ files: {} });
  const time = (token: string) => timeCommit({ ask: askAt, key: token, name: "garden" });
  await expect(time(key)).rejects.toThrow("platform.yaml has a mistake");
  await expect(time("another-key")).rejects.toThrow("401");
});
