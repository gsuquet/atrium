import { generateKeyPairSync, webcrypto } from "node:crypto";
import { describe, expect, it } from "vitest";
import { type KeptKeys, keysOf } from "./app.ts";
import { exampleGitHub, type GitHubStart } from "./example-github.test-support.ts";
import { createGitHub, type Told } from "./index.ts";

const repository = "example/projects";
const { publicKey: spki, privateKey: secret } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const publicKey = (await webcrypto.subtle.importKey(
  "spki",
  spki.export({ type: "spki", format: "der" }),
  { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
  false,
  ["verify"],
)) as CryptoKey;
const asGitHubGivesIt = String(secret.export({ type: "pkcs1", format: "pem" }));
const asOthersDo = String(secret.export({ type: "pkcs8", format: "pem" }));
const app = { id: "Iv23example", installation: "42" };

function start({
  privateKey = asGitHubGivesIt,
  installation = "42",
  ...rules
}: GitHubStart & { privateKey?: string; installation?: string } = {}) {
  const github = exampleGitHub({ app: { ...app, publicKey }, checks: ["files"], ...rules });
  const kept: KeptKeys = new Map();
  const told: Told[] = [];
  const shared = {
    repository,
    fetch: github.fetch,
    tell: (one: Told) => void told.push(one),
    now: github.time,
  };
  const { fetch, tell, now } = shared;
  const keys = () => keysOf({ app: { ...app, installation, privateKey }, kept, fetch, tell, now });
  const keyFor = (may: "read" | "write") => keys()(may, repository);
  const keyToAll = () => keys()("read");
  const codeFor = (may: "read" | "write") =>
    createGitHub({
      ...shared,
      token: keyFor("read"),
      tokenToWrite: keyFor(may),
      alone: true,
      pause: async () => {},
    }).code;
  return { github, told, keyFor, keyToAll, codeFor };
}

const garden = {
  edit: { kind: "write" as const, documents: { "projects/garden/project.yaml": { owner: "lea" } } },
  pressed: {
    path: "project",
    answers: {},
    by: "lea",
    at: "2026-12-29T12:00:00Z",
    project: "garden",
    things: [],
    summary: "Start a project called garden",
    steps: ["One", "Two"] as const,
    done: { title: "Done", rows: [] },
    stays: "Nothing changed",
    undo: { never: "It is new" },
  },
};

describe("The key of the App", () => {
  it.each([
    ["as GitHub gives it", asGitHubGivesIt],
    ["in the other form", asOthersDo],
    ["on one line", asGitHubGivesIt.replaceAll("\n", "\\n")],
  ])("reads its private key %s", async (_, privateKey) => {
    const { keyFor } = start({ privateKey });
    expect(await keyFor("read")()).toBe("key-of-atrium-1");
  });

  it("opens one repository, and only what the work needs", async () => {
    const { github, keyFor } = start();
    await keyFor("read")();
    await keyFor("write")();
    const only = { checks: "read", statuses: "read" };
    expect(github.keysGiven).toMatchObject([
      {
        repositories: ["projects"],
        permissions: { ...only, contents: "read", pull_requests: "read" },
      },
      {
        repositories: ["projects"],
        permissions: { ...only, contents: "write", pull_requests: "write" },
      },
    ]);
  });

  it("to read the repositories of components opens all that the App was given", async () => {
    const { github, keyFor, keyToAll } = start();
    await keyFor("read")();
    expect(await keyToAll()()).toBe("key-of-atrium-2");
    expect(await keyToAll()()).toBe("key-of-atrium-2");
    expect(github.keysGiven[1]).toEqual({
      token: "key-of-atrium-2",
      permissions: {
        checks: "read",
        contents: "read",
        deployments: "read",
        pull_requests: "read",
        statuses: "read",
      },
    });
  });

  it("to write is new for each change, and to read is kept ten minutes", async () => {
    const { github, keyFor } = start();
    expect(await keyFor("read")()).toBe("key-of-atrium-1");
    expect(await keyFor("read")()).toBe("key-of-atrium-1");
    const write = keyFor("write");
    expect([await write(), await write()]).toEqual(["key-of-atrium-2", "key-of-atrium-2"]);
    expect(await keyFor("write")()).toBe("key-of-atrium-3");
    expect(await keyFor("read")()).toBe("key-of-atrium-1");
    github.wait(600_001);
    expect(await keyFor("read")()).toBe("key-of-atrium-4");
  });

  it("writes one change, which says who pressed", async () => {
    const { github, codeFor } = start();
    const code = codeFor("write");
    const { revision: base } = await code.read();
    expect(await code.save({ ...garden, base })).toEqual({ id: "1" });
    expect(github.head()?.message).toBe("Start");
    github.finishChecks("1");
    expect(github.head()?.message).toContain('"by":"lea"');
    expect(github.pulls[0]?.body).toContain("Pressed in Atrium by lea");
  });

  it("to read cannot write", async () => {
    const { github, codeFor } = start();
    const code = codeFor("read");
    const { revision: base } = await code.read();
    expect(await code.save({ ...garden, base })).toBe("refused");
    expect(github.pulls).toEqual([]);
  });

  it("says why there is none, and never tells the private key", async () => {
    const broken = asGitHubGivesIt.replace(/\n[^-]+\n/, "\nc2VjcmV0\n");
    const notAKey = start({ privateKey: broken });
    await expect(notAKey.keyFor("read")()).rejects.toThrow("cannot be read");
    expect(JSON.stringify(notAKey.told)).not.toContain("c2VjcmV0");
    const removed = start({ installation: "43" });
    await expect(removed.keyFor("read")()).rejects.toThrow("gave the App no key: 404");
    expect(removed.told).toMatchObject([{ doing: "key", fault: expect.stringContaining("404") }]);
  });
});

it.each([
  ["no check is required", { checks: [] }],
  ["the rules are hidden", { hides: "rules" }],
  ["changes made side by side could both go in", { upToDate: false }],
  [
    "only a rule without checks asks for the newest state",
    { upToDate: false, strictWithoutChecks: true },
  ],
  ["GitHub may not merge by itself", { mergesItself: false }],
] satisfies [string, GitHubStart][])(
  "writes nothing with its own key when %s",
  async (_, rules) => {
    const { github, codeFor } = start(rules);
    const code = codeFor("write");
    expect(await code.works()).toBe(false);
    const { revision: base } = await code.read();
    await expect(code.save({ ...garden, base })).rejects.toThrow("example/projects");
    expect(github.pulls).toEqual([]);
    expect(github.keysGiven).toHaveLength(1);
  },
);

it("merges only the commit that it wrote", async () => {
  const { github, codeFor } = start();
  const code = codeFor("write");
  const { revision: base } = await code.read();
  github.beforeNext("createPullRequest", () => {
    github.push({ "projects/garden/project.yaml": "owner: kim" }, "Kim", github.branches().at(-1));
  });
  await expect(code.save({ ...garden, base })).rejects.toThrow();
  expect(github.pulls).toMatchObject([{ state: "CLOSED", mergesItself: false }]);
  expect(github.head()?.message).toBe("Start");
});

it("knows only the changes that the App itself proposed", async () => {
  const { github, codeFor } = start();
  const code = codeFor("write");
  const { revision: base } = await code.read();
  await code.save({ ...garden, base });
  github.finishChecks("1");
  github.branch("atrium/by-hand");
  github.push({}, github.head()?.message, "atrium/by-hand");
  github.propose({ branch: "atrium/by-hand" });
  const listed = await code.changes({ by: "lea", projects: [], repositories: [], last: 50 });
  expect(listed.map(({ id }) => id)).toEqual(["1"]);
  expect(await code.change("1")).toBeDefined();
  expect(await code.change("2")).toBeUndefined();
});

it("writes only the files that describe the platform and its projects", async () => {
  const { github, codeFor } = start();
  const code = codeFor("write");
  const { revision: base } = await code.read();
  for (const path of [
    ".github/workflows/ci.yml",
    "clusters/home/shop/namespace.yaml",
    "projects/../platform.yaml",
    "projects/garden/ci.yaml",
    "projects/garden/components/deep/er.yaml",
    "people/lea.yml",
    "types/components/web-app.yaml",
    "types/resources/database.yaml",
    "projects/garden/releases/web.yaml",
    "README.md",
  ]) {
    const documents = { "projects/garden/project.yaml": {}, [path]: {} };
    expect(await code.save({ ...garden, base, edit: { kind: "write", documents } })).toBe(
      "refused",
    );
  }
  expect(github.asked).toEqual([]);
  expect(github.keysGiven).toHaveLength(1);
});
