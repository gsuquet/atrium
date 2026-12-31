import { type Change, type Code, type Edit, type Pressed, unreadVersions } from "@atrium/core";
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
import type { FoundChange } from "./d1.ts";
import { exampleDatabase } from "./example-database.test-support.ts";
import { createIndexed, keptInD1, type Setting } from "./index.ts";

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
      changes: (await source.changes(everything)).map((change) => ({
        change,
        isOpen: change.state === "checking",
      })),
      gone: [],
      unread: [],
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

it("reads the files again with the timer, for a new Atrium that reads them differently", async () => {
  const all = connect();
  all.github.push(kim);
  const read = async () => ({ ...(await all.gitHub.read()), documents: new Map() });
  await createIndexed({ ...all.setting, source: { ...all.gitHub, read } }).refresh();
  expect((await all.code.read()).documents.size).toBe(0);
  await all.refresh({ readsFiles: true });
  expect((await all.code.read()).documents.has("people/kim.yaml")).toBe(true);
});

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
    expect(all.calls).toEqual(["list", "follow"]);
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

  it("is kept however long the answers of a person are, and the newest are listed", async () => {
    const all = connect({});
    await all.refresh();
    for (let made = 0; made < 6; made += 1) {
      await press(all, { answers: { name: "a".repeat(150_000) } });
    }
    await all.refresh();
    const listed = await all.code.changes(mine);
    expect(listed.map(({ id }) => id)).toEqual(["6", "5", "4"]);
    expect(await all.code.change("1")).toMatchObject({ state: "merged" });
  });

  it("is looked for soon when nobody knows if it was saved", async () => {
    const all = connect();
    await all.refresh();
    const save: typeof all.gitHub.save = async (proposal) => {
      await all.gitHub.save(proposal);
      throw new Error("The answer was lost");
    };
    const { code, catchUp } = createIndexed({ ...all.setting, source: { ...all.gitHub, save } });
    await expect(press({ ...all, code })).rejects.toThrow("lost");
    all.github.wait(11_000);
    await code.read();
    expect(all.behind).toHaveBeenCalledWith("page");
    await catchUp();
    expect(await code.changes(mine)).toHaveLength(1);
  });

  it("is looked for at once when the index could not keep it", async () => {
    const all = connect();
    await all.refresh();
    const keepSaved = () => Promise.reject(new Error("away"));
    const { code } = createIndexed({ ...all.setting, kept: { ...all.setting.kept, keepSaved } });
    expect(await press({ ...all, code })).toEqual({ id: "1" });
    expect(all.behind).toHaveBeenCalledWith("press");
  });

  it("shows that it went in after somebody closed it and opened it again", async () => {
    const all = connect();
    await all.refresh();
    await press(all);
    const [pull] = all.github.pulls;
    if (pull) pull.state = "CLOSED";
    await all.refresh();
    expect(await all.code.change("1")).toMatchObject({ because: "closed" });
    if (pull) pull.state = "OPEN";
    all.github.finishChecks("1");
    await all.refresh();
    expect(await all.code.change("1")).toMatchObject({ state: "merged" });
  });

  it("is still followed when GitHub does not list it yet", async () => {
    const all = connect();
    await all.refresh();
    await press(all);
    const lately: typeof all.setting.lately = async () => ({
      ...{ revision: "r", works: true, changes: [], gone: [], unread: [] },
      tidy: async () => {},
    });
    await createIndexed({ ...all.setting, lately }).refresh();
    all.github.wait(11_000);
    await all.code.read();
    expect(all.behind).toHaveBeenCalledWith("page");
    expect(await all.code.change("1")).toMatchObject({ state: "checking" });
  });

  it("goes away when Git no longer knows it, and holds up no other", async () => {
    const all = connect();
    await all.refresh();
    const { kept } = all.setting;
    const at = new Date(all.github.time()).toISOString();
    for (let id = 900; id < 930; id += 1) {
      const change: Change = { id: String(id), pressed: { ...pressed, at }, state: "checking" };
      await kept.keepSaved({ change }, all.github.time());
    }
    all.github.wait(minutes(10));
    await all.refresh();
    expect(await all.code.change("900")).toBeDefined();
    all.github.wait(minutes(10));
    await press(all);
    all.github.finishChecks("1");
    await all.refresh();
    expect(await all.code.change("1")).toMatchObject({ state: "merged" });
    expect(await all.code.change("900")).toBeUndefined();
    expect(await all.code.changes(mine)).toHaveLength(1);
  });

  it("that stopped is closed and followed, also behind many pull requests of others", async () => {
    const all = connect();
    await all.refresh();
    await press(all);
    all.github.branch("by-hand");
    for (let made = 0; made < 350; made += 1) all.github.propose({ branch: "by-hand" });
    all.github.finishChecks("1", "types");
    await all.refresh();
    all.github.wait(minutes(5));
    expect(await all.code.change("1")).toMatchObject({ state: "stopped" });
    await (await all.refresh()).tidy();
    expect(all.github.pulls[0]?.state).toBe("CLOSED");
    await all.refresh();
    expect(await all.code.change("1")).toMatchObject({ because: "check", check: "types" });
  });

  it("shows that it went in after it stopped", async () => {
    const all = connect();
    await all.refresh();
    await press(all);
    all.github.finishChecks("1", "types");
    await all.refresh();
    expect(await all.code.change("1")).toMatchObject({ state: "stopped" });
    all.github.finishChecks("1");
    all.github.branch("by-hand");
    for (let made = 0; made < 150; made += 1) all.github.propose({ branch: "by-hand" });
    await all.refresh();
    expect(await all.code.change("1")).toMatchObject({ state: "merged" });
  });

  it("is not written again when nothing about it is new", async () => {
    const all = connect();
    const sent: number[] = [];
    const keep: typeof all.setting.kept.keep = async (refreshed) => {
      sent.push(refreshed.changes.length);
      await all.setting.kept.keep(refreshed);
    };
    const { refresh } = createIndexed({ ...all.setting, kept: { ...all.setting.kept, keep } });
    await refresh();
    await press(all);
    sent.length = 0;
    await refresh();
    all.github.finishChecks("1");
    await refresh();
    await refresh();
    expect(sent).toEqual([0, 1, 0]);
  });

  it("keeps the reason why it stopped when somebody closes it", async () => {
    const all = connect();
    await all.refresh();
    await press(all);
    all.github.finishChecks("1", "types");
    await all.refresh();
    const [pull] = all.github.pulls;
    if (pull) pull.state = "CLOSED";
    await all.refresh();
    expect(await all.code.change("1")).toMatchObject({ because: "check", check: "types" });
  });
});

describe("What the index keeps", () => {
  const checking: Change = { id: "7", pressed, state: "checking" };
  const stopped: Change = { id: "7", pressed, state: "stopped", because: "stuck" };
  const merged: Change = { id: "7", pressed, state: "merged", at: pressed.at, revision: "r" };
  const refreshed = (askedAt: number, change?: Change) => ({
    ...{ askedAt, isWhole: true, works: true, isMoving: false, gone: [] },
    changes: change ? [{ change, isOpen: change.state !== "merged" }] : [],
  });
  const begin = () => keptInD1(exampleDatabase().kept, place);
  const belongsTo = { projects: [], file: "atrium.yaml" };

  it("is not replaced by a refresh that began earlier", async () => {
    const kept = begin();
    const files = { revision: "new", documents: new Map(), repositories: [] };
    const versions = new Map([["a", { belongsTo, previews: [], older: [] }]]);
    await kept.keep({ ...refreshed(5, checking), files, versions });
    await kept.keep({ ...refreshed(10), versions });
    await kept.keep({
      ...refreshed(7, stopped),
      files: { ...files, revision: "old" },
      versions: new Map([["a", undefined]]),
    });
    expect(await kept.change("7")).toEqual(checking);
    expect((await kept.read()).snapshot?.revision).toBe("new");
    expect(await kept.versions(["a"])).toEqual(versions);
  });

  it("is replaced by an earlier refresh where a later one did not look", async () => {
    const kept = begin();
    const old = { belongsTo, previews: [], older: [] };
    const live = { ...old, live: { id: "1", name: "photos", note: "" } };
    const changes = [{ change: merged, isOpen: false, repository: "a" }];
    await kept.keep({ ...refreshed(5), versions: new Map([["a", old]]) });
    await kept.keep({ ...refreshed(10), isWhole: false, versions: new Map([["b", old]]) });
    await kept.keep({ ...refreshed(7), changes, versions: new Map([["a", live]]) });
    expect(await kept.versions(["a"])).toEqual(new Map([["a", live]]));
    expect(await kept.change("7")).toEqual(merged);
    expect((await kept.read()).state?.readAt).toBe(10);
    await kept.keep({ ...refreshed(6), versions: new Map([["a", old]]) });
    expect(await kept.versions(["a"])).toEqual(new Map([["a", live]]));
  });

  it("fills the tables of an Atrium from before again", async () => {
    const { kept: database } = exampleDatabase();
    await keptInD1(database, place).keep(refreshed(5, merged));
    const old = ["state", "versions"].flatMap((name) => [
      `DROP TABLE ${name}_2`,
      `CREATE TABLE ${name}_1 (place TEXT PRIMARY KEY, another TEXT)`,
    ]);
    await database.batch(old.map((query) => database.prepare(query)));
    const kept = keptInD1(database, place);
    expect(await kept.change("7")).toEqual(merged);
    await kept.keep(refreshed(6));
    expect((await kept.read()).state?.readAt).toBe(6);
  });

  it("is closed once Git says so, also after the change was merged", async () => {
    const kept = begin();
    await kept.keep({ ...refreshed(5), changes: [{ change: merged, isOpen: true }] });
    await kept.keep({ ...refreshed(6), changes: [{ change: merged, isOpen: false }] });
    expect((await kept.before()).changes).toMatchObject([{ isOpen: false }]);
  });

  it("lists the others when one change is too long for the list", async () => {
    const kept = begin();
    const long = { ...merged, id: "8", pressed: { ...pressed, stays: "x".repeat(500_000) } };
    const changes = [long, merged].map((change) => ({ change, isOpen: false }));
    await kept.keep({ ...refreshed(5), changes });
    expect(await kept.changes(mine)).toEqual([merged]);
    expect(await kept.change("8")).toEqual(long);
  });

  it("does not bring back what is gone", async () => {
    const kept = begin();
    await kept.keep(refreshed(5, checking));
    await kept.keep({ ...refreshed(10), gone: ["7"] });
    expect(await kept.changes(mine)).toEqual([]);
    await kept.keep(refreshed(7, checking));
    expect(await kept.change("7")).toBeUndefined();
    expect(await kept.changes(mine)).toEqual([]);
  });

  it("is not removed by a refresh that began earlier", async () => {
    const kept = begin();
    await kept.keep(refreshed(10, checking));
    await kept.keep({ ...refreshed(7), gone: ["7"] });
    expect(await kept.change("7")).toEqual(checking);
  });

  it("remembers the last refresh, whichever ends last", async () => {
    const kept = begin();
    await kept.keep(refreshed(10));
    await kept.keep({ ...refreshed(7), works: false });
    expect((await kept.read()).state).toMatchObject({ readAt: 10, works: true });
  });

  it("remembers the last try, so that others wait", async () => {
    const kept = begin();
    await kept.claim(20, 1);
    await kept.keep(refreshed(10));
    expect(await kept.claim(20, 1)).toBe(false);
  });

  it("has the open changes, however many came later", async () => {
    const kept = begin();
    await kept.keep(refreshed(1, checking));
    const at = "2026-12-30T12:00:00Z";
    const changes = Array.from({ length: 320 }, (_, index) => ({
      change: { ...merged, id: String(index + 100), pressed: { ...pressed, at } },
      isOpen: false,
    }));
    await kept.keep({ ...refreshed(2), changes });
    const before = await kept.before();
    expect(before.changes.filter(({ isOpen }) => isOpen)).toMatchObject([{ change: { id: "7" } }]);
    expect(before.changes).toHaveLength(301);
  });

  it("has the repositories that a new Atrium finds in the same files", async () => {
    const kept = begin();
    const files = { revision: "r", documents: new Map(), repositories: [] };
    await kept.keep({ ...refreshed(1), files });
    await kept.keep({ ...refreshed(2), files: { ...files, repositories: ["a"] } });
    expect((await kept.before()).repositories).toEqual(["a"]);
  });

  it("knows that a change was closed, also when it reads the same", async () => {
    const kept = begin();
    await kept.keep(refreshed(5, stopped));
    await kept.keep({ ...refreshed(10), changes: [{ change: stopped, isOpen: false }] });
    expect((await kept.before()).changes).toMatchObject([{ change: stopped, isOpen: false }]);
  });

  it("learns the repository from the press when the refresh came first", async () => {
    const kept = begin();
    await kept.keep(refreshed(5, checking));
    await kept.keepSaved({ change: checking, repository: "a.example/sam/site" }, 6);
    expect(await kept.changes(mine)).toEqual([]);
  });

  it("stays merged, whatever Git answers later", async () => {
    const kept = begin();
    await kept.keep(refreshed(5, merged));
    await kept.keep(refreshed(10, checking));
    expect(await kept.change("7")).toEqual(merged);
  });

  it("moves on when a press came during the refresh", async () => {
    const kept = begin();
    await kept.keep(refreshed(5));
    await kept.keepSaved({ change: checking }, 12);
    await kept.keep(refreshed(10));
    expect((await kept.read()).state?.movedAt).toBe(12);
    await kept.keep(refreshed(15));
    expect((await kept.read()).state?.movedAt).toBe(0);
  });

  it("knows the repository of a change, also when Git does not name it", async () => {
    const kept = begin();
    await kept.keepSaved({ change: checking, repository: "a.example/sam/site" }, 5);
    await kept.keep(refreshed(10, stopped));
    expect(await kept.changes(mine)).toEqual([]);
    const asked = { ...mine, repositories: ["a.example/sam/site"] };
    expect(await kept.changes(asked)).toEqual([stopped]);
  });

  it("is what the refresh found when it saw a change before the press kept it", async () => {
    const kept = begin();
    await kept.keep(refreshed(5, merged));
    await kept.keepSaved({ change: checking }, 6);
    expect(await kept.change("7")).toEqual(merged);
  });

  it("is what the refresh found when a page asked for versions before it", async () => {
    const kept = begin();
    const versions = new Map([["a", { belongsTo, previews: [], older: [] }]]);
    await kept.keep({ ...refreshed(5), versions });
    await kept.keepVersions(new Map([["a", undefined]]), 4);
    expect(await kept.versions(["a"])).toEqual(versions);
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

  it("has a limit for each person and each minute", async () => {
    const all = connect();
    const often = async (person: string) => {
      const found = [];
      for (let time = 0; time < 15; time += 1) found.push(await all.code.toPress?.(person));
      return found.filter((one) => one !== "too-many").length;
    };
    expect(await often("sam")).toBe(10);
    expect(await often("lea")).toBe(10);
    all.github.wait(minutes(1));
    expect(await often("sam")).toBe(10);
  });

  it("has a limit for each person and each hour", async () => {
    const all = connect();
    await all.refresh();
    const often = async (person: string) => {
      const found = [];
      for (let time = 0; time < 70; time += 1) {
        if (time % 10 === 0) all.github.wait(minutes(1));
        found.push(await all.code.toPress?.(person));
      }
      return found.filter((one) => one !== "too-many").length;
    };
    all.github.wait(minutes(60) - (all.github.time() % minutes(60)));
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
    "projects/shop/components/site.yaml": `apiVersion: platform.gsuquet.com/v1alpha1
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

  it("are read behind a page only where a change moves, and everywhere by the timer", async () => {
    const all = connect({ files });
    const one = "code.example.com/lea/storefront";
    const moving = "code.example.com/lea/other";
    const other = {
      "projects/shop/components/other.yaml": files["projects/shop/components/site.yaml"].replace(
        one,
        moving,
      ),
    };
    all.github.push(other);
    const asked: string[][] = [];
    const versions = async (repositories: readonly string[]) => {
      asked.push([...repositories].sort());
      return new Map();
    };
    const source = { ...all.setting.source, versions };
    const { catchUp, refresh } = createIndexed({ ...all.setting, source });
    await refresh();
    const at = new Date(all.github.time()).toISOString();
    const change: Change = { id: "sam.site.4", pressed: { ...pressed, at }, state: "checking" };
    await all.setting.kept.keepSaved({ change, repository: moving }, all.github.time());
    all.github.wait(11_000);
    await catchUp();
    await refresh();
    expect(asked).toEqual([[moving, one], [moving], [moving, one]]);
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

  it("keep the change that nobody could look at, and do not follow it forever", async () => {
    const all = connect({ files });
    await all.refresh();
    const at = new Date(all.github.time()).toISOString();
    const change: Change = { id: "sam.site.4", pressed: { ...pressed, at }, state: "checking" };
    await all.setting.kept.keepSaved({ change }, all.github.time());
    all.github.wait(minutes(5));
    await all.refresh();
    expect((await all.setting.kept.read()).state?.movedAt).toBeGreaterThan(0);
    all.github.wait(minutes(15));
    await all.refresh();
    expect(await all.code.change("sam.site.4")).toMatchObject({ state: "checking" });
    expect((await all.setting.kept.read()).state?.movedAt).toBe(0);
    all.github.wait(minutes(30 * 24 * 60));
    await all.refresh();
    expect(await all.code.change("sam.site.4")).toBeUndefined();
  });

  it("keep the row of a repository that GitHub did not answer about", async () => {
    const all = connect({ files });
    const repository = "code.example.com/lea/storefront";
    await createIndexed({ ...all.setting, source: adapters.code }).refresh();
    const before = await all.setting.kept.versions([repository]);
    const versions = async () => new Map([[repository, unreadVersions]]);
    await createIndexed({ ...all.setting, source: { ...adapters.code, versions } }).refresh();
    expect(await all.setting.kept.versions([repository])).toEqual(before);
  });
});

describe("A change of versions", () => {
  const one = "code.example.com/lea/one";
  const two = "code.example.com/lea/two";
  const component = (name: string) => `apiVersion: platform.gsuquet.com/v1alpha1
kind: Component
metadata: { name: ${name} }
spec: { type: web-app, repository: code.example.com/lea/${name}, runs: cloud }
`;
  const files = {
    "projects/shop/components/one.yaml": component("one"),
    "projects/shop/components/two.yaml": component("two"),
  };

  function follow() {
    const all = connect({ files });
    const asked: string[][] = [];
    const looked: (readonly string[] | undefined)[] = [];
    const answer = { changes: [] as FoundChange[], isAway: false };
    const lately: Setting["lately"] = async ({ repositories, waiting }) => {
      const { revision } = await all.setting.source.read();
      looked.push(repositories);
      return {
        ...{ revision, works: true, gone: [], tidy: async () => {} },
        changes: repositories ? answer.changes : [],
        unread: repositories ? [] : waiting,
      };
    };
    const versions: Code["versions"] = async (repositories) => {
      asked.push([...repositories].sort());
      if (answer.isAway) throw new Error("away");
      return new Map();
    };
    const at = new Date(all.github.time()).toISOString();
    const checking: Change = { id: "lea.two.4", pressed: { ...pressed, at }, state: "checking" };
    const merged: Change = { ...checking, state: "merged", at, revision: "r", repository: two };
    const indexed = createIndexed({
      ...all.setting,
      source: { ...all.setting.source, versions },
      lately,
    });
    const isMoving = async () => ((await all.setting.kept.read()).state?.movedAt ?? 0) > 0;
    const pageLater = () => {
      all.github.wait(11_000);
      return indexed.catchUp();
    };
    return { ...all, ...indexed, asked, looked, answer, checking, merged, isMoving, pageLater };
  }

  it("is followed in its repository, also when only a refresh found it", async () => {
    const { refresh, answer, checking, merged, asked, code, pageLater } = follow();
    await refresh();
    answer.changes = [{ change: checking, isOpen: true, repository: two }];
    await pageLater();
    answer.changes = [{ change: merged, isOpen: false, repository: two }];
    await pageLater();
    expect(asked).toEqual([[one, two], [one, two], [two]]);
    expect(await code.change("lea.two.4")).toEqual(merged);
  });

  it("is found by the first refresh of an empty index", async () => {
    const { refresh, answer, merged, looked, code } = follow();
    answer.changes = [{ change: merged, isOpen: false, repository: two }];
    await refresh();
    expect(looked).toEqual([[one, two]]);
    expect(await code.change("lea.two.4")).toEqual(merged);
  });

  it("stays after a day when a press did not look at it", async () => {
    const { refresh, answer, checking, code, github } = follow();
    answer.changes = [{ change: checking, isOpen: true, repository: two }];
    await refresh();
    github.wait(minutes(25 * 60));
    const itself = await code.toPress?.("sam");
    if (!itself || itself === "too-many") throw new Error("Too many");
    await itself.read();
    expect(await code.change("lea.two.4")).toEqual(checking);
  });

  it("moves until its versions were read and Git closed it", async () => {
    const { refresh, answer, checking, merged, isMoving, pageLater } = follow();
    answer.changes = [{ change: checking, isOpen: true, repository: two }];
    await refresh();
    answer.changes = [{ change: merged, isOpen: true, repository: two }];
    await pageLater();
    expect(await isMoving()).toBe(true);
    answer.changes = [{ change: merged, isOpen: false, repository: two }];
    answer.isAway = true;
    await pageLater();
    expect(await isMoving()).toBe(true);
    answer.isAway = false;
    await pageLater();
    expect(await isMoving()).toBe(false);
  });

  it("is still followed when a press comes before its versions were read", async () => {
    const { refresh, answer, checking, merged, isMoving, pageLater, code } = follow();
    answer.changes = [{ change: checking, isOpen: true, repository: two }];
    await refresh();
    answer.changes = [{ change: merged, isOpen: false, repository: two }];
    answer.isAway = true;
    await pageLater();
    const itself = await code.toPress?.("sam");
    if (!itself || itself === "too-many") throw new Error("Too many");
    await itself.read();
    expect(await isMoving()).toBe(true);
  });

  it("is followed under the name that the files give its repository", async () => {
    const { refresh, answer, merged, asked, isMoving, pageLater, checking } = follow();
    const capital = "code.example.com/Lea/Two";
    answer.changes = [{ change: checking, isOpen: true, repository: capital }];
    await refresh();
    answer.changes = [
      { change: { ...merged, repository: capital }, isOpen: false, repository: capital },
    ];
    await pageLater();
    expect(asked).toEqual([[one, two], [two]]);
    expect(await isMoving()).toBe(false);
  });

  it("is known to have ended, however many came later", async () => {
    const all = follow();
    await all.refresh();
    const old = { ...all.merged, pressed: { ...pressed, at: "2026-01-01T12:00:00Z" } };
    const later = Array.from({ length: 300 }, (_, index) => ({
      ...all.merged,
      id: `lea.one.${index}`,
    }));
    const changes = [old, ...later].map((change) => ({ change, isOpen: false }));
    const askedAt = all.github.time();
    await all.setting.kept.keep({
      ...{ askedAt, isWhole: true, works: true, isMoving: false, gone: [] },
      changes,
    });
    let ended: unknown;
    const lately: Setting["lately"] = async ({ settled }) => {
      ended = await settled(["lea.two.4", "lea.one.299", "lea.two.5"]);
      const { revision } = await all.setting.source.read();
      return { revision, works: true, changes: [], gone: [], unread: [], tidy: async () => {} };
    };
    await createIndexed({ ...all.setting, lately }).refresh();
    expect(ended).toEqual([
      { id: "lea.one.299", isMerged: true },
      { id: "lea.two.4", isMerged: true },
    ]);
  });

  it("does not make a page say that nobody has access when nobody answered", async () => {
    const all = follow();
    await all.refresh();
    const versions = vi.fn(async () => new Map([["code.example.com/new", unreadVersions]]));
    const source = { ...all.setting.source, versions };
    const { code } = createIndexed({ ...all.setting, source });
    const found = await code.versions([one, "code.example.com/new"]);
    expect(found).toEqual(new Map([["code.example.com/new", unreadVersions]]));
    expect(await code.versions([one, "code.example.com/new"])).toEqual(found);
    expect(versions).toHaveBeenCalledOnce();
    const read = { belongsTo: { projects: [], file: "" }, previews: [], older: [] };
    const again = new Map([["code.example.com/new", read]]);
    await all.setting.kept.keepVersions(again, all.github.time());
    expect(await code.versions(["code.example.com/new"])).toEqual(again);
  });
});
