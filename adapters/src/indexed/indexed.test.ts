import type { Change, Code, Edit, Pressed } from "@atrium/core";
import { describe, expect, it, vi } from "vitest";
import {
  keepsTheContractOf,
  keepsTheContractOfChecks,
  keepsTheContractOfCode,
  keepsTheContractOfVersions,
  keepsTheContractOfVersionsThatWait,
  type VersionsStart,
} from "../contract.ts";
import { exampleGitHub, type GitHubStart } from "../github/example-github.test-support.ts";
import { createGitHub } from "../github/index.ts";
import { versions } from "../pretend/example.ts";
import { createPretend } from "../pretend/index.ts";
import { exampleDatabase } from "./example-database.test-support.ts";
import { createIndexed, keptInD1 } from "./index.ts";

const place = "example/projects";
const minutes = (count: number) => count * 60_000;

function connect(start: GitHubStart = { checks: ["types"] }, database = exampleDatabase()) {
  const github = exampleGitHub(start);
  const calls: string[] = [];
  const pauses: number[] = [];
  const behind = vi.fn();
  const gitHub = createGitHub({
    token: "key-of-sam",
    repository: place,
    fetch: github.fetch,
    tell: ({ doing }) => void calls.push(doing),
    pause: async () => {},
    now: github.time,
  });
  const setting = {
    source: gitHub.code,
    lately: gitHub.lately,
    kept: keptInD1(database.kept, place),
    behind,
    now: () => {
      github.wait(1);
      return github.time();
    },
    pause(milliseconds: number) {
      pauses.push(milliseconds);
      return new Promise<void>((resolve) => setTimeout(resolve, 20));
    },
  };
  const indexed = createIndexed(setting);
  return { ...indexed, github, calls, pauses, behind, database, setting, gitHub: gitHub.code };
}

const beginOnGitHub = (start: GitHubStart) => async () => {
  const { code, refresh, github } = connect(start);
  await refresh();
  return {
    adapters: { code },
    async settle(id: string, failed?: string) {
      if (github.pulls[Number(id) - 1]?.state === "OPEN") github.finishChecks(id, failed);
      await refresh();
    },
  };
};

const waits = { checks: ["types", "links"] };
keepsTheContractOf("code", connect().code);
keepsTheContractOfCode("the index of GitHub", beginOnGitHub({}));
keepsTheContractOfCode("the index of GitHub, with checks that take time", beginOnGitHub(waits));
keepsTheContractOfChecks("the index of GitHub", beginOnGitHub(waits));

const beginOnPretend = (checks: "pass" | "wait") => async (): Promise<VersionsStart> => {
  const repository = "code.example.com/lea/storefront";
  const { [repository]: storefront, ...others } = versions;
  if (!storefront) throw new Error("The example has no storefront");
  const belongsTo = { ...storefront.belongsTo, projects: ["garden"] };
  const { adapters, finishChecks } = createPretend({
    checks,
    versions: { ...others, [repository]: { ...storefront, belongsTo } },
  });
  const { code: source } = adapters;
  const another = "code.example.com/lea/orders";
  const everything = {
    by: "sam",
    projects: ["shop", "garden"],
    repositories: [repository, another],
    last: 100,
  };
  let time = Date.parse("2026-12-29T12:00:00Z");
  const { code, refresh } = createIndexed({
    source,
    lately: async () => ({
      revision: (await source.read()).revision,
      works: true,
      changes: await source.changes(everything),
      gone: [],
      tidy: async () => {},
    }),
    kept: keptInD1(exampleDatabase().kept, place),
    behind: () => {},
    now: () => {
      time += 1;
      return time;
    },
  });
  await refresh();
  return {
    adapters: { code },
    repository,
    another,
    async settle(id, failed) {
      if ((await source.change(id))?.state === "checking") finishChecks(id, failed);
      await refresh();
    },
  };
};

keepsTheContractOfVersions("the index", beginOnPretend("pass"));
keepsTheContractOfVersions("the index, with checks that take time", beginOnPretend("wait"));
keepsTheContractOfVersionsThatWait("the index", beginOnPretend("wait"));

const pressed: Pressed = {
  path: "project",
  answers: { name: "garden" },
  by: "sam",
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
const kim = { "people/kim.yaml": "{}\n" };
const mine = { by: "sam", projects: [], repositories: [], last: 100 };

type All = ReturnType<typeof connect>;

async function press({ code, github }: All, more: Partial<Pressed> = {}, person = "sam") {
  const itself = await code.toPress?.(person);
  if (!itself || itself === "too-many") throw new Error("Too many");
  const { revision: base } = await itself.read();
  const at = new Date(github.time()).toISOString();
  const documents = { [garden]: { owner: person } };
  return itself.save({
    edit: { kind: "write", documents },
    base,
    pressed: { ...pressed, at, by: person, ...more },
  });
}

describe("A page", () => {
  it("asks GitHub nothing", async () => {
    const all = connect();
    await all.refresh();
    all.calls.length = 0;
    const { code } = all;
    await code.read();
    await code.changes(mine);
    await code.change("1");
    await code.versions(["github.com/sam/site"]);
    await code.versions(["github.com/sam/site"]);
    await code.works();
    expect(all.calls).toEqual([]);
    expect(all.behind).not.toHaveBeenCalled();
  });

  it("shows what a hand changed in Git once the timer passed", async () => {
    const all = connect();
    await all.refresh();
    all.github.push(kim);
    expect((await all.code.read()).documents.has("people/kim.yaml")).toBe(false);
    await all.refresh();
    expect((await all.code.read()).documents.has("people/kim.yaml")).toBe(true);
  });

  it("fills an empty index itself, once for all who come at the same time", async () => {
    const all = connect();
    const { code } = all;
    const found = await Promise.all([code.read(), code.read(), code.read()]);
    expect(new Set(found.map(({ revision }) => revision)).size).toBe(1);
    expect(all.calls.filter((doing) => doing === "read")).toHaveLength(1);
  });

  it("says so when nobody could fill the index, and does not ask at every page", async () => {
    const all = connect();
    all.github.goAway();
    await expect(all.code.read()).rejects.toThrow();
    all.calls.length = 0;
    await expect(all.code.read()).rejects.toThrow("holds nothing");
    expect(all.calls).toEqual([]);
    expect(all.pauses.length).toBeGreaterThan(0);
  });

  it("still opens while GitHub is away, and says that GitHub does not work", async () => {
    const all = connect();
    await all.refresh();
    expect(await all.code.works()).toBe(true);
    all.github.goAway();
    all.github.wait(minutes(16));
    await expect(all.refresh()).rejects.toThrow();
    expect((await all.code.read()).revision).not.toBe("");
    expect(await all.code.works()).toBe(false);
  });

  it("asks for a refresh when the timer did not come", async () => {
    const all = connect();
    await all.refresh();
    all.github.wait(minutes(9));
    await all.code.read();
    expect(all.behind).not.toHaveBeenCalled();
    all.github.wait(minutes(2));
    await all.code.read();
    expect(all.behind).toHaveBeenCalledOnce();
  });

  it("does not show the index of another repository", async () => {
    const all = connect();
    await all.refresh();
    await press(all);
    const other = createIndexed({ ...all.setting, kept: keptInD1(all.database.kept, "a/b") });
    expect(await other.code.change("1")).toBeUndefined();
    expect(await other.code.changes(mine)).toEqual([]);
  });
});

describe("A change", () => {
  it("is there at once after the press, without another call", async () => {
    const all = connect();
    await all.refresh();
    all.calls.length = 0;
    expect(await press(all)).toEqual({ id: "1" });
    expect(all.calls).toEqual(["list", "propose", "merge"]);
    expect(await all.code.change("1")).toMatchObject({ state: "checking", pressed: { by: "sam" } });
    expect(await all.code.changes(mine)).toHaveLength(1);
  });

  it("is looked at again every ten seconds at most while it moves, for everybody", async () => {
    const all = connect();
    await all.refresh();
    await press(all);
    all.github.wait(11_000);
    await all.code.read();
    expect(all.behind).toHaveBeenCalledOnce();
    all.calls.length = 0;
    await Promise.all([all.catchUp(), all.catchUp(), all.catchUp()]);
    expect(all.calls).toEqual(["list"]);
    all.behind.mockClear();
    await all.code.read();
    expect(all.behind).not.toHaveBeenCalled();
  });

  it("shows with its files once it is in, and then nothing moves", async () => {
    const all = connect();
    await all.refresh();
    await press(all);
    all.github.finishChecks("1");
    await all.refresh();
    expect(await all.code.change("1")).toMatchObject({ state: "merged" });
    expect((await all.code.read()).documents.has(garden)).toBe(true);
    all.github.wait(minutes(1));
    await all.code.read();
    expect(all.behind).not.toHaveBeenCalled();
  });

  it("does not keep the pages busy when its check never ends", async () => {
    const all = connect();
    await all.refresh();
    await press(all);
    all.github.wait(minutes(20));
    await all.refresh();
    all.github.wait(minutes(1));
    await all.code.read();
    expect(all.behind).not.toHaveBeenCalled();
  });

  it("is followed behind many pull requests of others", async () => {
    const all = connect();
    await all.refresh();
    await press(all);
    all.github.branch("by-hand");
    for (let made = 0; made < 350; made += 1) all.github.propose({ branch: "by-hand" });
    all.github.finishChecks("1");
    await all.refresh();
    expect(await all.code.change("1")).toMatchObject({ state: "merged" });
  });

  it("never goes back to an earlier state, whichever answer comes last", async () => {
    const all = connect();
    await all.refresh();
    await press(all);
    const { kept } = all.setting;
    const change = (await all.code.change("1")) as Change;
    all.github.finishChecks("1");
    const early = all.github.time();
    all.github.wait(5000);
    await all.refresh();
    const files = await all.code.read();
    const late = {
      askedAt: early,
      works: false,
      isMoving: true,
      changes: [{ change }],
      gone: [],
      files: { revision: "old", documents: new Map(), repositories: [], askedAt: early },
    };
    await kept.keep(late);
    expect(await all.code.change("1")).toMatchObject({ state: "merged" });
    expect(await all.code.read()).toEqual(files);
    expect(await all.code.works()).toBe(true);
  });

  it("goes away when Atrium proposed it again", async () => {
    const all = connect();
    await all.refresh();
    const itself = await all.code.toPress?.("sam");
    if (!itself || itself === "too-many") throw new Error("Too many");
    const { revision: base } = await itself.read();
    all.github.beforeNext("createRef", () => all.github.push(kim));
    const documents = { [garden]: { owner: "sam" } };
    const { kept } = all.setting;
    await kept.keepSaved({ change: { id: "1", pressed, state: "checking" } }, all.github.time());
    expect(await itself.save({ edit: { kind: "write", documents }, base, pressed })).toBe("moved");
    await all.refresh();
    expect(await all.code.change("1")).toBeUndefined();
  });

  it("is saved, also when the index cannot keep it", async () => {
    const all = connect();
    await all.refresh();
    const itself = await all.code.toPress?.("sam");
    if (!itself || itself === "too-many") throw new Error("Too many");
    const { revision: base } = await itself.read();
    all.database.goAway();
    const edit = { kind: "write", documents: { [garden]: { owner: "sam" } } } as const;
    expect(await itself.save({ edit, base, pressed })).toEqual({ id: "1" });
    all.database.comeBack();
    await all.refresh();
    expect(await all.code.change("1")).toMatchObject({ state: "checking" });
  });

  it("is kept however long the answers of a person are", async () => {
    const all = connect({});
    await all.refresh();
    for (let made = 0; made < 12; made += 1) {
      await press(all, { answers: { name: "a".repeat(150_000) } });
    }
    await all.refresh();
    expect(await all.code.changes(mine)).toHaveLength(12);
  });
});

it("finds the change of a version, however its repository is written", async () => {
  const { setting, code } = connect();
  const version: Change = {
    ...{ id: "sam.site.12", pressed: { ...pressed, by: "lea" }, state: "merged" },
    ...{ at: pressed.at, revision: "r", repository: "github.com/Sam/Site" },
  };
  await setting.kept.keepSaved({ change: version }, 1);
  const list = (repository: string) =>
    code.changes({ by: "lea", projects: [], repositories: [repository], last: 9 });
  expect(await list("github.com/sam/site")).toEqual([version]);
  expect(await list("github.com/sam/other")).toEqual([]);
});

describe("A press", () => {
  it("reads Git itself, and brings the index up to it", async () => {
    const all = connect();
    await all.refresh();
    all.github.push(kim);
    const itself = await all.code.toPress?.("sam");
    if (!itself || itself === "too-many") throw new Error("Too many");
    expect((await itself.read()).documents.has("people/kim.yaml")).toBe(true);
    expect((await all.code.read()).documents.has("people/kim.yaml")).toBe(true);
  });

  it("has a limit for each person and each hour", async () => {
    const all = connect();
    await all.refresh();
    const often = async (person: string) => {
      const found = [];
      for (let time = 0; time < 70; time += 1) found.push(await all.code.toPress?.(person));
      return found.filter((one) => one !== "too-many").length;
    };
    expect(await often("sam")).toBe(60);
    expect(await often("lea")).toBe(60);
    all.github.wait(minutes(60));
    expect(await often("sam")).toBe(60);
  });

  it("is refused when nobody can count it", async () => {
    const all = connect();
    all.database.goAway();
    await expect(all.code.toPress?.("sam")).rejects.toThrow("away");
  });
});

describe("The versions", () => {
  const { adapters } = createPretend();
  const files = {
    "projects/shop/components/site.yaml": `apiVersion: atrium.gsuquet.com/v1alpha1
kind: Component
metadata: { name: site }
spec: { type: web-app, repository: code.example.com/lea/storefront, runs: cloud }
`,
  };

  it("are read with the refresh for each repository of the files", async () => {
    const all = connect({ files });
    const asked: string[][] = [];
    const source = {
      ...all.setting.source,
      versions: async (repositories: readonly string[]) => {
        asked.push([...repositories]);
        return adapters.code.versions(repositories);
      },
    };
    const { code, refresh } = createIndexed({ ...all.setting, source });
    await refresh();
    const repository = "code.example.com/lea/storefront";
    expect(asked).toEqual([[repository]]);
    expect(await code.versions([repository])).toEqual(await adapters.code.versions([repository]));
    expect(asked).toHaveLength(1);
  });

  it("are read again when a press found others, so that the person sees those", async () => {
    const all = connect({ files });
    const repository = "code.example.com/lea/storefront";
    let asked = 0;
    let isGone = false;
    const source: Code = {
      ...all.setting.source,
      async versions(repositories) {
        asked += 1;
        return isGone ? new Map() : adapters.code.versions(repositories);
      },
      save: async () => "moved",
    };
    const { code, refresh } = createIndexed({ ...all.setting, source });
    await refresh();
    isGone = true;
    asked = 0;
    const itself = await code.toPress?.("sam");
    if (!itself || itself === "too-many") throw new Error("Too many");
    await itself.read();
    expect((await itself.versions([repository])).size).toBe(1);
    expect(asked).toBe(0);
    const edit: Edit = { kind: "live", repository, version: "photos", live: "notes" };
    expect(await itself.save({ edit, base: "", pressed })).toBe("moved");
    expect((await itself.versions([repository])).size).toBe(0);
    expect(asked).toBe(1);
  });

  it("are still followed after another press, while one of them moves", async () => {
    const all = connect({ files });
    await all.refresh();
    const at = new Date(all.github.time()).toISOString();
    const change: Change = {
      id: "sam.site.4",
      pressed: { ...pressed, at },
      state: "checking",
    };
    await all.setting.kept.keepSaved({ change }, all.github.time());
    const itself = await all.code.toPress?.("sam");
    if (!itself || itself === "too-many") throw new Error("Too many");
    all.calls.length = 0;
    await itself.read();
    expect(all.calls).toEqual(["list"]);
    all.github.wait(11_000);
    await all.code.read();
    expect(all.behind).toHaveBeenCalled();
  });

  it("stay as they were while GitHub does not give them, and the rest goes on", async () => {
    const all = connect({ files });
    let isAway = false;
    const source = {
      ...all.setting.source,
      versions: async (repositories: readonly string[]) => {
        if (isAway) throw new Error("away");
        return adapters.code.versions(repositories);
      },
    };
    const { code, refresh } = createIndexed({ ...all.setting, source });
    await refresh();
    isAway = true;
    all.github.push(kim);
    await refresh();
    const repository = "code.example.com/lea/storefront";
    expect(await code.versions([repository])).toEqual(await adapters.code.versions([repository]));
    expect((await code.read()).documents.has("people/kim.yaml")).toBe(true);
  });

  it("do not stop the rest when one change that waits cannot be read", async () => {
    const all = connect({ files });
    await all.refresh();
    const change: Change = { id: "sam.site.4", pressed, state: "checking" };
    await all.setting.kept.keepSaved({ change }, all.github.time());
    const source = {
      ...all.setting.source,
      change: async () => {
        throw new Error("away");
      },
    };
    const { code, refresh } = createIndexed({ ...all.setting, source });
    all.github.push(kim);
    await refresh();
    expect(await code.change("sam.site.4")).toMatchObject({ state: "checking" });
    expect((await code.read()).documents.has("people/kim.yaml")).toBe(true);
  });
});
