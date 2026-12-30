import { describe, expect, it } from "vitest";
import type { Json } from "./documents.ts";
import { documents } from "./example.test-support.ts";
import { change, noAnswer, pressed, tools } from "./example-tools.test-support.ts";
import { follow, runs } from "./follow.ts";
import { concerns } from "./path-common.ts";
import type { Adapters, ChangeState, Progress } from "./ports.ts";

const lea = { name: "lea", agent: false };
const now = "2026-12-29T12:00:00Z";
const retiredNow = documents({
  "projects/shop/components/storefront.yaml": {
    type: "web-app",
    repository: "code.example.com/lea/storefront",
    runs: "cloud",
    retired: { since: "2026-12-29", until: "2027-01-28", by: "lea" },
  },
});
const merged = { state: "merged", at: now, revision: "r2" } as const;

async function seenBy(name: string, adapters: Adapters) {
  const asked = { who: { name, agent: false }, now };
  const found = await follow(adapters, { ...asked, id: "1" });
  expect(await runs(adapters, { ...asked, last: 1 })).toEqual([found]);
  return found;
}

describe("the life of a run", () => {
  const followed = (state: ChangeState, progress: Record<string, Progress> = {}) =>
    follow(tools({ changes: [change(state)], progress, documents: retiredNow }).adapters, {
      who: lea,
      id: "1",
      now,
    });

  const texts = ["Saved in Git", "Its place is freed", "storefront stops"];
  const steps = (...states: string[]) => texts.map((text, at) => ({ text, state: states[at] }));

  it("is saved while Git checks it", async () => {
    expect(await followed({ state: "checking" })).toMatchObject({
      id: "1",
      path: "retire",
      summary: "Retire storefront",
      state: "saved",
      steps: steps("now", "next", "next"),
    });
  });

  it("runs once it is merged, step by step", async () => {
    expect(await followed(merged, { 1: { state: "building" } })).toMatchObject({
      state: "running",
      steps: steps("done", "now", "next"),
    });
    expect(await followed(merged, { 1: { state: "starting" } })).toMatchObject({
      state: "running",
      steps: steps("done", "done", "now"),
    });
    expect(
      await followed(merged, { 1: { state: "works", at: "2026-12-29T12:03:00Z" } }),
    ).toMatchObject({
      state: "done",
      finishedAt: "2026-12-29T12:03:00Z",
      steps: steps("done", "done", "done"),
      done: { title: "storefront is retired" },
      undo: { path: "bring" },
    });
  });

  it("says that there is no report, never that it works, when delivery does not answer", async () => {
    expect(await followed(merged)).toMatchObject({ state: "running", noReport: true });
    const { adapters } = tools({ changes: [change(merged)] });
    const silent = { ...adapters, delivery: { ...adapters.delivery, progress: noAnswer } };
    expect(await follow(silent, { who: lea, id: "1", now })).toMatchObject({
      state: "running",
      noReport: true,
    });
  });

  const still = "storefront goes on running";
  it.each([
    [{ state: "stopped", because: "check", check: "types" }, "The check “types” failed", still],
    [
      { state: "stopped", because: "moved" },
      "Another change came first",
      "Nothing of this change was applied",
    ],
    [{ state: "stopped", because: "closed" }, "It was closed in Git", still],
    [{ state: "stopped", because: "stuck" }, "It got stuck in Git", still],
  ] as const)(
    "stops before anything changed because %o, says why, and can be tried again",
    async (state, why, stays) => {
      expect(await followed(state)).toMatchObject({
        state: "stopped",
        steps: steps("failed", "next", "next"),
        stopped: { why, stays },
        again: { path: "retire", answers: { what: "storefront" } },
      });
    },
  );

  it("stops when delivery fails, says that Git has it, and offers the way back, not another try", async () => {
    const failed = await followed(merged, {
      1: { state: "failed", while: "starting", stillRuns: false, error: "No answer after 60 s" },
    });
    expect(failed).toMatchObject({
      state: "stopped",
      steps: steps("done", "done", "failed"),
      stopped: {
        by: "delivery",
        why: "No answer after 60 s",
        stays: "It is saved in Git, but it is not finished. Look at what runs now",
      },
      undo: { path: "bring" },
    });
    expect(failed).not.toHaveProperty("again");
    const building = {
      state: "failed",
      while: "building",
      stillRuns: true,
      error: "No code",
    } as const;
    expect(await followed(merged, { 1: building })).toMatchObject({
      steps: steps("done", "failed", "next"),
      stopped: {
        stays: "It is saved in Git, but it did not happen. storefront goes on running",
      },
    });
  });
});

describe("who can see a run", () => {
  const { adapters } = tools({
    changes: [
      change({ state: "checking" }, {}, "1"),
      change({ state: "checking" }, { by: "sam", project: "blog" }, "2"),
      change({ state: "checking" }, { by: "noa", project: "never-started" }, "3"),
    ],
  });
  const ids = async (name: string) => {
    const found = await runs(adapters, { who: { name, agent: false }, now, last: 50 });
    return Array.isArray(found) ? found.map(({ id }) => id) : found.title;
  };

  it("is who started it, and who may look at its project", async () => {
    expect(await ids("lea")).toEqual(["1"]);
    expect(await ids("kim")).toEqual(["1"]);
    expect(await ids("sam")).toEqual(["1", "2"]);
    expect(await follow(adapters, { who: lea, id: "2", now })).toBeUndefined();
    expect(await follow(adapters, { who: lea, id: "9", now })).toBeUndefined();
  });

  it("shows a new project to others only once it is there", async () => {
    const start = { by: "lea", path: "project", project: "shop" };
    const { adapters: starting } = tools({
      changes: [change({ state: "checking" }, start, "1"), change(merged, start, "2")],
    });
    const seen = async (who: typeof lea) => {
      const found = await runs(starting, { who, now, last: 50 });
      return Array.isArray(found) && found.map(({ id }) => id);
    };
    expect(await seen(lea)).toEqual(["1", "2"]);
    expect(await seen({ name: "kim", agent: false })).toEqual(["2"]);
  });

  it("offers an undo only while it is possible, and to who may do it", async () => {
    const file = "projects/shop/components/storefront.yaml";
    const document = { type: "web-app", repository: "a.example/b/c", runs: "cloud" };
    const retired = { since: "2026-12-01", until: "2026-12-31", by: "lea" };
    const undoFor = async (name: string, held: Json, more = {}) => {
      const { adapters: tooled } = tools({
        documents: documents({ [file]: held }),
        changes: [change(merged, more)],
        progress: { 1: { state: "works", at: now } },
      });
      return seenBy(name, tooled);
    };
    const gone = { ...document, retired };
    expect(await undoFor("sam", gone)).toMatchObject({ undo: { path: "bring" } });
    expect(await undoFor("lea", document)).toMatchObject({
      undo: { never: "You cannot undo this now. There is nothing to bring back." },
    });
    for (const held of [gone, document]) {
      expect(await undoFor("kim", held)).toMatchObject({
        undo: { never: "Only people who may change shop can undo it." },
      });
    }
  });

  it("offers to go back only to a version that is still there", async () => {
    const undo = { text: "Go back", path: "back", answers: { what: "storefront", version: "r2" } };
    const { adapters: tooled } = tools({
      changes: [change(merged, { path: "live", undo })],
      progress: { 1: { state: "works", at: now } },
    });
    const undoWith = async (older: string[], name = "lea") => {
      const live = { id: "r3", name: "r3", note: "" };
      const held = {
        belongsTo: { projects: ["shop"], file: "names.yaml" },
        live,
        previews: [],
        older: older.map((id) => ({ id, name: id, note: "" })),
      };
      const versions = async () => new Map([["code.example.com/lea/storefront", held]]);
      const adapters = { ...tooled, code: { ...tooled.code, versions } };
      return seenBy(name, adapters);
    };
    expect(await undoWith(["r2"])).toMatchObject({ undo });
    expect(await undoWith(["r1"])).toMatchObject({
      undo: { never: "You cannot undo this now. Something else changed since." },
    });
    const silent = { ...tooled, code: { ...tooled.code, versions: noAnswer } };
    expect(
      await follow(silent, { who: { name: "kim", agent: false }, id: "1", now }),
    ).toMatchObject({ undo: { never: "Only people who may change shop can undo it." } });
    expect(await follow(silent, { who: lea, id: "1", now })).toMatchObject({
      state: "done",
      undo: { never: "Atrium cannot read the versions now. Look again in a moment." },
    });
    expect(await undoWith(["r2"], "kim")).toMatchObject({
      undo: { never: "Only people who may change shop can undo it." },
    });
  });

  it("keeps the reason that the core gives for what is refused", async () => {
    const undo = { text: "Retire it", path: "retire", answers: { what: "project:shop" } };
    const { adapters: tooled } = tools({
      changes: [change(merged, { undo })],
      progress: { 1: { state: "works", at: now } },
    });
    expect(
      await follow(tooled, { who: { name: "sam", agent: false }, id: "1", now }),
    ).toMatchObject({
      undo: { never: "You cannot undo this now. Only lea, who owns shop, can retire it." },
    });
  });

  it("names the mistake, not a missing right, to an owner whose project cannot be read", async () => {
    const { adapters: tooled } = tools({
      documents: documents({ "projects/shop/project.yaml": { owner: "lea", privacy: "pub" } }),
      changes: [change(merged, { undo: { text: "", path: "reach", answers: {} } })],
      progress: { 1: { state: "works", at: now } },
    });
    expect(await follow(tooled, { who: lea, id: "1", now })).toMatchObject({
      undo: { never: "You cannot undo this now. A file of shop has a mistake." },
    });
  });

  it("lets only who started it try again", async () => {
    const { adapters: stopped } = tools({
      changes: [change({ state: "stopped", because: "moved" })],
    });
    const kim = { name: "kim", agent: false };
    expect(await follow(stopped, { who: kim, id: "1", now })).not.toHaveProperty("again");
  });

  it("asks for no more runs than wanted, of the repositories a person may look at", async () => {
    const { adapters: asked, listed } = tools();
    await runs(asked, { who: { name: "kim", agent: false }, now, last: 20 });
    expect(listed).toEqual([
      {
        by: "kim",
        projects: ["shop"],
        repositories: ["code.example.com/lea/orders", "code.example.com/lea/storefront"],
        last: 20,
      },
    ]);
  });

  it("still asks about the repositories of a project whose file has a mistake", async () => {
    const { adapters: asked, listed } = tools({
      documents: documents({ "projects/shop/project.yaml": { owner: "lea", privacy: "pub" } }),
    });
    await runs(asked, { who: lea, now, last: 20 });
    expect(listed[0]?.repositories).toContain("code.example.com/lea/storefront");
  });

  it("follows only the merged changes that a person can see", async () => {
    const { adapters: tooled } = tools({
      changes: [
        change({ state: "checking" }, {}, "1"),
        change(merged, { by: "sam", project: "blog" }, "2"),
        change(merged, {}, "3"),
      ],
    });
    const followed: string[] = [];
    const progress = async (changes: readonly { id: string }[]) => {
      followed.push(...changes.map(({ id }) => id));
      return new Map();
    };
    const delivery = { ...tooled.delivery, progress };
    await runs({ ...tooled, delivery }, { who: lea, now, last: 50 });
    expect(followed).toEqual(["3"]);
  });

  it("does not include somebody whose access was removed", async () => {
    expect(await ids("noa")).toBe("noa has no access yet");
  });
});

it("does not read a path from Git that this Atrium does not know as one to try again", async () => {
  const { adapters } = tools({
    changes: [change({ state: "stopped", because: "moved" }, { path: "later" })],
  });
  expect(await follow(adapters, { who: lea, id: "1", now })).not.toHaveProperty("again");
  expect(pressed.path).toBe("retire");
});

it("names the tool that does not answer, and lets in nobody without access", async () => {
  const { adapters } = tools();
  const code = { ...adapters.code, changes: noAnswer, change: noAnswer };
  const silent = { ...adapters, code };
  const title = "The code tool does not answer";
  expect(await runs(silent, { who: lea, now, last: 50 })).toMatchObject({ title });
  expect(await follow(silent, { who: lea, id: "1", now })).toMatchObject({ title });
  expect(
    await follow(adapters, { who: { name: "noa", agent: false }, id: "1", now }),
  ).toMatchObject({ title: "noa has no access yet" });
});

it("knows which component, resource or endpoint a run touches", async () => {
  const things = ["live:storefront", "orders>shop-db", "shop.example.com"];
  const { adapters } = tools({ changes: [change({ state: "checking" }, { things })] });
  const run = await follow(adapters, { who: lea, id: "1", now });
  if (!run || !("things" in run)) throw new Error("No run");
  for (const name of ["storefront", "orders", "shop-db", "shop.example.com"]) {
    expect([name, concerns(run, name)]).toEqual([name, true]);
  }
  for (const name of ["store", "shop", "live", "live:storefront"]) {
    expect([name, concerns(run, name)]).toEqual([name, false]);
  }
});

describe("a project that has the name of an older one", () => {
  const file = "projects/shop/project.yaml";
  const shopFrom = (started?: string) =>
    documents({
      [file]: {
        owner: "lea",
        members: { sam: "change" },
        privacy: "public",
        runs: "cloud",
        ...(started ? { started } : {}),
      },
    });
  const at = (day: number) => `2026-12-0${day}T10:00:00.000Z`;
  const made = [
    change(merged, { by: "sam", at: at(5) }, "new"),
    change(merged, { path: "project", by: "sam", at: at(4), things: ["project:shop"] }, "start"),
    change(merged, { by: "sam", at: at(3) }, "old"),
    change(merged, { by: "lea", at: at(2) }, "mine"),
    change(
      { state: "stopped", because: "closed" },
      { path: "project", by: "lea", at: at(1) },
      "try",
    ),
  ];
  const seen = async (started?: string) => {
    const { adapters } = tools({ changes: made, documents: shopFrom(started) });
    const found = await runs(adapters, { who: lea, now, last: 50 });
    return Array.isArray(found) && found.map(({ id }) => id);
  };

  it("shows only its own history, and what you tried to start yourself", async () => {
    expect(await seen(at(4))).toEqual(["new", "start", "try"]);
  });

  it("does not follow a change of the older one, whoever made it", async () => {
    const { adapters } = tools({ changes: made, documents: shopFrom(at(4)) });
    for (const id of ["old", "mine"])
      expect(await follow(adapters, { who: lea, now, id })).toBeUndefined();
    expect(await follow(adapters, { who: lea, now, id: "new" })).toMatchObject({ id: "new" });
  });

  it("takes everything with its name when its file does not say when it started", async () => {
    expect(await seen()).toEqual(["new", "start", "old", "mine", "try"]);
  });
});
