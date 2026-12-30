import type { Edit, Pressed } from "@atrium/core";
import { describe, expect, it } from "vitest";
import {
  keepsTheContractOfVersions,
  keepsTheContractOfVersionsThatWait,
  type VersionsStart,
} from "../contract.ts";
import { connectToMany, postTo } from "./client.ts";
import { exampleGitHub, type GitHubStart } from "./example-github.test-support.ts";
import { createGitHub, type Told } from "./index.ts";

const site = "github.com/sam/site";
const other = "github.com/sam/other";
const bot = "atrium[bot]";
const checks = ["types"];

const belonging = (name: string, projects: string, kind = "Repository") => `
apiVersion: atrium.gsuquet.com/v1alpha1
kind: ${kind}
metadata:
  name: ${name}
spec:
  projects: ${projects}
`;
const named = ".github/atrium.yaml";
const workflow = ".github/workflows/ci.yml";

type Example = ReturnType<typeof exampleGitHub>;

function proposeIn(github: Example, branch: string, files: Record<string, string>, title: string) {
  github.branch(branch);
  github.push(files, title, branch);
  return github.propose({ branch, title });
}

function landIn(github: Example, branch: string, files: Record<string, string>, title: string) {
  const { number } = proposeIn(github, branch, files, title);
  github.finishChecks(String(number));
  github.mergeByHand(number);
}

function repositoryWith(address: string, rules: GitHubStart = {}) {
  const [, name = ""] = address.split("/");
  const github = exampleGitHub({
    address,
    checks,
    files: { [named]: belonging(name, "[garden]"), [workflow]: "one", "index.html": "start" },
    ...rules,
  });
  landIn(github, "hello", { "index.html": "hello", "old.html": "old" }, "feat: say hello");
  landIn(github, "notes", { "index.html": "notes" }, "feat: add notes");
  const { number } = proposeIn(github, "photos", { "photos.html": "sea" }, "feat: add photos");
  github.finishChecks(String(number));
  return github;
}

function start(rules: GitHubStart = {}) {
  const place = repositoryWith("sam/site", rules);
  const another = repositoryWith("sam/other");
  const told: Told[] = [];
  const written: string[] = [];
  const projects = exampleGitHub({
    beside: [place, another],
    checks,
    people: {
      read: { login: bot, rights: "read" },
      write: { login: bot, rights: "merge", repositories: ["projects"] },
      "write sam/site": { login: bot, rights: "merge", repositories: ["site"] },
      "write sam/other": { login: bot, rights: "merge", repositories: ["other"] },
    },
  });
  const { code, lately } = createGitHub({
    token: "read",
    tokenToWrite: "write",
    components: {
      token: "read",
      tokenToWriteIn(address) {
        written.push(address);
        return `write ${address}`;
      },
    },
    repository: "example/projects",
    alone: true,
    fetch: projects.fetch,
    tell: (one) => void told.push(one),
    pause: async () => {},
    now: place.time,
  });
  const settle = (id: string, failed?: string) => {
    const [, name, number = id] = id.split(".");
    const places: Record<string, Example> = { site: place, other: another };
    (places[name ?? ""] ?? projects).finishChecks(number, failed);
  };
  const readVersions = async (repositories: readonly string[]) => {
    const all = [...(await code.versions(repositories))];
    return {
      found: all.flatMap(([name, { isUnread }]) => (isUnread ? [] : [name])),
      unread: all.flatMap(([name, { isUnread }]) => (isUnread ? [name] : [])),
    };
  };
  const versions = async (repository = site) => (await code.versions([repository])).get(repository);
  const move = async (kind: "live" | "back", version = "", more: Partial<Pressed> = {}) => {
    const live = (await versions())?.live?.id ?? "";
    const edit: Edit = { kind, repository: site, version, live };
    return code.save({ edit, base: "", pressed: { ...pressed, ...more } });
  };
  return {
    place,
    another,
    projects,
    code,
    lately,
    readVersions,
    told,
    written,
    settle,
    versions,
    move,
  };
}

const pressed: Pressed = {
  path: "live",
  answers: { what: "site" },
  by: "sam",
  at: "2026-12-29T12:00:00Z",
  project: "garden",
  things: ["live:site"],
  summary: "Put photos live on site",
  steps: ["The main branch is built", "site runs photos"],
  done: { title: "photos is live on site", rows: [] },
  stays: "Live went on running notes",
  undo: { never: "It is new" },
};
const asked = { by: "sam", projects: [], repositories: [site, other], last: 50 };

const begin = (): VersionsStart => {
  const { code, settle, place } = start();
  proposeIn(place, "clash", { "index.html": "clash" }, "feat: clash").conflicts = true;
  return { adapters: { code }, settle, repository: site, another: other };
};

keepsTheContractOfVersions("GitHub", begin);
keepsTheContractOfVersionsThatWait("GitHub", begin);
keepsTheContractOfVersions("GitHub, with the key of a person, without checks", () => {
  const rules = { checks: [], people: { mine: { login: "sam", rights: "merge" } } } as const;
  const another = repositoryWith("sam/other", rules);
  const place = repositoryWith("sam/site", rules);
  proposeIn(place, "clash", { "index.html": "clash" }, "feat: clash").conflicts = true;
  const projects = exampleGitHub({ ...rules, beside: [place, another] });
  const { code } = createGitHub({
    token: "mine",
    components: { token: "mine", tokenToWriteIn: () => "mine" },
    repository: "example/projects",
    fetch: projects.fetch,
    pause: async () => {},
    now: place.time,
  });
  const settle = () => {};
  return { adapters: { code }, settle, repository: site, another: other };
});

describe("The versions of a repository on GitHub", () => {
  it("names each version after its branch, and a commit without one after itself", async () => {
    const { versions, place } = start();
    const first = place.head();
    place.push({ "index.html": "by hand" }, "fix: a typo\n\nLong story");
    const direct = place.head()?.oid ?? "";
    expect(await versions()).toMatchObject({
      live: { id: direct, name: direct.slice(0, 7), note: "fix: a typo" },
      older: [
        {
          id: expect.not.stringContaining(first?.oid ?? ""),
          name: "notes",
          note: "feat: add notes",
        },
        { name: "hello", note: "feat: say hello" },
        { note: "Start" },
      ],
    });
  });

  it("counts only what was live, not each commit inside a branch", async () => {
    const { versions, place } = start();
    const branch = proposeIn(place, "steps", { "a.html": "1" }, "feat: two steps");
    const step = place.push({ "a.html": "1" }, "one step");
    place.finishChecks(String(branch.number));
    branch.brought = [step.oid];
    place.mergeByHand(branch.number);
    const { live, older } = (await versions()) ?? {};
    expect([live, ...(older ?? [])].map((one) => one?.name)).toEqual([
      "steps",
      "notes",
      "hello",
      expect.any(String),
    ]);
  });

  it("leaves out what no branch of its own waits to go live", async () => {
    const { versions, place } = start();
    place.branch("draft");
    place.push({ a: "1" }, "Draft", "draft");
    place.propose({ branch: "draft", isDraft: true });
    place.propose({ branch: "draft", fromAFork: true });
    place.propose({ branch: "draft", into: "photos" });
    place.branch("atrium/one");
    place.push({ a: "1" }, "One", "atrium/one");
    place.propose({ branch: "atrium/one" });
    expect((await versions())?.previews.map(({ name }) => name)).toEqual(["photos"]);
  });

  const previewAfter = async (change: (place: Example) => void) => {
    const { versions, place } = start();
    change(place);
    return (await versions())?.previews[0];
  };
  const waiting = (place: Example) => {
    const found = place.pulls.at(-1);
    if (!found) throw new Error("Nothing waits");
    return found;
  };

  it("says whether the checks of a preview passed", async () => {
    const again = (conclusion: string | null) => (place: Example) =>
      void waiting(place).checks.push({ name: "types", conclusion, startedAt: "2027" });
    expect(await previewAfter(() => {})).toMatchObject({ checks: "passed", fits: true });
    expect(await previewAfter(again(null))).toMatchObject({ checks: "running" });
    expect(await previewAfter(again("FAILURE"))).toMatchObject({ checks: "failed" });
    const none = (place: Example) => {
      waiting(place).checks = [];
    };
    expect(await previewAfter(none)).toMatchObject({ checks: "running" });
  });

  it("says that a preview does not fit once something else went live, until it is up to date", async () => {
    const { versions, place } = start();
    place.push({ "index.html": "by hand" });
    expect((await versions())?.previews[0]).toMatchObject({ fits: false });
    const { number } = waiting(place);
    waiting(place).tried = place.head()?.oid;
    expect((await versions())?.previews[0]).toMatchObject({ fits: false });
    place.updateBranch(String(number));
    expect((await versions())?.previews[0]).toMatchObject({ fits: true });
  });

  it("does not fit when GitHub finds a conflict, and waits while GitHub still tries", async () => {
    const conflict = (place: Example) => {
      waiting(place).conflicts = true;
    };
    expect(await previewAfter(conflict)).toMatchObject({ fits: false, checks: "passed" });
    const trying = (place: Example) => {
      waiting(place).tried = undefined;
    };
    expect(await previewAfter(trying)).toMatchObject({ checks: "running" });
  });

  it("shows the address of a preview, only when it is one that a browser may open", async () => {
    const deployed =
      (state: string, ...address: (string | null)[]) =>
      (place: Example) =>
        place.deploy("photos", state, ...address);
    expect(await previewAfter(() => {})).not.toHaveProperty("works");
    for (const [given, address] of [
      ["https://photos.example.com", "photos.example.com"],
      ["https://photos.example.com/", "photos.example.com"],
      ["https://photos.example.com/docs/?next=/", "photos.example.com/docs/?next=/"],
    ] as const) {
      expect(await previewAfter(deployed("SUCCESS", given))).toMatchObject({
        works: true,
        address,
      });
    }
    const misleading = "https://photos.example.com@example.org";
    for (const wrong of ["javascript:x", "http://photos.example.com", misleading, "photos", null]) {
      expect(await previewAfter(deployed("SUCCESS", wrong))).not.toHaveProperty("address");
    }
    expect(await previewAfter(deployed("FAILURE"))).toMatchObject({ works: false });
    expect(await previewAfter(deployed("IN_PROGRESS"))).toMatchObject({ checks: "running" });
    expect(await previewAfter(deployed("INACTIVE"))).toMatchObject({ checks: "passed" });
  });
});

describe("The small file that names the projects of a repository", () => {
  it.each([
    ["is missing", undefined],
    ["is not good YAML", "spec: ["],
    ["is empty", ""],
    ["has no list", belonging("site", "garden")],
    ["is of another kind", belonging("site", "[garden]", "Project")],
    [
      "is written as a file of the projects",
      belonging("site", "[garden]").replace("atrium.gsuquet.com", "platform.gsuquet.com"),
    ],
    ["is the one of another repository", belonging("other", "[garden]")],
    ["names another project", belonging("site", "[shop]")],
    ["has a name that is no text", belonging("{ toString: 1, valueOf: 1 }", "[garden]")],
    ["is longer than GitHub gives", `${belonging("site", "[garden]")}#${"x".repeat(520_000)}`],
    ["names no text", belonging("site", "[1, {garden: garden}]")],
  ])("opens nothing when it %s", async (_, text) => {
    const files = { "index.html": "start", ...(text === undefined ? {} : { [named]: text }) };
    const { versions, move, place, written } = start({ files });
    const found = await versions();
    expect(found?.belongsTo.projects).not.toContain("garden");
    expect(found?.belongsTo.file).toBe(named);
    const before = place.head();
    expect(await move("live", found?.previews[0]?.id)).toBe("refused");
    expect(await move("back", found?.older[0]?.id)).toBe("refused");
    expect(place.head()).toEqual(before);
    expect(written).toEqual([]);
  });

  it("counts on the main branch only, not on the branch that waits", async () => {
    const { versions, move, place } = start({
      files: { [named]: belonging("site", "[shop]"), "index.html": "start" },
    });
    place.push({ [named]: belonging("site", "[garden]") }, "Mine", "photos");
    place.finishChecks("3");
    expect(await move("live", (await versions())?.previews[0]?.id)).toBe("refused");
  });
});

describe("What Atrium opens", () => {
  it("leaves out what is not on GitHub, not there, renamed or its own", async () => {
    const { code, place, told } = start();
    place.rename("sam/old-site");
    const wanted = [
      "github.com/sam/old-site",
      "github.com/sam/nothing",
      "github.com/sam/site/tree/main",
      "github.com/example/projects",
      "code.example.com/sam/site",
      "github.com/sam",
      "sam/site",
    ];
    expect((await code.versions(wanted)).size).toBe(0);
    expect([...(await code.versions([...wanted, site])).keys()]).toEqual([site]);
    expect(told.some(({ fault }) => fault?.includes("Could not resolve"))).toBe(true);
    for (const repository of wanted) {
      const edit: Edit = { kind: "live", repository, version: "1", live: "2" };
      expect(await code.save({ edit, base: "", pressed })).toBe("refused");
    }
  });

  it("asks once for many repositories", async () => {
    const { code, told } = start();
    const many = Array.from({ length: 19 }, (_, index) => `github.com/sam/site-${index}`);
    expect((await code.versions([...many, site])).size).toBe(1);
    expect(told.filter(({ doing }) => doing === "versions")).toHaveLength(1);
  });

  it("finds a repository whatever its capital letters", async () => {
    const { versions } = start();
    expect((await versions("github.com/Sam/Site"))?.live?.name).toBe("notes");
  });
});

describe("Put it live", () => {
  it("merges the branch itself, and says in Git what was pressed", async () => {
    const { place, versions, move, code, written } = start();
    const { id = "" } = (await versions())?.previews[0] ?? {};
    expect(await move("live", id)).toEqual({ id: "sam.site.3" });
    expect(place.pulls[2]).toMatchObject({ state: "MERGED" });
    const [headline, , record] = place.head()?.message.split("\n") ?? [];
    expect(headline).toBe("feat: add photos (#3)");
    expect(record).toBe(`Atrium-Change: ${JSON.stringify(pressed)}`);
    expect(written).toEqual(["sam/site"]);
    expect(await code.change("sam.site.3")).toEqual({
      id: "sam.site.3",
      pressed,
      state: "merged",
      at: expect.any(String),
      revision: place.head()?.oid,
      repository: site,
    });
  });

  it("stops when the preview has another commit by now", async () => {
    const { place, versions, move } = start();
    const { id = "" } = (await versions())?.previews[0] ?? {};
    place.push({ "photos.html": "mountain" }, "Another photo", "photos");
    expect(await move("live", id)).toBe("moved");
    expect(place.file("photos.html")).toBeUndefined();
  });

  it.each([
    ["pushes to the branch", (place: Example) => place.push({ x: "1" }, "More", "photos")],
    ["changes main", (place: Example) => place.push({ x: "1" })],
  ])("stops when somebody %s at the last moment", async (_, change) => {
    const { place, projects, versions, move } = start();
    const { id = "" } = (await versions())?.previews[0] ?? {};
    projects.beforeNext("mergePullRequest", () => void change(place));
    expect(await move("live", id)).toBe("moved");
    expect(place.pulls[2]).toMatchObject({ state: "OPEN" });
    expect(place.file("photos.html")).toBeUndefined();
  });

  it("knows that it is live when only the answer was lost", async () => {
    const { projects, versions, move } = start();
    const { id = "" } = (await versions())?.previews[0] ?? {};
    projects.loseNextAnswer("mergePullRequest");
    expect(await move("live", id)).toEqual({ id: "sam.site.3" });
    expect((await versions())?.live).toMatchObject({ id, name: "photos" });
  });

  it.each([
    ["FORBIDDEN", "Resource not accessible by integration"],
    ["UNPROCESSABLE", "refusing to allow a GitHub App to create or update workflow"],
  ])("is refused when GitHub does not let Atrium do it: %s", async (type, message) => {
    const { place, projects, versions, move } = start();
    const { id = "" } = (await versions())?.previews[0] ?? {};
    projects.refuseNext("mergePullRequest", type, message);
    expect(await move("live", id)).toBe("refused");
    expect(place.pulls[2]).toMatchObject({ state: "OPEN" });
  });

  it("tries again when GitHub is not ready yet, and leaves the branch alone when it gives up", async () => {
    const { place, projects, versions, move } = start();
    const { id = "" } = (await versions())?.previews[0] ?? {};
    projects.refuseNext("mergePullRequest", "UNPROCESSABLE", "Try later");
    expect(await move("live", id)).toEqual({ id: "sam.site.3" });
    const second = proposeIn(place, "video", { "video.html": "sea" }, "feat: add a video");
    place.finishChecks(String(second.number));
    const refuse = (left: number) =>
      projects.beforeNext("mergePullRequest", () => {
        if (left > 1) refuse(left - 1);
        throw new Error("Not today");
      });
    refuse(3);
    await expect(move("live", second.head)).rejects.toThrow("Not today");
    expect(second).toMatchObject({ state: "OPEN" });
  });

  it.each([
    ["no check is required", { checks: [] }],
    ["changes made side by side could both go in", { upToDate: false }],
    ["the rules are hidden", { hides: "rules" }],
  ] satisfies [string, GitHubStart][])("does nothing when %s", async (_, rules) => {
    const { place, versions, move, written } = start(rules);
    const { id = "" } = (await versions())?.previews[0] ?? {};
    await expect(move("live", id)).rejects.toThrow("sam/site");
    expect(place.file("photos.html")).toBeUndefined();
    expect(written).toEqual([]);
  });
});

describe("Put it live, when it is hard", () => {
  it("does not offer what fits only by chance after a way back", async () => {
    const { place, versions, move, settle } = start();
    const [photos] = (await versions())?.previews ?? [];
    proposeIn(place, "video", { "video.html": "waves" }, "feat: add a video");
    place.finishChecks("4");
    const notes = (await versions())?.live;
    await move("live", photos?.id);
    await move("back", notes?.id);
    settle("sam.site.5");
    const video = (await versions())?.previews.find(({ name }) => name === "video");
    expect(video).toMatchObject({ checks: "passed", fits: false });
    expect(await move("live", video?.id)).toBe("moved");
    place.updateBranch("4");
    place.finishChecks("4");
    expect((await versions())?.previews.find(({ name }) => name === "video")?.fits).toBe(true);
  });

  it("does not say that nothing happened when nobody could look", async () => {
    const { place, projects, versions, move } = start();
    const [photos] = (await versions())?.previews ?? [];
    projects.beforeNext("mergePullRequest", () => {
      place.push({ x: "1" });
      place.stumble();
      throw new Error("lost");
    });
    await expect(move("live", photos?.id)).rejects.toThrow("lost");
  });

  it("finds in the main branch what went live, however late GitHub says so", async () => {
    const { place, projects, versions, move } = start();
    const [photos] = (await versions())?.previews ?? [];
    projects.loseNextAnswer("mergePullRequest");
    place.mergeWithoutMarking();
    expect(await move("live", photos?.id)).toEqual({ id: "sam.site.3" });
    expect(place.file("photos.html")).toBe("sea");
  });

  it("keeps who pressed, whatever the title says", async () => {
    const { place, code, versions, move } = start();
    proposeIn(place, "sly", { "sly.html": "x" }, "Atrium-Change: [skip ci] nobody");
    place.finishChecks("4");
    const sly = (await versions())?.previews.find(({ name }) => name === "sly");
    expect(await move("live", sly?.id)).toEqual({ id: "sam.site.4" });
    expect(await code.change("sam.site.4")).toMatchObject({ pressed: { by: "sam" } });
  });

  it("is refused where no check holds the main branch, and says so before", async () => {
    const { versions, move } = start({ checks: [] });
    const found = await versions();
    expect(found?.isUnguarded).toBe(true);
    await expect(move("live", found?.previews[0]?.id)).rejects.toThrow("sam/site");
    expect((await start().versions())?.isUnguarded).toBeUndefined();
  });
});

describe("A title or a branch of others", () => {
  it("cannot keep the main branch from being built", async () => {
    const { place, move, versions } = start();
    const pull = place.pulls[2];
    if (pull) pull.title = "docs: words [skip ci]";
    await move("live", (await versions())?.previews[0]?.id);
    expect(place.head()?.message).toContain("docs: words (skip ci] (#3)");
    expect(place.head()?.message).not.toContain("[skip ci]");
  });

  it("does not hide a commit that also went into another branch", async () => {
    const { place, versions } = start();
    const { oid } = place.push({ x: "1" }, "By hand");
    place.branch("release-1");
    place.propose({ branch: "release-1", into: "release" });
    const pull = place.pulls.at(-1);
    if (pull)
      Object.assign(pull, {
        state: "MERGED",
        mergeCommit: place.pulls[0]?.mergeCommit,
        brought: [oid],
      });
    expect((await versions())?.live?.id).toBe(oid);
  });
});

describe("A preview that waits for more than checks", () => {
  it("is not ready, and does not go live", async () => {
    const { place, move, versions } = start();
    const pull = place.pulls[2];
    if (pull) pull.asksMore = true;
    const [photos] = (await versions())?.previews ?? [];
    expect(photos).toMatchObject({ checks: "passed", fits: true, asksMore: true });
    expect(await move("live", photos?.id)).toBe("moved");
  });
});

describe("Go back a version", () => {
  it("is refused by a missing right, and not by a limit that passes", async () => {
    const answers: [HeadersInit, string | undefined][] = [
      [{}, "FORBIDDEN"],
      [{ "retry-after": "60" }, undefined],
      [{ "x-ratelimit-remaining": "0" }, undefined],
    ];
    for (const [headers, type] of answers) {
      const fetch = async () => new Response("", { status: 403, headers });
      const post = postTo({ token: "one", fetch });
      await expect(post("tree", "x", {})).rejects.toMatchObject({ type });
    }
  });

  it("brings every file back as it was, except the folder with the checks", async () => {
    const { place, versions, move, settle } = start();
    place.push({ [workflow]: "two", "new.html": "new" }, "feat: more");
    const [, hello] = (await versions())?.older ?? [];
    expect(hello?.name).toBe("hello");
    const saved = await move("back", hello?.id, { path: "back" });
    expect(saved).toEqual({ id: "sam.site.4" });
    expect(place.file("new.html")).toBe("new");
    settle("sam.site.4");
    expect(place.head()?.files).toEqual({
      [named]: belonging("site", "[garden]"),
      [workflow]: "two",
      "index.html": "hello",
      "old.html": "old",
    });
    expect((await versions())?.live).toEqual(hello);
  });

  it("waits for the checks, and stays where it is when one fails", async () => {
    const { code, versions, move, settle } = start();
    const [hello] = (await versions())?.older ?? [];
    const before = await versions();
    await move("back", hello?.id, { path: "back" });
    expect(await code.change("sam.site.4")).toMatchObject({ state: "checking" });
    settle("sam.site.4", "types");
    expect(await code.change("sam.site.4")).toMatchObject({ because: "check", check: "types" });
    expect(await versions()).toEqual(before);
    expect((await code.changes(asked)).map(({ id }) => id)).toEqual(["sam.site.4"]);
  });

  it("can go back to a version from before the small file", async () => {
    const { place, versions, move, settle } = start({ files: { "index.html": "start" } });
    place.push({ [named]: belonging("site", "[garden]") }, "chore: name the project");
    const oldest = (await versions())?.older.at(-1);
    expect(oldest?.note).toBe("Start");
    await move("back", oldest?.id);
    settle("sam.site.4");
    expect(place.head()?.files).toEqual({
      "index.html": "start",
      [named]: belonging("site", "[garden]"),
    });
  });

  it("shows a version that came back once, and under its own name", async () => {
    const { place, versions, move, settle } = start();
    const [hello] = (await versions())?.older ?? [];
    const notes = (await versions())?.live;
    await move("back", hello?.id);
    settle("sam.site.4");
    expect(await move("back", hello?.id)).toBe("moved");
    await move("back", notes?.id);
    settle("sam.site.5");
    const { live, older = [] } = (await versions()) ?? {};
    expect(live).toEqual(notes);
    expect(older.filter(({ id }) => id === hello?.id)).toHaveLength(1);
    expect(place.head()?.message).toContain("Atrium-Version: ");
  });

  it("keeps the name of the version when a person merges it with words of their own", async () => {
    const { place, versions, move } = start();
    const [hello] = (await versions())?.older ?? [];
    await move("back", hello?.id);
    const pull = place.pulls[3];
    if (pull) pull.body = 'Atrium-Version: {"id":"x","name":"another","note":"Not this"}';
    place.finishChecks("4");
    expect((await versions())?.live).toEqual(hello);
  });

  it("writes nothing that tells GitHub to skip the checks", async () => {
    const { place, versions, move } = start();
    landIn(place, "sly", { "sly.html": "x" }, "feat: sly [skip ci]");
    landIn(place, "more", { "more.html": "x" }, "feat: more");
    const sly = (await versions())?.older[0];
    expect(sly?.note).toBe("feat: sly [skip ci]");
    await move("back", sly?.id);
    place.finishChecks("6");
    expect(place.head()?.message).not.toContain("[skip ci]");
    expect((await versions())?.live).toEqual(sly);
  });

  it("stops when something else went live in the meantime", async () => {
    const { place, projects, code, versions, move } = start();
    const [hello] = (await versions())?.older ?? [];
    projects.beforeNext("createRef", () => void place.push({ x: "1" }));
    expect(await move("back", hello?.id)).toBe("moved");
    expect(place.branches().filter((name) => name.startsWith("atrium/"))).toEqual([]);
    expect(await code.changes(asked)).toEqual([]);
  });
});

describe("A repository that is hard to read", () => {
  it("is not taken for closed when GitHub does not say what went wrong", async () => {
    const answer = { data: { r0: null, r1: { name: "other" } }, errors: [{ message: "Sorry" }] };
    const told: string[] = [];
    const ask = connectToMany({
      token: "one",
      fetch: async () => Response.json(answer),
      tell: ({ fault }) => void told.push(fault ?? ""),
    });
    const { found, unread } = await ask("versions", "", {});
    expect(found.get("r1")).toEqual({ name: "other" });
    expect([...unread]).toEqual(["r0"]);
    expect(told).toContain("Sorry");
  });

  it("is not read when the answer is far too long", async () => {
    const fetch = async () => Response.json({ data: { r0: "x".repeat(2_000_000) } });
    await expect(connectToMany({ token: "one", fetch })("versions", "", {})).rejects.toThrow(
      "too much",
    );
  });

  it("does not take the versions of the others with it when its answer is too long", async () => {
    const { place, readVersions } = start();
    const strangers = Array.from({ length: 30 }, (_, index) => `github.com/sam/site-${index}`);
    place.push({ x: "1" }, "A long story. ".repeat(150_000));
    const { found, unread } = await readVersions([site, ...strangers, other]);
    expect(found).toEqual([other]);
    expect(unread).toContain(site);
    expect(unread.length).toBeLessThanOrEqual(1);
  });

  it("leaves out no other for good when several answers are too long", async () => {
    const { place, readVersions } = start();
    const strangers = Array.from({ length: 16 }, (_, index) => `github.com/sam/site-${index}`);
    const capitals = ["github.com/Sam/site", "github.com/sam/Site", "github.com/SAM/site"];
    place.push({ x: "1" }, "A long story. ".repeat(150_000));
    let times = 0;
    for (let round = 0; round < 10; round += 1) {
      const { found } = await readVersions([...capitals, other, ...strangers]);
      times += found.includes(other) ? 1 : 0;
      place.wait(300_000);
    }
    expect(times).toBeGreaterThanOrEqual(5);
  });

  it("asks a few times more at most while GitHub is away", async () => {
    const { projects, readVersions, told } = start();
    const many = Array.from({ length: 40 }, (_, index) => `github.com/sam/site-${index}`);
    projects.goAway();
    expect((await readVersions(many)).unread).toEqual(many);
    expect(told.filter(({ doing }) => doing === "versions").length).toBeLessThanOrEqual(12);
  });

  it("does not lose its versions when GitHub stumbles over it, nor those of the others", async () => {
    const { place, readVersions, code, versions } = start();
    const [photos] = (await versions())?.previews ?? [];
    place.stumble();
    const { found, unread } = await readVersions([site, other]);
    expect(found).toEqual([other]);
    expect(unread).toEqual([site]);
    place.stumble();
    const edit: Edit = { kind: "live", repository: site, version: photos?.id ?? "", live: "" };
    await expect(code.save({ edit, base: "", pressed })).rejects.toThrow("did not answer");
  });

  it("belongs to nobody when its small file is not small", async () => {
    const { place, versions } = start();
    place.push({ [named]: `${belonging("site", "[garden]")}\n#${"x".repeat(10_000)}` });
    expect((await versions())?.belongsTo.projects).toEqual([]);
  });

  it("fills no page with a text that is too long", async () => {
    const { place, versions } = start();
    place.push({ x: "1" }, "A long story. ".repeat(100_000));
    place.deploy("photos", "SUCCESS", `https://example.com/${"x".repeat(100_000)}`);
    expect(JSON.stringify(await versions()).length).toBeLessThan(5000);
  });
});

describe("What moved in a repository", () => {
  const record = `Atrium-Change: ${JSON.stringify(pressed)}`;
  const claimed = 'Atrium-Version: {"id":"x","name":"another","note":"Not this"}';

  it("does not believe a record that Atrium did not write", async () => {
    const { place, code, versions } = start();
    place.branch("forged");
    place.push({ x: "1" }, "Forged", "forged");
    place.propose({ branch: "forged", body: `${record}\n${claimed}` });
    place.finishChecks("4");
    place.mergeByHand(4);
    place.branch("atrium/forged");
    place.push({ x: "2" }, `Forged\n\n${record}`, "atrium/forged");
    place.propose({ branch: "atrium/forged" });
    place.push({ x: "3" }, `Direct\n\n${record}\n${claimed}`);
    expect(await code.changes(asked)).toEqual([]);
    for (const id of ["sam.site.4", "sam.site.5", "sam.site.1", "sam.nothing.1", "sam.site.x"]) {
      expect(await code.change(id)).toBeUndefined();
    }
    const { live, older } = (await versions()) ?? {};
    expect([live?.note, older?.[0]?.name]).toEqual(["Direct", "forged"]);
  });

  it("believes a way back only as far as its own repository goes", async () => {
    const { place, code, move, versions } = start();
    const [hello] = (await versions())?.older ?? [];
    const lies: Partial<Pressed>[] = [
      { project: "shop" },
      { path: "retire" },
      { at: "2099-12-29T12:00:00Z" },
      { stays: "x".repeat(20_000) },
    ];
    for (const [index, lie] of lies.entries()) {
      await move("back", hello?.id);
      const id = `sam.site.${index + 4}`;
      expect(await code.change(id)).toMatchObject({ state: "checking" });
      const pull = place.pulls.at(-1);
      const lying = `Lie\n\nAtrium-Change: ${JSON.stringify({ ...pressed, ...lie })}`;
      const { oid } = place.push({ lie: id }, lying, pull?.branch);
      if (pull) pull.first = oid;
      expect(await code.change(id)).toBeUndefined();
    }
  });

  it("does not follow its pull request into another branch", async () => {
    const { place, code, move, versions } = start();
    const [hello] = (await versions())?.older ?? [];
    await move("back", hello?.id);
    const pull = place.pulls.at(-1);
    if (pull) pull.into = "old";
    expect(await code.change("sam.site.4")).toBeUndefined();
    expect(await code.changes(asked)).toEqual([]);
  });

  it("does not take a person with the name of the App for the App", async () => {
    const { place, code } = start();
    place.branch("forged");
    place.push({ x: "1" }, "Forged", "forged");
    place.propose({ branch: "forged", body: record });
    place.finishChecks("4");
    place.mergeByHand(4, "atrium");
    expect(await code.change("sam.site.4")).toBeUndefined();
  });

  it("lists them with the changes of the projects, the last press first", async () => {
    const { code, versions, move, settle } = start();
    const { revision: base } = await code.read();
    const edit = { kind: "write", documents: { "people/kim.yaml": {} } } as const;
    const first = { ...pressed, at: "2026-12-29T11:00:00Z" };
    await code.save({ edit, base, pressed: first });
    settle("1");
    await move("live", (await versions())?.previews[0]?.id);
    expect((await code.changes(asked)).map(({ id }) => id)).toEqual(["sam.site.3", "1"]);
    expect((await code.changes({ ...asked, last: 1 })).map(({ id }) => id)).toEqual(["sam.site.3"]);
    expect(await code.changes({ ...asked, by: "kim" })).toEqual([]);
  });
});

describe("The last changes, for the index", () => {
  const first = {
    isFirst: true,
    waiting: [],
    settled: async () => [],
    repositories: [site, other],
  };
  const late = 5 * 60_000;

  it("are also those of the repositories of components", async () => {
    const { place, lately, move, versions } = start();
    const [photos] = (await versions())?.previews ?? [];
    await move("live", photos?.id);
    const revision = place.head()?.oid;
    expect((await lately(first)).changes).toMatchObject([
      {
        change: { id: "sam.site.3", state: "merged", revision, repository: site },
        isOpen: false,
      },
    ]);
    expect((await lately({ ...first, repositories: [] })).changes).toEqual([]);
  });

  it("stay there without the versions while those repositories do not answer", async () => {
    const { place, lately, move, versions } = start();
    const [photos] = (await versions())?.previews ?? [];
    await move("live", photos?.id);
    place.stumble(9);
    const waiting = ["7", "sam.site.3"];
    expect(await lately({ ...first, waiting })).toMatchObject({
      ...{ works: true, changes: [], gone: [] },
      unread: ["sam.site.3"],
    });
  });

  it("say which ones they did not look at, and which ones are not there", async () => {
    const { lately } = start();
    const waiting = ["sam.site.1", "sam.site.999", "sam.gone.4"];

    expect((await lately({ ...first, waiting })).unread).toEqual(["sam.gone.4"]);
    expect((await lately({ ...first, waiting, repositories: undefined })).unread).toEqual(waiting);
    expect((await lately({ ...first, waiting, repositories: [] })).unread).toEqual(["sam.gone.4"]);
  });

  it("include a way back that waits, however many came later", async () => {
    const { place, lately, move, versions } = start();
    const [hello] = (await versions())?.older ?? [];
    await move("back", hello?.id);
    for (let made = 0; made < 25; made += 1) place.propose({ branch: "photos" });
    expect((await lately(first)).changes).toEqual([]);
    const { changes, unread } = await lately({ ...first, waiting: ["sam.site.4"] });
    expect(changes).toMatchObject([
      { change: { id: "sam.site.4", state: "checking" }, isOpen: true },
    ]);
    expect(unread).toEqual([]);
  });

  it.each([
    ["whose check failed", "check", (place: Example) => place.finishChecks("4", "types")],
    ["that came late", "moved", (place: Example) => place.push({ "a.html": "a" })],
  ])("close a way back %s, so that it cannot go in later", async (_, because, stop) => {
    const { place, lately, move, versions, written } = start();
    const [hello] = (await versions())?.older ?? [];
    expect(await move("back", hello?.id)).toEqual({ id: "sam.site.4" });
    stop(place);
    place.wait(late);
    written.length = 0;
    const { changes, tidy } = await lately(first);
    await tidy();
    expect(changes).toMatchObject([
      { change: { id: "sam.site.4", state: "stopped", because }, isOpen: true },
    ]);
    expect(place.pulls.map(({ state }) => state)).toEqual(["MERGED", "MERGED", "OPEN", "CLOSED"]);
    expect(place.branches()).toContain("photos");
    expect(place.branches().filter((name) => name.startsWith("atrium/"))).toEqual([]);
    expect(written).toEqual(["sam/site"]);
    expect((await lately(first)).changes).toEqual(
      changes.map((one) => ({ ...one, isOpen: false })),
    );
  });
});

it("still shows the versions when GitHub hides where they were deployed", async () => {
  const { versions } = start({ hides: "deployments" });
  const [photos] = (await versions())?.previews ?? [];
  expect(photos).toMatchObject({ name: "photos", checks: "passed", fits: true });
  expect(photos).not.toHaveProperty("address");
});
