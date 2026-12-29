import { describe, expect, it } from "vitest";
import { documents } from "./example.test-support.ts";
import { change, noAnswer, pressed, tools } from "./example-tools.test-support.ts";
import type { ChangeState, Progress } from "./ports.ts";
import { follow, pathsFor, prepare, press, runs } from "./run.ts";

const sam = { name: "sam", agent: false };
const lea = { name: "lea", agent: false };
const now = "2026-12-29T12:00:00Z";
const garden = { path: "project" as const, answers: { name: "garden" }, now };

async function seenBy(who: typeof sam, adapters = tools().adapters) {
  return (await prepare(adapters, { ...garden, who })).seen;
}

describe("the press", () => {
  it("saves one change, made from what was read, in the name of who pressed", async () => {
    const { adapters, saved } = tools();
    const answer = await press(adapters, { ...garden, who: sam, seen: await seenBy(sam) });
    expect(answer).toEqual({ outcome: "saved", run: "1" });
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      base: "r1",
      edit: { kind: "write" },
      pressed: { path: "project", by: "sam", at: now, project: "garden" },
    });
    expect(saved[0]?.pressed.answers).toEqual({
      name: "garden",
      audience: "people",
      need: "nothing",
      home: "no",
      place: "cloud",
    });
  });

  it("lets an agent prepare, not press", async () => {
    const { adapters, saved } = tools();
    const agent = { name: "sam", agent: true };
    const { ready, seen } = await prepare(adapters, { ...garden, who: agent });
    expect(ready).toBe(true);
    expect(await press(adapters, { ...garden, who: agent, seen })).toMatchObject({
      outcome: "refused",
      obstacle: { title: "An agent prepares, you press" },
    });
    expect(saved).toEqual([]);
  });

  it("saves nothing that is not ready", async () => {
    const { adapters, saved } = tools();
    const answer = await press(adapters, { ...garden, answers: {}, who: sam, seen: "" });
    expect(answer).toMatchObject({ outcome: "look-again", preparation: { ready: false } });
    expect(saved).toEqual([]);
  });

  it("asks to look again when what would happen is not what was shown", async () => {
    const { adapters, saved } = tools();
    const answer = await press(adapters, { ...garden, who: sam, seen: "something else" });
    expect(answer).toMatchObject({ outcome: "look-again", preparation: { ready: true } });
    expect(saved).toEqual([]);
  });

  it("tries again by itself when Git moved, but nothing that was shown changed", async () => {
    const { adapters, saved } = tools({ saves: ["moved", { id: "7" }] });
    const answer = await press(adapters, { ...garden, who: sam, seen: await seenBy(sam) });
    expect(answer).toEqual({ outcome: "saved", run: "7" });
    expect(saved).toHaveLength(2);
  });

  it("stops trying when Git keeps moving", async () => {
    const { adapters, saved } = tools({ saves: [] });
    const answer = await press(adapters, { ...garden, who: sam, seen: await seenBy(sam) });
    expect(answer).toMatchObject({ outcome: "refused", obstacle: { title: "Git is busy" } });
    expect(saved).toHaveLength(3);
  });

  it("lets in only who has access", async () => {
    const { obstacle, ready } = await prepare(tools().adapters, {
      ...garden,
      who: { name: "noa", agent: false },
    });
    expect(obstacle?.title).toBe("noa has no access yet");
    expect(ready).toBe(false);
  });
});

describe("a tool that does not answer", () => {
  it("is named when Git cannot be read", async () => {
    const { adapters } = tools();
    const silent = { ...adapters, code: { ...adapters.code, read: noAnswer } };
    expect((await prepare(silent, { ...garden, who: sam })).obstacle).toEqual({
      title: "The code tool does not answer",
      text: "Nothing changed. Try again in a moment.",
    });
  });

  it("does not claim that nothing changed when the answer to a save is lost", async () => {
    const { adapters } = tools();
    const silent = { ...adapters, code: { ...adapters.code, save: noAnswer } };
    expect(await press(silent, { ...garden, who: sam, seen: await seenBy(sam) })).toMatchObject({
      outcome: "refused",
      obstacle: { text: "It may be saved already. Look in Activity before you try again." },
    });
  });

  it("is named when the platform file cannot be read", async () => {
    const { adapters } = tools({ documents: documents({ "platform.yaml": undefined }) });
    expect((await prepare(adapters, { ...garden, who: sam })).obstacle).toEqual({
      title: "The platform cannot be read",
      text: "platform.yaml: it is missing. Correct it in Git first.",
    });
  });
});

describe("the versions of components", () => {
  it("are read once, only for a path that needs them, for what a person can change", async () => {
    const { adapters } = tools();
    const asked: (readonly string[])[] = [];
    const versions = async (repositories: readonly string[]) => {
      asked.push(repositories);
      return new Map();
    };
    const counted = { ...adapters, code: { ...adapters.code, versions } };
    await prepare(counted, { ...garden, who: sam });
    expect(asked).toEqual([]);
    const { obstacle } = await prepare(counted, { path: "live", answers: {}, who: lea, now });
    expect(asked).toEqual([["code.example.com/lea/orders", "code.example.com/lea/storefront"]]);
    expect(obstacle?.title).toBe("Nothing is ready");
  });
});

describe("the life of a run", () => {
  const followed = (state: ChangeState, progress: Record<string, Progress> = {}) =>
    follow(tools({ changes: [change(state)], progress }).adapters, { who: lea, id: "1", now });

  const texts = ["Saved in Git", "A last copy is made", "storefront stops"];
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
    const merged = { state: "merged" } as const;
    expect(await followed(merged, { 1: { state: "building" } })).toMatchObject({
      state: "running",
      steps: steps("done", "now", "next"),
    });
    expect(await followed(merged, { 1: { state: "starting" } })).toMatchObject({
      state: "running",
      steps: steps("done", "done", "now"),
    });
    expect(await followed(merged, { 1: { state: "works" } })).toMatchObject({
      state: "done",
      steps: steps("done", "done", "done"),
      done: { title: "storefront is retired" },
      undo: { path: "bring" },
    });
  });

  it("says that there is no report, never that it works, when delivery does not answer", async () => {
    expect(await followed({ state: "merged" })).toMatchObject({ state: "running", noReport: true });
    const { adapters } = tools({ changes: [change({ state: "merged" })] });
    const silent = { ...adapters, delivery: { ...adapters.delivery, progress: noAnswer } };
    expect(await follow(silent, { who: lea, id: "1", now })).toMatchObject({
      state: "running",
      noReport: true,
    });
  });

  it.each([
    [{ state: "stopped", because: "check", check: "types" }, "The check “types” failed"],
    [{ state: "stopped", because: "moved" }, "Something else changed in Git at the same time"],
    [{ state: "stopped", because: "closed" }, "Somebody closed it in Git"],
  ] as const)(
    "stops before anything changed, says why, and can be tried again",
    async (state, why) => {
      expect(await followed(state)).toMatchObject({
        state: "stopped",
        steps: steps("failed", "next", "next"),
        stopped: { why, stays: "storefront goes on running" },
        again: { path: "retire", answers: { what: "storefront" } },
      });
    },
  );

  it("stops when delivery fails, and says what still runs", async () => {
    const failed = await followed(
      { state: "merged" },
      { 1: { state: "failed", while: "starting", error: "No answer after 60 s" } },
    );
    expect(failed).toMatchObject({
      state: "stopped",
      steps: steps("done", "done", "failed"),
      stopped: { why: "No answer after 60 s", stays: "storefront goes on running" },
    });
    expect(failed).not.toHaveProperty("done");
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
    const found = await runs(adapters, { who: { name, agent: false }, now });
    return Array.isArray(found) ? found.map(({ id }) => id) : found.title;
  };

  it("is who started it, and who may look at its project", async () => {
    expect(await ids("lea")).toEqual(["1"]);
    expect(await ids("kim")).toEqual(["1"]);
    expect(await ids("sam")).toEqual(["1", "2"]);
    expect(await follow(adapters, { who: lea, id: "2", now })).toBeUndefined();
    expect(await follow(adapters, { who: lea, id: "9", now })).toBeUndefined();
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

describe("the list of paths", () => {
  it("says what each one gives, and what is missing before it", async () => {
    const found = await pathsFor(tools().adapters, { who: { name: "kim", agent: false }, now });
    if (!Array.isArray(found)) throw new Error(found.title);
    expect(found.map(({ id }) => id)).toEqual([
      "project",
      "component",
      "resource",
      "endpoint",
      "live",
      "back",
      "reach",
      "retire",
    ]);
    expect(found[0]).toEqual({
      id: "project",
      name: "Start a project",
      gives: "An empty project, ready for its first component",
      group: "Create",
    });
    expect(found[1]?.obstacle?.title).toBe("You can look at shop, not change it");
  });

  it("still opens the other paths when the versions cannot be read", async () => {
    const { adapters } = tools();
    const silent = { ...adapters, code: { ...adapters.code, versions: noAnswer } };
    const found = await pathsFor(silent, { who: lea, now });
    if (!Array.isArray(found)) throw new Error(found.title);
    const blocked = found.filter(
      ({ obstacle }) => obstacle?.title === "The code tool does not answer",
    );
    expect(blocked.map(({ id }) => id)).toEqual(["live", "back"]);
  });
});
