import { describe, expect, it } from "vitest";
import { exampleGitHub, type GitHubStart } from "./example-github.test-support.ts";
import { createGitHub } from "./index.ts";

const job = { name: "cloudflare", whyFailed: "It was not applied" };
const failed = {
  state: "failed",
  while: "building",
  error: "It was not applied",
  stillRuns: true,
};

function start(more?: GitHubStart) {
  const github = exampleGitHub(more);
  const { appliedBy } = createGitHub({
    token: "key-of-sam",
    repository: "example/projects",
    fetch: github.fetch,
  });
  const applied = appliedBy(job);
  const progressOf = async (revision: string) => (await applied([revision])).get(revision);
  return { github, applied, progressOf, push: () => github.push({ "a.yaml": "{}" }).oid };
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

  it.each(["FAILURE", "CANCELLED", "TIMED_OUT"])("failed when it ended in %s", async (end) => {
    const { github, progressOf, push } = start();
    const commit = push();
    github.runJob("cloudflare", end);
    expect(await progressOf(commit)).toEqual(failed);
  });

  it("gives no report when it was skipped", async () => {
    const { github, progressOf, push } = start();
    const commit = push();
    github.runJob("cloudflare", "SKIPPED");
    expect(await progressOf(commit)).toBeUndefined();
  });

  it("goes by its last run on a commit", async () => {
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
    expect(await applied([first, second, third])).toEqual(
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
