import type { Pressed, Proposal } from "@atrium/core";
import { describe, expect, it } from "vitest";
import {
  keepsTheContractOf,
  keepsTheContractOfChecks,
  keepsTheContractOfCode,
  keepsTheContractOfSignIn,
  type Start,
} from "../contract.ts";
import { exampleGitHub, type GitHubStart } from "./example-github.test-support.ts";
import { createGitHub, type Told } from "./index.ts";

const repository = "example/projects";
const key = "key-of-sam";

function connect(start?: GitHubStart, token = key) {
  const github = exampleGitHub(start);
  const told: Told[] = [];
  const pauses: number[] = [];
  const { code, visitor } = createGitHub({
    token,
    repository,
    fetch: github.fetch,
    tell: (one) => void told.push(one),
    pause: async (milliseconds) => void pauses.push(milliseconds),
    now: github.time,
  });
  return { github, code, visitor, told, pauses };
}

const begin = (start: GitHubStart) => (): Start => {
  const { github, code } = connect(start);
  return { adapters: { code }, settle: github.finishChecks };
};

const waits: GitHubStart = { checks: ["types", "links"] };

keepsTheContractOf("code", connect().code);
keepsTheContractOfCode("GitHub", begin({}));
keepsTheContractOfCode("GitHub, with checks that take time", begin(waits));
keepsTheContractOfChecks("GitHub", begin(waits));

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
const gardenOf = (owner: string) => ({ owner, runs: "home" });

const proposalAt = (base: string, by = "sam"): Proposal => ({
  base,
  edit: { kind: "write", documents: { [garden]: gardenOf(by) } },
  pressed: { ...pressed, by },
});

async function press({ code }: Pick<ReturnType<typeof connect>, "code">) {
  return code.save(proposalAt((await code.read()).revision));
}

const listed = { by: "sam", projects: [], repositories: [], last: 50 };

describe("What GitHub reads", () => {
  it("gives only the files that describe the projects, at one revision", async () => {
    const { github, code } = connect({
      files: {
        "README.md": "# Projects",
        "platform.yaml": "domains: [example.com]\n",
        "people/sam.yaml": "runsPlatform: true\n",
        "people/notes.md": "notes",
        "groups/makers.yaml": "{}\n",
        "people/kim.yml": "{}\n",
        "projects/shop/ci.yml": "{}\n",
        "types/resources/queue.yaml": "name: Queue\n",
        "types/queue.yml": "{}\n",
        "projects/shop/project.yaml": "owner: lea\n",
        "projects/shop/components/web.yaml": "type: web-app\n",
        "projects/shop/components/deep/er.yaml": "type: web-app\n",
        "clusters/home/shop/namespace.yaml": "kind: Namespace\n",
      },
    });
    const { revision, documents } = await code.read();
    expect(revision).toBe(github.head()?.oid);
    expect(Object.fromEntries(documents)).toEqual({
      "platform.yaml": { domains: ["example.com"] },
      "types/resources/queue.yaml": { name: "Queue" },
      "types/queue.yml": {},
      "people/sam.yaml": { runsPlatform: true },
      "groups/makers.yaml": {},
      "people/kim.yml": {},
      "projects/shop/project.yaml": { owner: "lea" },
      "projects/shop/components/web.yaml": { type: "web-app" },
    });
  });

  it("reads a repository that describes nothing yet", async () => {
    expect((await connect().code.read()).documents.size).toBe(0);
  });

  it("gives a file that it cannot read as it is, and still reads the others", async () => {
    const twice = "owner: sam\nowner: lea\n";
    const loop = "owner: &a [*a]\n";
    const long = `owner: sam\nnote: ${"x".repeat(600_000)}\n`;
    const { code } = connect({
      files: {
        "projects/a/project.yaml": twice,
        "projects/b/project.yaml": loop,
        "projects/c/project.yaml": "",
        "projects/d/project.yaml": "\0",
        "projects/e/project.yaml": long,
        "projects/f/project.yaml": "owner: sam\n",
      },
    });
    expect(Object.fromEntries((await code.read()).documents)).toEqual({
      "projects/a/project.yaml": twice,
      "projects/b/project.yaml": loop,
      "projects/c/project.yaml": "",
      "projects/d/project.yaml": "",
      "projects/e/project.yaml": long,
      "projects/f/project.yaml": { owner: "sam" },
    });
  });

  it("gives a file with a number too long to write back as it is", async () => {
    const long = "owner: sam\ncount: 12345678901234567890\n";
    const { code } = connect({
      files: {
        "projects/a/project.yaml": long,
        "projects/b/project.yaml": "days: 1234567890123456\n",
      },
    });
    expect(Object.fromEntries((await code.read()).documents)).toEqual({
      "projects/a/project.yaml": long,
      "projects/b/project.yaml": { days: 1234567890123456 },
    });
  });

  it("asks GitHub once for the whole description", async () => {
    const { code, told } = connect({ files: { "people/sam.yaml": "{}\n" } });
    await code.read();
    expect(told.map(({ doing }) => doing)).toEqual(["read"]);
  });
});

describe("What GitHub writes", () => {
  it("writes a file that a person can read, and says in Git what was pressed", async () => {
    const { github, code } = connect();
    expect(await press({ code })).toEqual({ id: "1" });
    expect(github.file(garden)).toBe("owner: sam\nruns: home\n");
    const [headline, , record] = github.head()?.message.split("\n") ?? [];
    expect(headline).toBe("feat(garden): start a project called garden (#1)");
    expect(record).toBe(`Atrium-Change: ${JSON.stringify(pressed)}`);
    expect(github.pulls[0]).toMatchObject({
      title: "feat(garden): start a project called garden",
      state: "MERGED",
    });
  });

  it("reads its own file again when the same list is in it twice", async () => {
    const { code } = connect();
    const { revision: base } = await code.read();
    const same = ["sam", "lea"];
    const document = { owners: same, members: same };
    const edit = { kind: "write", documents: { [garden]: document } } as const;
    await code.save({ base, edit, pressed });
    expect((await code.read()).documents.get(garden)).toEqual(document);
  });

  it("keeps a long title under the hundred characters that a commit may have", async () => {
    const { github, code } = connect();
    const { revision } = await code.read();
    const summary = `Start ${"a very ".repeat(30)}long project`;
    await code.save({ ...proposalAt(revision), pressed: { ...pressed, summary } });
    const [headline = ""] = github.head()?.message.split("\n") ?? [];
    expect(headline.length).toBeLessThanOrEqual(100);
    expect(headline).toMatch(/^feat\(garden\): start a very .*… \(#1\)$/);
    expect((await code.change("1"))?.pressed.summary).toBe(summary);
  });

  it("needs three calls from the read to the merge", async () => {
    const { code, told } = connect();
    await press({ code });
    expect(told.map(({ doing }) => doing)).toEqual(["read", "propose", "merge"]);
    expect(told.every(({ milliseconds }) => milliseconds >= 0)).toBe(true);
  });

  it("saves without a read before", async () => {
    const { github, code } = connect();
    expect(await code.save(proposalAt(github.head()?.oid ?? ""))).toEqual({ id: "1" });
  });

  it("lets GitHub merge the change itself when it has to wait for checks", async () => {
    const { github, code } = connect(waits);
    await press({ code });
    expect(github.asked).toContain("enablePullRequestAutoMerge");
    expect(github.asked).not.toContain("mergePullRequest");
    github.finishChecks("1");
    expect(github.head()?.message).toContain("feat(garden): start a project called garden (#1)");
  });
});

describe("When something is in the way on GitHub", () => {
  const gone = (github: ReturnType<typeof exampleGitHub>) => {
    expect(github.branches()).toEqual(["main"]);
    expect(github.pulls.every(({ state }) => state !== "OPEN")).toBe(true);
  };

  it.each([
    ["while the change is proposed", "createRef"],
    ["just before it is merged", "mergePullRequest"],
  ] as const)("does not mix with a change made by hand %s", async (_, moment) => {
    const { github, code } = connect();
    github.beforeNext(moment, () => {
      github.push({ "people/kim.yaml": "{}\n" });
      if (moment === "mergePullRequest") throw new Error("Base branch was modified");
    });
    expect(await press({ code })).toBe("moved");
    expect(github.file(garden)).toBeUndefined();
    gone(github);
    expect(await code.change("1")).toMatchObject({ state: "stopped", because: "moved" });
    expect(await code.changes(listed)).toEqual([]);
  });

  it("tries again when GitHub is not ready to merge yet", async () => {
    const { github, code, pauses } = connect();
    github.refuseNext("mergePullRequest", "UNPROCESSABLE", "Base branch was modified");
    expect(await press({ code })).toEqual({ id: "1" });
    expect(await code.change("1")).toMatchObject({ state: "merged" });
    expect(pauses).toHaveLength(1);
  });

  it.each([0, 1, 2])("does not save twice when the answer to merge %i is lost", async (tries) => {
    const { github, code } = connect();
    const lose = (left: number) => {
      if (left === 0) return github.loseNextAnswer("mergePullRequest");
      github.beforeNext("mergePullRequest", () => {
        lose(left - 1);
        throw new Error("Base branch was modified");
      });
    };
    lose(tries);
    expect(await press({ code })).toEqual({ id: "1" });
    expect(github.pulls).toMatchObject([{ state: "MERGED" }]);
  });

  it("knows that its change is in, even before GitHub marks the pull request", async () => {
    const { github, code } = connect();
    github.mergeWithoutMarking();
    github.loseNextAnswer("mergePullRequest");
    expect(await press({ code })).toEqual({ id: "1" });
    const { oid: revision } = github.head() ?? {};
    expect(await code.changes(listed)).toMatchObject([{ state: "merged", revision }]);
    github.push({ "people/kim.yaml": "{}\n" });
    expect(github.pulls).toMatchObject([{ state: "OPEN" }]);
    expect(await code.change("1")).toMatchObject({ state: "merged", revision });
  });

  it("does not ask again when only the answer about waiting for checks is lost", async () => {
    const { github, code } = connect(waits);
    github.loseNextAnswer("enablePullRequestAutoMerge");
    expect(await press({ code })).toEqual({ id: "1" });
    expect(github.asked.filter((one) => one === "enablePullRequestAutoMerge")).toHaveLength(1);
    expect(await code.change("1")).toMatchObject({ state: "checking" });
  });

  it("merges the change itself when the checks are quicker than Atrium", async () => {
    const { github, code } = connect(waits);
    github.beforeNext("enablePullRequestAutoMerge", () => github.finishChecks("1"));
    expect(await press({ code })).toEqual({ id: "1" });
    expect(await code.change("1")).toMatchObject({ state: "merged" });
  });

  it("merges the change itself when only a check that need not pass is not green", async () => {
    const { github, code } = connect(waits);
    github.beforeNext("enablePullRequestAutoMerge", () => {
      github.finishChecks("1");
      throw new Error("Pull request is in unstable status");
    });
    expect(await press({ code })).toEqual({ id: "1" });
    expect(await code.change("1")).toMatchObject({ state: "merged" });
  });

  it("still knows its change when somebody updates the branch", async () => {
    const { github, code } = connect(waits);
    await press({ code });
    github.updateBranch("1");
    expect(await code.change("1")).toMatchObject({ pressed, state: "checking" });
  });

  it("does not merge past the checks when GitHub does not take the wait", async () => {
    const { github, code } = connect(waits);
    github.refuseNext("enablePullRequestAutoMerge", "UNPROCESSABLE", "Required status is expected");
    expect(await press({ code })).toEqual({ id: "1" });
    expect(github.asked).not.toContain("mergePullRequest");
  });

  it("leaves nothing open when the answer to the proposal is lost", async () => {
    const { github, code } = connect();
    github.loseNextAnswer("createPullRequest");
    await expect(press({ code })).rejects.toThrow("lost");
    expect(github.branches()).toEqual(["main"]);
  });

  it("says that a change is stuck when the connection is lost before it could be merged", async () => {
    const { github, code } = connect();
    github.beforeNext("mergePullRequest", () => {
      github.goAway();
      throw new Error("Something went wrong");
    });
    await expect(press({ code })).rejects.toThrow("lost");
    github.comeBack();
    github.wait(50_000);
    expect(await code.change("1")).toMatchObject({ state: "checking" });
    github.wait(20_000);
    expect(await code.change("1")).toMatchObject({ state: "stopped", because: "stuck" });
  });

  it("does not take the commit of another pull request for its own", async () => {
    const { github, code } = connect(waits);
    await press({ code });
    github.push({}, "docs: say more (#12)\n\nSee #1 (#1)");
    expect(await code.change("1")).toMatchObject({ state: "stopped", because: "moved" });
  });

  it("does not take a commit for its own by its number alone", async () => {
    const { github, code } = connect(waits);
    github.push({}, "docs: say more (#1)");
    await press({ code });
    expect(await code.change("1")).toMatchObject({ state: "checking" });
    github.push({}, "docs: say more (#1)");
    expect(await code.change("1")).toMatchObject({ state: "stopped", because: "moved" });
  });

  it("waits for the checks as long as they take", async () => {
    const { github, code } = connect(waits);
    await press({ code });
    github.wait(3_600_000);
    expect(await code.change("1")).toMatchObject({ state: "checking" });
  });

  it("goes on when the key may not see the checks", async () => {
    const { github, code } = connect({ ...waits, hides: "checks" });
    expect(await press({ code })).toEqual({ id: "1" });
    expect(await code.change("1")).toMatchObject({ state: "checking" });
    github.finishChecks("1");
    expect(await code.changes(listed)).toMatchObject([{ state: "merged" }]);
  });

  it("says that a change is stuck when a check failed that the key may not see", async () => {
    const { github, code } = connect({ ...waits, hides: "checks" });
    await press({ code });
    github.finishChecks("1", "types");
    expect(await code.change("1")).toMatchObject({ state: "checking" });
    github.wait(3_700_000);
    expect(await code.change("1")).toMatchObject({ state: "stopped", because: "stuck" });
    github.pulls[0]?.checks.splice(0, 9, { name: "types", conclusion: "ERROR", startedAt: "" });
    expect(await code.change("1")).toMatchObject({ state: "stopped", because: "stuck" });
  });

  it("does not take a change that the key may not see for one that never was", async () => {
    const { code } = connect({ hides: "pull requests" });
    await press({ code });
    await expect(code.change("1")).rejects.toThrow("not accessible");
  });

  it("says that it is refused only when nothing of the change is left", async () => {
    const { github, code } = connect({ people: { [key]: { login: "sam", rights: "propose" } } });
    github.refuseNext("updatePullRequest", "FORBIDDEN", "Not yours to close");
    await expect(press({ code })).rejects.toThrow("Not yours to close");
  });

  it.each(["createCommitOnBranch", "createPullRequest"] as const)(
    "leaves no branch behind when it may not %s",
    async (mutation) => {
      const { github, code } = connect();
      github.refuseNext(mutation, "FORBIDDEN", "Resource not accessible");
      expect(await press({ code })).toBe("refused");
      gone(github);
    },
  );

  it("says that it is refused when the person may not write", async () => {
    const { github, code } = connect({ people: { [key]: { login: "sam", rights: "read" } } });
    expect(await press({ code })).toBe("refused");
    expect(github.pulls).toEqual([]);
    gone(github);
  });

  it("takes the proposal back when the person may propose but not merge", async () => {
    const { github, code } = connect({ people: { [key]: { login: "sam", rights: "propose" } } });
    expect(await press({ code })).toBe("refused");
    expect(github.pulls).toMatchObject([{ state: "CLOSED" }]);
    expect(github.file(garden)).toBeUndefined();
  });

  it("takes the proposal back when GitHub does not merge it, and says why", async () => {
    const { github, code } = connect();
    const refuse = () => {
      github.beforeNext("mergePullRequest", () => {
        refuse();
        throw new Error("Commits must have verified signatures");
      });
    };
    refuse();
    await expect(press({ code })).rejects.toThrow("Commits must have verified signatures");
    gone(github);
    expect(github.pulls[0]?.body).toContain("Commits must have verified signatures");
    expect(await code.changes(listed)).toMatchObject([{ state: "stopped", because: "stuck" }]);
  });

  it.each([
    ["changes made side by side could both go in", { ...waits, upToDate: false }],
    ["GitHub may not merge by itself", { ...waits, mergesItself: false }],
  ] satisfies [string, GitHubStart][])("proposes nothing when %s", async (_, start) => {
    const { github, code } = connect(start);
    expect(await code.works()).toBe(false);
    await expect(press({ code })).rejects.toThrow("example/projects");
    expect(github.pulls).toEqual([]);
  });

  it("does not work without a good key", async () => {
    const { code, visitor } = connect({}, "no-key");
    await expect(code.works()).rejects.toThrow("401");
    expect(await visitor()).toBeUndefined();
  });

  it("lets nobody in with a key for another repository", async () => {
    expect(await connect({ hides: "everything" }).visitor()).toBeUndefined();
  });

  it("works in a private repository of a plan without rules", async () => {
    const { code } = connect({ hides: "rules" });
    expect(await press({ code })).toEqual({ id: "1" });
  });

  it("does not take a bad day of GitHub for a bad key or a missing change", async () => {
    const { code, visitor } = createGitHub({
      token: key,
      repository,
      fetch: async () => new Response("Bad gateway", { status: 502 }),
    });
    await expect(visitor()).rejects.toThrow("502");
    await expect(code.change("1")).rejects.toThrow("502");
  });

  it("gives up when GitHub does not answer in time", async () => {
    const { code } = createGitHub({
      token: key,
      repository,
      patience: 5,
      fetch: (_, init) =>
        new Promise((_, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    });
    await expect(code.read()).rejects.toThrow(/time/i);
  });

  it("tells what went wrong, without the key", async () => {
    const { github, code, told } = connect();
    github.refuseNext("createRef", "FORBIDDEN", "Resource not accessible");
    await press({ code });
    expect(told.at(-1)).toMatchObject({ doing: "propose", fault: "Resource not accessible" });
    expect(JSON.stringify(told)).not.toContain(key);
  });
});

describe("What GitHub lists", () => {
  it("knows its own changes from the pull requests of others", async () => {
    const { github, code } = connect();
    await press({ code });
    const record = github.head()?.message ?? "";
    github.branch("fix-a-typo");
    github.push({ "README.md": "Hello" }, record, "fix-a-typo");
    github.propose({ branch: "fix-a-typo" });
    github.branch("atrium/from-a-stranger");
    github.push({ "README.md": "Hello" }, record, "atrium/from-a-stranger");
    github.propose({ branch: "atrium/from-a-stranger", fromAFork: true });
    github.branch("atrium/no-record");
    github.push({ "README.md": "Hello" }, "Atrium-Change: {}", "atrium/no-record");
    github.propose({ branch: "atrium/no-record" });

    expect((await code.changes(listed)).map(({ id }) => id)).toEqual(["1"]);
    for (const id of ["2", "3", "4", "5", "99999999999999999999"]) {
      expect(await code.change(id)).toBeUndefined();
    }
  });

  it("finds a change behind many other pull requests", async () => {
    const { github, code } = connect();
    await press({ code });
    github.branch("fix-a-typo");
    for (let made = 0; made < 250; made += 1) github.propose({ branch: "fix-a-typo" });
    expect((await code.changes({ ...listed, last: 1 })).map(({ id }) => id)).toEqual(["1"]);
  });

  it("says that somebody closed it", async () => {
    const { github, code } = connect(waits);
    await press({ code });
    const [pull] = github.pulls;
    if (pull) pull.state = "CLOSED";
    expect(await code.change("1")).toMatchObject({ state: "stopped", because: "closed" });
  });

  it("follows only the checks that must pass, and the last run of each", async () => {
    const { github, code } = connect(waits);
    await press({ code });
    const run = (name: string, conclusion: string | null, startedAt: string, isStatus = false) =>
      github.pulls[0]?.checks.unshift({ name, conclusion, startedAt, isStatus });
    run("coverage", "FAILURE", "2026-12-29T13:00:00Z");
    run("types", "CANCELLED", "2026-12-29T13:00:00Z");
    run("types", null, "2026-12-29T13:01:00Z");
    expect(await code.change("1")).toMatchObject({ state: "checking" });
    run("types", "NEUTRAL", "2026-12-29T13:02:00Z");
    run("links", "SKIPPED", "2026-12-29T13:02:00Z");
    expect(await code.change("1")).toMatchObject({ state: "checking" });
    run("links", null, "2026-12-29T13:03:00Z", true);
    expect(await code.change("1")).toMatchObject({ state: "checking" });
    run("links", "ERROR", "2026-12-29T13:04:00Z", true);
    expect(await code.change("1")).toMatchObject({ because: "check", check: "links" });
    run("types", "TIMED_OUT", "2026-12-29T13:05:00Z");
    expect(await code.change("1")).toMatchObject({ because: "check", check: "types" });
  });

  const { things, done, ...rest } = pressed;
  const whole = { ...rest, things, done };
  it.each([
    ["is not JSON", "Atrium-Change: {"],
    ["lacks what was done", `Atrium-Change: ${JSON.stringify({ ...rest, things })}`],
    [
      "has a step too many",
      `Atrium-Change: ${JSON.stringify({ ...whole, steps: ["a", "b", "c"] })}`,
    ],
    [
      "has answers that are no text",
      `Atrium-Change: ${JSON.stringify({ ...whole, answers: { a: 1 } })}`,
    ],
    ["has no way back", `Atrium-Change: ${JSON.stringify({ ...whole, undo: {} })}`],
    ["holds something else", `Atrium-Change: ${JSON.stringify({ ...rest, done, things: [1] })}`],
  ])("leaves out a change whose record %s", async (_, record) => {
    const { github, code } = connect();
    github.branch("atrium/by-hand");
    github.push({ "README.md": "Hello" }, record, "atrium/by-hand");
    github.propose({ branch: "atrium/by-hand" });
    expect(await code.changes(listed)).toEqual([]);
  });

  it("knows no versions without a key to the repositories, and moves nothing", async () => {
    const { github, code } = connect();
    expect((await code.versions(["github.com/lea/shop"])).size).toBe(0);
    const { revision: base } = await code.read();
    const edit = { kind: "live", repository: "github.com/lea/shop", version: "1" } as const;
    expect(await code.save({ edit, base, pressed })).toBe("refused");
    expect(github.pulls).toEqual([]);
  });
});

const visit = async (start?: GitHubStart) => {
  const found = await connect(start).visitor();
  if (!found) throw new Error("Nobody signed in");
  return found;
};

const { signIn: signInOfSam } = await visit();
keepsTheContractOf("sign-in", signInOfSam);
keepsTheContractOfSignIn("GitHub", () => ({
  signIn: signInOfSam,
  known: { sam: [] },
  unknown: "lea",
}));

it("tells who the key belongs to", async () => {
  expect((await visit()).name).toBe("sam");
});

it.each([
  ["ADMIN", []],
  ["MAINTAIN", []],
  ["WRITE", []],
  ["TRIAGE", undefined],
  ["READ", undefined],
  [null, undefined],
])("lets in who may write to the repository: %s", async (permission, groups) => {
  const people = { [key]: { login: "sam", rights: "read", permission } } as const;
  expect(await (await visit({ people })).signIn.groupsOf("sam")).toEqual(groups);
});
