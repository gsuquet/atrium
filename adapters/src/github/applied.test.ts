import type { MergedChange, Pressed } from "@atrium/core";
import { describe, expect, it } from "vitest";
import { exampleGitHub, type GitHubStart } from "./example-github.test-support.ts";
import { createGitHub } from "./index.ts";
import { type Report, reportIn, reportLine } from "./report.ts";

const job = { name: "cloudflare", whyFailed: "It was not applied" };
const failed = {
  state: "failed",
  while: "building",
  error: "It was not applied",
  stillRuns: false,
};

const changeOf = (revision: string, more: Partial<Pressed> = {}): MergedChange => ({
  ...{ id: revision, revision, state: "merged", at: "2026-12-29T12:00:00Z" },
  pressed: { project: "shop", things: ["shop.example.com"], ...more } as Pressed,
});

function start(more?: GitHubStart) {
  const github = exampleGitHub(more);
  let calls = 0;
  const { appliedBy } = createGitHub({
    token: "key-of-sam",
    repository: "example/projects",
    fetch: (url, init) => {
      calls += 1;
      return github.fetch(url, init);
    },
  });
  const applied = appliedBy(job);
  const progressOf = async (revision: string, more?: Partial<Pressed>) =>
    (await applied([changeOf(revision, more)])).get(revision);
  return {
    github,
    calls: () => calls,
    applied,
    progressOf,
    push: () => github.push({ "a.yaml": "{}" }).oid,
  };
}

describe("The job that applies the files", () => {
  it("tells how far a commit is, and nothing before the job is there", async () => {
    const { github, progressOf, push } = start();
    const commit = push();
    expect(await progressOf(commit)).toBeUndefined();
    github.runJob("cloudflare", null);
    expect(await progressOf(commit)).toEqual({ state: "building" });
    const at = github.runJob("cloudflare", "SUCCESS");
    expect(await progressOf(commit)).toEqual({ state: "works", at });
  });

  it("does not take a job that only shows what it would do for one that applies", async () => {
    const { github, progressOf, push } = start();
    const commit = push();
    github.runJob("cloudflare-plan", "SUCCESS");
    expect(await progressOf(commit)).toBeUndefined();
  });

  it.each(["FAILURE", "TIMED_OUT"])("failed when it ended in %s", async (end) => {
    const { github, progressOf, push } = start();
    const commit = push();
    github.runJob("cloudflare", end);
    expect(await progressOf(commit)).toEqual(failed);
  });

  it.each(["SKIPPED", "NEUTRAL", "CANCELLED"])("gives no report when it was %s", async (end) => {
    const { github, progressOf, push } = start();
    const commit = push();
    github.runJob("cloudflare", end);
    expect(await progressOf(commit)).toBeUndefined();
  });

  it("does not take the failure of a later commit for its own", async () => {
    const { github, applied, push } = start();
    const silent = push();
    const stopped = push();
    github.runJob("cloudflare", "CANCELLED");
    const last = push();
    github.runJob("cloudflare", "FAILURE");
    expect(await applied([silent, stopped, last].map((one) => changeOf(one)))).toEqual(
      new Map([[last, failed]]),
    );
  });

  it("only believes GitHub Actions", async () => {
    const { github, progressOf, push } = start();
    const commit = push();
    github.runJob("cloudflare", "SUCCESS", 7);
    expect(await progressOf(commit)).toBeUndefined();
  });

  it("is not failed while a run of it can still apply the files", async () => {
    const { github, progressOf, push } = start();
    const commit = push();
    github.runJob("cloudflare", null);
    push();
    github.runJob("cloudflare", "FAILURE");
    expect(await progressOf(commit)).toEqual({ state: "building" });
  });

  it("still finds a commit after many others", async () => {
    const { github, progressOf, push } = start();
    const commit = push();
    const at = github.runJob("cloudflare", "SUCCESS");
    for (let later = 0; later < 90; later += 1) push();
    expect(await progressOf(commit)).toEqual({ state: "works", at });
  });

  it("goes by a success, whatever ran before it on the commit", async () => {
    const { github, progressOf, push } = start();
    const commit = push();
    github.runJob("cloudflare", "FAILURE");
    const at = github.runJob("cloudflare", "SUCCESS");
    expect(await progressOf(commit)).toEqual({ state: "works", at });
  });

  it("counts a later commit, which applies the files of the ones before", async () => {
    const { github, applied, push } = start();
    const first = push();
    github.runJob("cloudflare", "CANCELLED");
    const second = push();
    const at = github.runJob("cloudflare", "SUCCESS");
    const third = push();
    github.runJob("cloudflare", "FAILURE");
    expect(await applied([first, second, third].map((one) => changeOf(one)))).toEqual(
      new Map<string, object>([
        [third, failed],
        [second, { state: "works", at }],
        [first, { state: "works", at }],
      ]),
    );
  });

  it("does not know a commit that is not on the main branch", async () => {
    expect(await start().progressOf("f".repeat(40))).toBeUndefined();
  });

  it("fails when the key may not see the checks", async () => {
    await expect(start({ hides: "checks" }).progressOf("1")).rejects.toThrow("not accessible");
  });
});

describe("What the job tells about each project", () => {
  const ends = (github: ReturnType<typeof start>["github"], end: string, report: Report) =>
    github.runJob("cloudflare", end, undefined, reportLine(report));

  it("does not take the failure of another project for its own", async () => {
    const { github, progressOf, push } = start();
    const commit = push();
    const at = ends(github, "FAILURE", { failed: ["blog"], waits: [] });
    expect(await progressOf(commit)).toEqual({ state: "works", at });
    expect(await progressOf(commit, { project: "blog" })).toEqual(failed);
  });

  it("is starting while its address waits for the first code, and works in a later run", async () => {
    const { github, progressOf, push } = start();
    const commit = push();
    ends(github, "SUCCESS", { failed: [], waits: ["shop.example.com"] });
    expect(await progressOf(commit)).toEqual({ state: "starting" });
    expect(await progressOf(commit, { things: ["shop-db"] })).toMatchObject({ state: "works" });
    github.runJob("cloudflare", null);
    expect(await progressOf(commit)).toEqual({ state: "starting" });
    const at = ends(github, "SUCCESS", { failed: ["blog"], waits: [] });
    expect(await progressOf(commit)).toEqual({ state: "works", at });
  });

  it("failed when a later run does, though the address only waited before", async () => {
    const { github, progressOf, push } = start();
    const commit = push();
    ends(github, "SUCCESS", { failed: [], waits: ["shop.example.com"] });
    push();
    ends(github, "FAILURE", { failed: ["shop"], waits: [] });
    expect(await progressOf(commit)).toEqual(failed);
    github.runJob("cloudflare", null);
    expect(await progressOf(commit)).toEqual({ state: "building" });
    ends(github, "SUCCESS", { failed: [], waits: ["shop.example.com"] });
    expect(await progressOf(commit)).toEqual({ state: "starting" });
  });

  it("failed when a later run names its project, though its own was cancelled", async () => {
    const { github, progressOf, push } = start();
    const commit = push();
    github.runJob("cloudflare", "CANCELLED");
    push();
    ends(github, "FAILURE", { failed: ["shop"], waits: [] });
    expect(await progressOf(commit)).toEqual(failed);
    expect(await progressOf(commit, { project: "art" })).toMatchObject({ state: "works" });
  });

  it("goes by the newest hundred runs", async () => {
    const { github, applied, push, calls } = start();
    const commits = Array.from({ length: 40 }, () => {
      const commit = push();
      for (let run = 0; run < 5; run += 1) ends(github, "FAILURE", { failed: ["blog"], waits: [] });
      return changeOf(commit);
    });
    const before = calls();
    const found = await applied(commits);
    expect([...found.values()].map(({ state }) => state)).toEqual(Array(40).fill("works"));
    expect(calls() - before).toBe(2);
  });

  it("gives no report about a change whose own run is too long ago to read", async () => {
    const { github, progressOf, push } = start();
    const commit = push();
    ends(github, "SUCCESS", { failed: [], waits: [] });
    for (let later = 0; later < 21; later += 1) {
      push();
      for (let run = 0; run < 5; run += 1) ends(github, "FAILURE", { failed: ["shop"], waits: [] });
    }
    expect(await progressOf(commit)).toBeUndefined();
  });

  it("goes by how the job ended when it told nothing that Atrium understands", async () => {
    const { github, progressOf, push } = start();
    const commit = push();
    github.runJob("cloudflare", "FAILURE", undefined, "::notice title=atrium::{}");
    expect(await progressOf(commit)).toEqual(failed);
  });

  it("asks once more for the reports, however many commits there are", async () => {
    const { github, applied, push, calls } = start();
    const commits = Array.from({ length: 20 }, () => {
      const commit = push();
      ends(github, "SUCCESS", { failed: [], waits: [] });
      return changeOf(commit);
    });
    const before = calls();
    expect((await applied(commits)).size).toBe(20);
    expect(calls() - before).toBe(2);
  });
});

describe("A report", () => {
  it("comes back as it was written, whatever the names hold", () => {
    const report = { failed: ["100%25", "a::b\n::error::x"], waits: ["é.example.com"] };
    const line = reportLine(report) ?? "";
    expect(line).not.toContain("\n");
    const message = line.replace("::notice title=atrium::", "").replaceAll("%25", "%");
    expect(reportIn([{ title: "atrium", message }])).toEqual(report);
  });

  it("is not written when GitHub would cut it", () => {
    expect(reportLine({ failed: ["a".repeat(5000)], waits: [] })).toBeUndefined();
  });

  it.each(["{", "null", "[]", '{"failed":[1],"waits":[]}', '{"failed":[]}'])(
    "is not believed as %s",
    (message) => {
      expect(reportIn([{ title: "atrium", message }])).toBeUndefined();
      expect(reportIn([{ title: null, message }])).toBeUndefined();
    },
  );
});
