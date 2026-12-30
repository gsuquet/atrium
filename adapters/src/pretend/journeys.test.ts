import {
  type Adapters,
  type Answers,
  follow,
  isObstacle,
  notices,
  type PathId,
  prepare,
  press,
  type Run,
  runs,
  type Way,
} from "@atrium/core";
import { expect, it } from "vitest";
import { createPretend } from "./index.ts";

const now = "2026-12-29T12:00:00Z";

async function look(adapters: Adapters, name: string, id: string): Promise<Run> {
  const run = await follow(adapters, { who: { name, agent: false }, id, now });
  if (!run || isObstacle(run)) throw new Error(`No run ${id}`);
  return run;
}

async function walk(
  adapters: Adapters,
  name: string,
  path: PathId,
  answers: Answers,
): Promise<Run> {
  const asked = { who: { name, agent: false }, path, answers, now };
  const preparation = await prepare(adapters, asked);
  if (preparation.state !== "ready") throw new Error(JSON.stringify(preparation));
  const { seen, shown } = preparation;
  const typed = shown.toType === undefined ? {} : { typed: shown.toType };
  const answer = await press(adapters, { ...asked, seen, ...typed });
  if (answer.outcome !== "saved") throw new Error(`${path} was not saved`);
  return look(adapters, name, answer.run);
}

async function undo(adapters: Adapters, name: string, run: Run): Promise<Run> {
  if (!("undo" in run) || !run.undo || "never" in run.undo) throw new Error("It cannot be undone");
  const { path, answers }: Way = run.undo;
  return walk(adapters, name, path as PathId, answers);
}

const documentsOf = async ({ code }: Adapters) => Object.fromEntries((await code.read()).documents);

it("starts a project, fills it, opens it and retires it, then brings it back", async () => {
  const { adapters } = createPretend();
  await walk(adapters, "lea", "project", { name: "garden", audience: "everyone" });
  await walk(adapters, "lea", "component", {
    project: "garden",
    name: "plants",
    source: "code.example.com/lea/plants",
    stores: "database",
    speaks: "SQLite",
  });
  await walk(adapters, "lea", "resource", { project: "garden", what: "queue", use: ["plants"] });
  await walk(adapters, "lea", "endpoint", { what: "plants", who: "internet" });
  const before = await documentsOf(adapters);
  expect(before["projects/garden/components/plants.yaml"]).toMatchObject({
    kind: "Component",
    spec: { uses: ["plants-db", "garden-queue"] },
  });

  const retired = await walk(adapters, "lea", "retire", { what: "project:garden" });
  expect(retired).toMatchObject({ state: "done", done: { title: "garden is retired" } });
  await undo(adapters, "lea", retired);
  expect(await documentsOf(adapters)).toEqual(before);
});

it("closes an address and opens it again as it was", async () => {
  const { adapters } = createPretend();
  const before = await documentsOf(adapters);
  const closed = await walk(adapters, "sam", "reach", { what: "shop.example.com", who: "nobody" });
  expect(await documentsOf(adapters)).not.toEqual(before);
  await undo(adapters, "sam", closed);
  expect(await documentsOf(adapters)).toEqual(before);
});

it("puts a preview live, goes back, and forward again", async () => {
  const { adapters } = createPretend();
  const liveName = async () => {
    const repository = "code.example.com/lea/storefront";
    return (await adapters.code.versions([repository])).get(repository)?.live?.name;
  };
  const live = await walk(adapters, "lea", "live", { version: "c4" });
  expect(await liveName()).toBe("gift-cards");
  const gone = await undo(adapters, "lea", live);
  expect(await liveName()).toBe("delivery-dates");
  await undo(adapters, "lea", gone);
  expect(await liveName()).toBe("gift-cards");
});

it("follows a change from the press until it works, and can try again after a failed check", async () => {
  const { adapters, finishChecks } = createPretend({ checks: "wait" });
  const first = await walk(adapters, "lea", "project", { name: "garden" });
  expect(first.state).toBe("saved");
  finishChecks(first.id, "names");
  const stopped = await look(adapters, "lea", first.id);
  if (stopped.state !== "stopped" || !stopped.again) throw new Error("It cannot be tried again");
  const second = await walk(adapters, "lea", stopped.again.path as PathId, stopped.again.answers);
  finishChecks(second.id);
  expect((await look(adapters, "lea", second.id)).state).toBe("done");
});

it("offers the way back, not another try, when what was merged does not work", async () => {
  const { adapters, deliver } = createPretend();
  const { id } = await walk(adapters, "lea", "live", {});
  deliver(id, {
    state: "failed",
    while: "starting",
    error: "No answer after 60 s",
    stillRuns: true,
  });
  expect(await look(adapters, "lea", id)).toMatchObject({
    state: "stopped",
    undo: { path: "back", answers: { version: "c3" } },
  });
  const asked = { who: { name: "lea", agent: false }, now, last: 50 };
  expect(await runs(adapters, asked)).toHaveLength(1);

  expect(await notices(adapters, asked)).toMatchObject([
    { level: "needs-you", text: expect.stringContaining("It is saved in Git") },
  ]);
  await undo(adapters, "lea", await look(adapters, "lea", id));
  expect(await notices(adapters, asked)).toMatchObject([{ level: "your-results" }]);
});

it("keeps what was not retired in sight when a version of it goes live", async () => {
  const { adapters, finishChecks } = createPretend({ checks: "wait" });
  const retire = await walk(adapters, "lea", "retire", { what: "storefront" });
  const live = await walk(adapters, "lea", "live", {});
  finishChecks(retire.id, "types");
  finishChecks(live.id);
  const found = await notices(adapters, { who: { name: "lea", agent: false }, now, last: 50 });
  expect(found).toMatchObject([
    { title: "gift-cards is live on storefront" },
    { title: "Not done: Retire storefront" },
  ]);
});

it("gives a new component from a repository its first live version", async () => {
  const { adapters, finishChecks } = createPretend({ checks: "wait" });
  const repository = "code.example.com/lea/notes";
  const versions = async () => (await adapters.code.versions([repository])).get(repository);
  const { id } = await walk(adapters, "lea", "component", {
    project: "shop",
    name: "notes",
    source: repository,
  });
  expect(await versions()).toBeUndefined();
  finishChecks(id);
  expect(await versions()).toEqual({
    belongsTo: { projects: ["shop"], file: expect.any(String) },
    live: { id: expect.any(String), name: "first-version", note: "What the main branch holds" },
    previews: [],
    older: [],
  });
});

it("keeps the versions of a repository that another component uses already", async () => {
  const { adapters } = createPretend();
  const source = "code.example.com/lea/storefront";
  const before = await adapters.code.versions([source]);
  await walk(adapters, "lea", "component", { project: "shop", name: "admin", source });
  expect(await adapters.code.versions([source])).toEqual(before);
});
