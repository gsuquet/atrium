import type { Progress } from "@atrium/core";
import type { Ask } from "./client.ts";

interface Run {
  completedAt: string | null;
  conclusion: string | null;
}

interface Commit {
  oid: string;
  checkSuites: { nodes: { checkRuns: { nodes: Run[] } }[] } | null;
}

interface Answer {
  repository: { defaultBranchRef: { target: { history: { nodes: Commit[] } } } | null };
}

export interface Job {
  name: string;
  whyFailed: string;
}

const gitHubActions = 15368;

const lastCommits = `query($owner: String!, $name: String!, $job: String!, $app: Int!) {
  repository(owner: $owner, name: $name) { defaultBranchRef { target { ... on Commit {
    history(first: 100) { nodes {
      oid
      checkSuites(last: 5, filterBy: { checkName: $job, appId: $app }) { nodes {
        checkRuns(first: 5, filterBy: { checkName: $job, appId: $app }) { nodes {
          completedAt conclusion
        } }
      } }
    } }
  } } } }
}`;

const saysNothing = ["NEUTRAL", "SKIPPED"];

const runsOf = ({ checkSuites }: Commit) =>
  (checkSuites?.nodes ?? [])
    .flatMap(({ checkRuns }) => checkRuns.nodes)
    .filter(({ conclusion }) => !saysNothing.includes(conclusion ?? ""));

function progressAfter(runs: readonly Run[], whyFailed: string): Progress | undefined {
  const [at] = runs
    .flatMap(({ conclusion, completedAt }) =>
      conclusion === "SUCCESS" && completedAt ? [completedAt] : [],
    )
    .sort();
  if (at !== undefined) return { state: "works", at };
  if (runs.length === 0) return undefined;
  return runs.some(({ conclusion }) => conclusion === null)
    ? { state: "building" }
    : { state: "failed", while: "building", error: whyFailed, stillRuns: false };
}

export function appliedBy(ask: Ask, repository: string, { name: job, whyFailed }: Job) {
  const [owner, name] = repository.split("/");
  return async (revisions: readonly string[]): Promise<ReadonlyMap<string, Progress>> => {
    const answer = await ask<Answer>("applied", lastCommits, {
      ...{ owner, name, job },
      app: gitHubActions,
    });
    const commits = answer.repository.defaultBranchRef?.target.history.nodes ?? [];
    const wanted = new Set(revisions);
    const since: Run[] = [];
    const found = new Map<string, Progress>();
    for (const commit of commits) {
      since.push(...runsOf(commit));
      const progress = wanted.has(commit.oid) ? progressAfter(since, whyFailed) : undefined;
      if (progress) found.set(commit.oid, progress);
    }
    return found;
  };
}
