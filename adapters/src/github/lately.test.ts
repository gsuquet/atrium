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
const first = { isFirst: true, repositories: [] };
const again = { isFirst: false, repositories: [] };

function connect(start: GitHubStart = { checks: ["types"] }) {
  const github = exampleGitHub({
    people: {
      reads: { login: "atrium[bot]", rights: "read" },
      writes: { login: "atrium[bot]", rights: "merge" },
    },
    ...start,
  });
  const setting = { repository: "example/projects", fetch: github.fetch, now: github.time };
  const keys: string[] = [];
  const { code, lately } = createGitHub({
    ...setting,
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
  return { github, code, lately, press, keys };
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
      { id: "2", state: "checking", pressed: { by: "sam" } },
      { id: "1", state: "merged", pressed: { by: "lea" } },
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

  it("name what Atrium proposed again after it came late", async () => {
    const { github, lately, press } = connect({ checks: ["types"] });
    github.beforeNext("createRef", () => github.push({ "people/kim.yaml": "{}\n" }));
    expect(await press()).toBe("moved");
    expect(await lately(first)).toMatchObject({ changes: [], gone: ["1"] });
  });
});

describe("What stopped and stays open on GitHub", () => {
  const open = ({ github }: ReturnType<typeof connect>) =>
    github.pulls.filter(({ state }) => state === "OPEN").length;

  it("is closed after a check failed, and still says which one", async () => {
    const all = connect();
    await all.press();
    all.github.finishChecks("1", "types");
    all.github.wait(minutes(5));
    const { changes, tidy } = await all.lately(first);
    await tidy();
    expect(open(all)).toBe(0);
    expect(all.github.branches()).toEqual(["main"]);
    expect(changes).toMatchObject([{ state: "stopped", because: "check", check: "types" }]);
    expect((await all.lately(first)).changes).toEqual(changes);
  });

  it("is closed after another change came first, and stays in the list", async () => {
    const all = connect();
    await all.press();
    all.github.push({ "people/kim.yaml": "{}\n" });
    all.github.wait(minutes(5));
    const { changes, tidy } = await all.lately(first);
    await tidy();
    expect(open(all)).toBe(0);
    expect(changes).toMatchObject([{ state: "stopped", because: "moved" }]);
    expect((await all.lately(first)).changes).toEqual(changes);
  });

  it("is closed when it got stuck", async () => {
    const all = connect();
    await all.press();
    for (const pull of all.github.pulls) pull.mergesItself = false;
    all.github.wait(minutes(5));
    const { changes, tidy } = await all.lately(first);
    await tidy();
    expect(open(all)).toBe(0);
    expect(changes).toMatchObject([{ state: "stopped", because: "stuck" }]);
    expect((await all.lately(first)).changes).toEqual(changes);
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
