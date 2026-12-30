import type { Pressed, Saved } from "@atrium/core";
import { describe, expect, it } from "vitest";
import { exampleGitHub, type GitHubStart } from "./example-github.test-support.ts";
import { createGitHub } from "./index.ts";

const pressed: Pressed = {
  path: "project",
  answers: { name: "garden" },
  by: "lea",
  at: "2026-12-29T12:00:00Z",
  project: "garden",
  things: ["project:garden"],
  summary: "Start a project called garden",
  steps: ["Its space is prepared", "garden is ready"],
  done: { title: "garden is ready", rows: [] },
  stays: "Nothing else changed",
  undo: { never: "It is new" },
};

const garden = "projects/garden/project.yaml";
const minutes = (count: number) => count * 60_000;
const first = { isFirst: true, waiting: [], settled: async () => [], repositories: [] };
const again = { isFirst: false, waiting: [], settled: async () => [], repositories: [] };

function connect(start: GitHubStart = { checks: ["types"] }) {
  const github = exampleGitHub({
    people: {
      reads: { login: "atrium[bot]", rights: "read" },
      writes: { login: "atrium[bot]", rights: "merge" },
    },
    ...start,
  });
  const sizes: number[] = [];
  const measured: typeof github.fetch = async (...asked) => {
    const answer = await github.fetch(...asked);
    sizes.push((await answer.clone().text()).length);
    return answer;
  };
  const setting = { repository: "example/projects", fetch: measured, now: github.time };
  const keys: string[] = [];
  const asked: string[] = [];
  const { code, lately } = createGitHub({
    ...setting,
    tell: ({ doing }) => void asked.push(doing),
    token: "reads",
    tokenToWrite: async () => {
      keys.push("writes");
      return "writes";
    },
    pause: async () => {},
    alone: true,
  });
  const press = async (by = "lea"): Promise<Saved> => {
    const { revision } = await code.read();
    const documents = { [garden]: { owner: by } };
    const pressedNow = { ...pressed, by, at: new Date(github.time()).toISOString() };
    return code.save({ edit: { kind: "write", documents }, base: revision, pressed: pressedNow });
  };
  return { github, code, lately, press, keys, sizes, asked };
}

describe("The last changes, for the index", () => {
  it("are those of everybody, with the revision and whether GitHub holds Atrium", async () => {
    const { github, lately, press } = connect();
    await press("lea");
    github.finishChecks("1");
    await press("sam");
    const found = await lately(first);
    expect(found.revision).toBe(github.head()?.oid);
    expect(found.works).toBe(true);
    expect(found.changes).toMatchObject([
      { change: { id: "2", state: "checking", pressed: { by: "sam" } }, isOpen: true },
      { change: { id: "1", state: "merged", pressed: { by: "lea" } }, isOpen: false },
    ]);
  });

  it("say that Atrium cannot work when GitHub holds it with no rule", async () => {
    const { lately } = connect({ checks: [] });
    expect((await lately(first)).works).toBe(false);
  });

  it("read far back only the first time", async () => {
    const { github, lately, press } = connect();
    await press();
    github.branch("by-hand");
    for (let made = 0; made < 150; made += 1) github.propose({ branch: "by-hand" });
    expect((await lately(again)).changes).toEqual([]);
    expect((await lately(first)).changes).toHaveLength(1);
  });

  it("include what still waits, however many came later, and leave out what is not there", async () => {
    const { github, lately, press } = connect();
    await press();
    github.branch("by-hand");
    for (let made = 0; made < 150; made += 1) github.propose({ branch: "by-hand" });
    const { changes } = await lately({ ...again, waiting: ["1", "2", "999", "sam.site.1"] });
    expect(changes.map(({ change }) => change.id)).toEqual(["1"]);
  });

  it("ask for nothing long of a pull request that is not of Atrium", async () => {
    const { github, lately, press, sizes } = connect();
    await press();
    github.branch("atrium/fork");
    github.push({}, "A long story. ".repeat(100_000), "atrium/fork");
    github.propose({ branch: "atrium/fork", fromAFork: true });
    sizes.length = 0;
    expect((await lately(again)).changes).toHaveLength(1);
    expect(Math.max(...sizes)).toBeLessThan(100_000);
  });

  it("read again what ended only when Git says something else now", async () => {
    const { github, lately, press } = connect();
    await press();
    const [pull] = github.pulls;
    if (!pull) throw new Error("No pull request");
    const asked = { ...again, settled: async () => [{ id: "1", isMerged: false }] };
    pull.state = "CLOSED";
    expect((await lately(asked)).changes).toEqual([]);
    pull.state = "OPEN";
    expect((await lately(asked)).changes).toHaveLength(1);
    github.finishChecks("1");
    expect((await lately(asked)).changes).toMatchObject([{ change: { state: "merged" } }]);
    const merged = { ...again, settled: async () => [{ id: "1", isMerged: true }] };
    expect((await lately(merged)).changes).toEqual([]);
  });

  it("read what came late only while the index still has it", async () => {
    const { github, lately, press, asked } = connect();
    github.beforeNext("createRef", () => github.push({ "people/kim.yaml": "{}\n" }));
    expect(await press()).toBe("moved");
    asked.length = 0;
    await lately(again);
    expect(asked).toEqual(["list"]);
    expect((await lately({ ...again, waiting: ["1"] })).gone).toEqual(["1"]);
  });

  it("say that a change is in only once GitHub names its commit", async () => {
    const { github, lately, press } = connect();
    await press();
    github.finishChecks("1");
    const [pull] = github.pulls;
    const commit = pull?.mergeCommit;
    if (!pull || !commit) throw new Error("Not merged");
    delete pull.mergeCommit;
    expect((await lately(again)).changes).toMatchObject([{ change: { state: "checking" } }]);
    pull.mergeCommit = commit;
    expect((await lately(again)).changes).toMatchObject([{ change: { revision: commit } }]);
  });

  it("leave out what Atrium proposed again after it came late", async () => {
    const { github, lately, press } = connect({ checks: ["types"] });
    github.beforeNext("createRef", () => github.push({ "people/kim.yaml": "{}\n" }));
    expect(await press()).toBe("moved");
    expect(await lately(first)).toMatchObject({ changes: [], gone: [] });
  });
});

describe("What stopped and stays open on GitHub", () => {
  const open = ({ github }: ReturnType<typeof connect>) =>
    github.pulls.filter(({ state }) => state === "OPEN").length;

  const closed = (changes: Awaited<ReturnType<ReturnType<typeof connect>["lately"]>>["changes"]) =>
    changes.map((one) => ({ ...one, isOpen: false }));

  it("is closed after a check failed, and still says which one", async () => {
    const all = connect();
    await all.press();
    all.github.finishChecks("1", "types");
    all.github.wait(minutes(5));
    const { changes, tidy } = await all.lately(first);
    await tidy();
    expect(open(all)).toBe(0);
    expect(all.github.branches()).toEqual(["main"]);
    expect(changes).toMatchObject([
      { change: { state: "stopped", because: "check", check: "types" } },
    ]);
    expect((await all.lately(first)).changes).toEqual(closed(changes));
  });

  it("is closed after another change came first, and stays in the list", async () => {
    const all = connect();
    await all.press();
    all.github.push({ "people/kim.yaml": "{}\n" });
    all.github.wait(minutes(5));
    const { changes, tidy } = await all.lately(first);
    await tidy();
    expect(open(all)).toBe(0);
    expect(changes).toMatchObject([{ change: { state: "stopped", because: "moved" } }]);
    expect((await all.lately(first)).changes).toEqual(closed(changes));
  });

  it("is left alone when its check waits to run again", async () => {
    const all = connect();
    await all.press();
    all.github.finishChecks("1", "types");
    all.github.pulls[0]?.checks.push({ name: "types", conclusion: null, startedAt: null });
    all.github.wait(minutes(5));
    const { changes, tidy } = await all.lately(first);
    await tidy();
    expect(changes).toMatchObject([{ change: { state: "checking" } }]);
    expect(open(all)).toBe(1);
  });

  it("is closed when it got stuck", async () => {
    const all = connect();
    await all.press();
    for (const pull of all.github.pulls) pull.mergesItself = false;
    all.github.wait(minutes(5));
    const { changes, tidy } = await all.lately(first);
    await tidy();
    expect(open(all)).toBe(0);
    expect(changes).toMatchObject([{ change: { state: "stopped", because: "stuck" } }]);
    expect((await all.lately(first)).changes).toEqual(closed(changes));
  });

  it("is left alone while Atrium may still be saving it", async () => {
    const all = connect();
    await all.press();
    all.github.push({ "people/kim.yaml": "{}\n" });
    await (await all.lately(first)).tidy();
    expect(open(all)).toBe(1);
  });

  it("is the only thing that is closed, and nothing takes a key to write without need", async () => {
    const all = connect();
    await all.press();
    all.github.branch("by-hand");
    all.github.propose({ branch: "by-hand" });
    all.github.wait(minutes(30));
    all.keys.length = 0;
    await (await all.lately(first)).tidy();
    expect(open(all)).toBe(2);
    expect(all.keys).toEqual([]);
  });

  it("is closed five at a time, so that a run stays short", async () => {
    const all = connect();
    for (let made = 0; made < 7; made += 1) await all.press();
    all.github.push({ "people/kim.yaml": "{}\n" });
    all.github.wait(minutes(5));
    await (await all.lately(first)).tidy();
    expect(open(all)).toBe(2);
    await (await all.lately(first)).tidy();
    expect(open(all)).toBe(0);
  });

  it("is left alone when it went in, although GitHub does not say so", async () => {
    const all = connect();
    await all.press();
    all.github.mergeWithoutMarking();
    all.github.finishChecks("1");
    for (let made = 0; made < 6; made += 1) all.github.push({ "people/kim.yaml": `${made}\n` });
    all.github.wait(minutes(5));
    const settled = async () => [{ id: "1", isMerged: true }];
    await (await all.lately({ ...again, settled })).tidy();
    expect(all.github.pulls[0]?.state).toBe("OPEN");
  });

  it("does not stop the others when GitHub does not answer about one", async () => {
    const all = connect();
    await all.press();
    await all.press();
    all.github.push({ "people/kim.yaml": "{}\n" });
    all.github.wait(minutes(5));
    all.github.loseNextAnswer("updatePullRequest");
    await (await all.lately(first)).tidy();
    expect(open(all)).toBe(0);
  });
});

it("gives a file with a number that JSON cannot hold back as it is", async () => {
  const text = "limits: { cost: .inf }\n";
  const files = { "platform.yaml": text, "people/lea.yaml": "limits: { cost: -.INF }\n" };
  const { documents } = await connect({ files }).code.read();
  expect(Object.fromEntries(documents)).toEqual(files);
});
