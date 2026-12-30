import { expect, it } from "vitest";
import { timeCommit } from "../../checks/timed-commit.ts";
import { files, key, start } from "./example-atrium.test-support.ts";

it("makes one commit in the name of who asks, and times each part of it", async () => {
  const { github, press, ask } = start();
  const answer = await press();
  expect(await answer.json()).toEqual({ outcome: "saved", run: "1" });
  expect(github.file("projects/garden/project.yaml")).toMatch(
    /^apiVersion: platform\.gsuquet\.com\/v1alpha1\nkind: Project\nmetadata:\n {2}name: garden\nspec:\n {2}owner: sam\n/,
  );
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

it("lets nobody in who may not write to the repository, whatever the pretend tools say", async () => {
  const { ask } = start({
    people: { [key]: { login: "sam", rights: "merge", permission: "READ" } },
  });
  const answer = await ask("me");
  expect(answer.status).toBe(409);
  expect(await answer.json()).toMatchObject({ obstacle: { title: "sam has no access yet" } });
});

it("lets in who may write to the repository, without a file and without a group", async () => {
  const { ask } = start({ people: { [key]: { login: "kim", rights: "merge" } } });
  const kim = { name: "kim", runsPlatform: false, groups: [] };
  expect(await (await ask("me")).json()).toMatchObject(kim);
});

it("shows the pretend projects without a key, and does not ask GitHub", async () => {
  const { lines, ask } = start();
  const answer = await ask("me", undefined, "");
  expect(answer.status).toBe(200);
  expect(answer.headers.get("Server-Timing")).toBeNull();
  expect(lines).toEqual([]);
});

it.each([`Bearer ${"another-key".repeat(9)}`, `Bearer ${key}!`, "Bearer", "Basic c2FtOmtleQ=="])(
  "does not let %s in",
  async (authorization) => {
    const { ask, lines } = start();
    expect((await ask("me", undefined, authorization)).status).toBe(401);
    expect(lines).toEqual([]);
  },
);

it("says which version answers, with a key and without", async () => {
  const { ask } = start();
  for (const authorization of [undefined, ""]) {
    const answer = await ask("status", undefined, authorization);
    expect(answer.headers.get("Atrium-Version")).toBe("version-1");
  }
});

it("says that GitHub does not answer when nobody can sign in", async () => {
  const { github, lines, ask } = start();
  github.goAway();
  const answer = await ask("status");
  expect(answer.status).toBe(503);
  expect(await answer.json()).toMatchObject({
    obstacle: { title: "GitHub does not answer", silent: true },
  });
  expect(answer.headers.get("Cache-Control")).toBe("no-store");
  expect(lines.at(-1)).toContain("lost");
});

it("does not let a key in that GitHub does not know", async () => {
  expect((await start({ people: {} }).ask("me")).status).toBe(401);
});

it("writes down a short line, however long the address is", async () => {
  const { lines, ask } = start();
  await ask("x".repeat(8000));
  expect(lines.at(-1)?.length).toBeLessThan(1000);
});

it("does not read more than an answer can hold", async () => {
  const { askAt } = start();
  const text = JSON.stringify({ answers: { name: "x".repeat(70_000) } });
  const stream = new Response(text).body;
  for (const body of [text, stream]) {
    const answer = await askAt("/api/v1/paths/project/prepare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      ...(body === stream ? { duplex: "half" } : {}),
    });
    expect(answer.status).toBe(413);
    expect(await answer.json()).toEqual({ error: "Send less" });
  }
});

it("writes down why it proposed nothing", async () => {
  const { lines, press } = start({ checks: ["types"], mergesItself: false });
  await press();
  expect(lines.at(-1)).toContain("example/projects must merge by itself");
});

it("says which tools are real", async () => {
  const { ports } = (await (await start().ask("status")).json()) as { ports: object[] };
  expect(ports).toContainEqual({ port: "code", tool: "GitHub", works: true });
  expect(ports).toContainEqual({ port: "delivery", tool: "none yet", works: false });
});

it("is timed from outside, with one real commit", async () => {
  const { github, askAt } = start();
  const { run, first, parts, milliseconds } = await timeCommit({ ask: askAt, key, name: "garden" });
  expect(run).toBe("1");
  expect(github.file("projects/garden/project.yaml")).toBeDefined();
  expect(parts.map(({ part }) => part)).toEqual(["sign-in", "read", "propose", "merge"]);
  expect(first).toBeGreaterThanOrEqual(0);
  expect(milliseconds).toBeGreaterThanOrEqual(0);
});

it("says why there is nothing to time", async () => {
  const { askAt } = start({ files: { "people/sam.yaml": files["people/sam.yaml"] ?? "" } });
  const time = (token: string) => timeCommit({ ask: askAt, key: token, name: "garden" });
  await expect(time(key)).rejects.toThrow("platform.yaml has a mistake");
  await expect(time("another-key")).rejects.toThrow("401");
  const lost = start();
  const withoutKey = (path: string, { method = "POST", body = null }: RequestInit) =>
    lost.askAt(path, { method, body, headers: { "Content-Type": "application/json" } });
  await expect(timeCommit({ ask: withoutKey, key, name: "garden" })).rejects.toThrow("pretend");
});
