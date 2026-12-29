import { afterEach, expect, it, vi } from "vitest";
import {
  answers,
  exampleGitHub,
  files,
  key,
  people,
  repository,
  send,
} from "./example-atrium.test-support.ts";

async function freshWorker() {
  vi.resetModules();
  return (await import("../src/worker.ts")).default;
}

afterEach(() => vi.unstubAllGlobals());

it("answers the API from the Worker, and says which version it is", async () => {
  const worker = await freshWorker();
  const answer = await worker.fetch(send("status", undefined, ""), { VERSION: { id: "one" } });
  expect(answer.status).toBe(200);
  expect(answer.headers.get("Atrium-Version")).toBe("one");
});

it("answers in a preview, where nothing is set", async () => {
  const answer = await (await freshWorker()).fetch(send("status", undefined, ""), {});
  expect(answer.status).toBe(200);
  expect(answer.headers.get("Atrium-Version")).toBeNull();
});

it("takes the settings of each request, because Cloudflare may keep a Worker awake", async () => {
  const worker = await freshWorker();
  const versionWith = async (id: string) =>
    (await worker.fetch(send("status", undefined, ""), { VERSION: { id } })).headers.get(
      "Atrium-Version",
    );
  expect([await versionWith("one"), await versionWith("two")]).toEqual(["one", "two"]);
});

it("keeps what a visitor started until the next request", async () => {
  const worker = await freshWorker();
  const ask = async (address: string, body?: object) =>
    (await worker.fetch(send(address, body, ""), {})).json();
  const { seen } = (await ask("paths/project/prepare", { answers })) as { seen: string };
  await ask("paths/project/press", { answers, seen });
  expect(JSON.stringify(await ask("projects"))).toContain("garden");
});

it("takes no key when it knows no repository", async () => {
  expect((await (await freshWorker()).fetch(send("status"), {})).status).toBe(401);
});

it("reads the repository that the settings name, with the key of who asks", async () => {
  const github = exampleGitHub({ files, people });
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push(`${new Headers(init.headers).get("Authorization")} ${init.body}`);
    return github.fetch(url, init);
  });
  const worker = await freshWorker();
  const answer = await worker.fetch(send("me"), { GITHUB_REPOSITORY: repository });
  expect(answer.status).toBe(200);
  expect(asked.every((one) => one.startsWith(`Bearer ${key} `))).toBe(true);
  expect(asked.at(-1)).toContain('"owner":"example","name":"projects"');
});
