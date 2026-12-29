import { createPretend } from "@atrium/adapters/pretend";
import { ports } from "@atrium/core";
import { Hono } from "hono";
import { expect, it } from "vitest";
import { createApp } from "../src/app.ts";

function atrium(name = "lea", agent = false) {
  const { adapters } = createPretend();
  return createApp(() => ({ adapters, who: { name, agent } }));
}

const post = (body: unknown, type = "application/json") => ({
  method: "POST",
  headers: { "Content-Type": type },
  body: typeof body === "string" ? body : JSON.stringify(body),
});

it("tells the status of every port", async () => {
  const answer = await atrium().request("/api/v1/status");
  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual({
    ports: ports.map((port) => ({ port, tool: "pretend", works: true })),
  });
});

it("does not know an address outside its version", async () => {
  expect((await atrium().request("/api/status")).status).toBe(404);
});

it("tells the tools to nobody without access", async () => {
  const answer = await atrium("noa").request("/api/v1/status");
  expect(answer.status).toBe(409);
  expect(await answer.text()).not.toContain("pretend");
});

it("answers an unknown address of the API itself, not with a page", async () => {
  const app = new Hono().route("/", atrium()).get("*", (c) => c.html("<p>A page</p>"));
  for (const address of ["/api/v1/nothing", "/api/v1/paths/project/press", "/api"]) {
    const answer = await app.request(address);
    expect([address, answer.status]).toEqual([address, 404]);
    expect(await answer.json()).toEqual({ error: "No such address" });
  }
  expect((await app.request("/projects")).status).toBe(200);
});

it("answers nobody who is not signed in", async () => {
  const app = createApp(() => undefined);
  for (const address of ["status", "me", "projects", "changes"]) {
    expect((await app.request(`/api/v1/${address}`)).status).toBe(401);
  }
  expect((await app.request("/api/v1/paths/project/press", post({}))).status).toBe(401);
});

it("reads what the person may see, and lets nobody keep a copy", async () => {
  const app = atrium();
  const read = async (address: string) => {
    const answer = await app.request(`/api/v1/${address}`);
    expect([address, answer.status]).toEqual([address, 200]);
    expect(answer.headers.get("Cache-Control")).toBe("no-store");
    return answer.json();
  };
  expect(await read("me")).toMatchObject({ name: "lea", cost: 12 });
  expect(await read("projects")).toMatchObject({ projects: [{ name: "blog" }, { name: "shop" }] });
  expect(await read("paths")).toContainEqual(expect.objectContaining({ id: "project" }));
  expect(await read("changes")).toEqual([]);
  expect(await read("notices")).toEqual({ lines: [], count: 0 });
});

it("gives what stands in the way when the core has nothing to show", async () => {
  const answer = await atrium().request("/api/v1/platform");
  expect(answer.status).toBe(409);
  expect(await answer.json()).toEqual({
    obstacle: expect.objectContaining({ title: "You do not run the platform" }),
  });
});

it("prepares, presses and follows a change", async () => {
  const app = atrium();
  const answers = { name: "garden" };
  const preparation = await (
    await app.request("/api/v1/paths/project/prepare", post({ answers }))
  ).json();
  expect(preparation).toMatchObject({ state: "ready" });
  const pressed = await (
    await app.request("/api/v1/paths/project/press", post({ answers, seen: preparation.seen }))
  ).json();
  expect(pressed).toEqual({ outcome: "saved", run: expect.any(String) });
  const change = await app.request(`/api/v1/changes/${pressed.run}`);
  expect(await change.json()).toMatchObject({ state: "done", by: "lea" });
  expect((await app.request("/api/v1/changes/another")).status).toBe(404);
  const muted = await app.request("/api/v1/notices?muted=garden");
  expect(await muted.json()).toEqual({ lines: [], count: 0 });
});

it("passes the typed name on, and refuses without it", async () => {
  const app = atrium();
  const answers = { what: "mailer" };
  const { seen, shown } = await (
    await app.request("/api/v1/paths/retire/prepare", post({ answers }))
  ).json();
  const pressWith = async (more: object) =>
    (await app.request("/api/v1/paths/retire/press", post({ answers, seen, ...more }))).json();
  expect(await pressWith({})).toMatchObject({ outcome: "refused" });
  expect(await pressWith({ typed: shown.toType })).toMatchObject({ outcome: "saved" });
});

it("refuses a body that is not what it should be", async () => {
  const app = atrium();
  const statusOf = async (address: string, init: RequestInit) =>
    (await app.request(`/api/v1/paths/${address}`, init)).status;
  for (const body of ["not JSON", [], {}, { answers: "name" }, { answers: ["name"] }]) {
    expect(await statusOf("project/prepare", post(body))).toBe(400);
    expect(await statusOf("project/press", post(body))).toBe(400);
  }
  expect(await statusOf("project/press", post({ answers: {} }))).toBe(400);
  expect(await statusOf("project/press", post({ answers: {}, seen: "x", typed: 1 }))).toBe(400);
  expect(await statusOf("nothing/prepare", post({ answers: {} }))).toBe(404);
  expect(await statusOf("nothing/press", post({ answers: {}, seen: "" }))).toBe(404);
  expect(await statusOf("project/press", post({ answers: {} }, "text/plain"))).toBe(415);
  expect(await statusOf("project/prepare", post({ answers: { name: "a".repeat(70000) } }))).toBe(
    413,
  );
});

it("says that it cannot answer now, with the reason, when Git does not answer", async () => {
  const { adapters } = createPretend();
  adapters.code.read = () => Promise.reject(new Error("No answer"));
  const app = createApp(() => ({ adapters, who: { name: "lea", agent: false } }));
  const answers = [
    ...["status", "me", "projects", "paths", "changes", "notices"].map((address) =>
      app.request(`/api/v1/${address}`),
    ),
    app.request("/api/v1/paths/project/prepare", post({ answers: { name: "garden" } })),
  ];
  for (const answer of await Promise.all(answers)) {
    expect(answer.status).toBe(503);
    expect(await answer.json()).toEqual({
      obstacle: expect.objectContaining({ text: "Nothing changed. Try again in a moment." }),
    });
  }
});

it("passes on that a press may be saved", async () => {
  const { adapters } = createPretend();
  adapters.code.save = () => Promise.reject(new Error("No answer"));
  const app = createApp(() => ({ adapters, who: { name: "lea", agent: false } }));
  const answers = { name: "garden" };
  const { seen } = await (
    await app.request("/api/v1/paths/project/prepare", post({ answers }))
  ).json();
  const pressed = await app.request("/api/v1/paths/project/press", post({ answers, seen }));
  expect(pressed.status).toBe(200);
  expect(await pressed.json()).toMatchObject({ outcome: "unsure" });
});
