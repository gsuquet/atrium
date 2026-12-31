import type { MergedChange, Progress } from "@atrium/core";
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

const saysNothing = ["CANCELLED", "NEUTRAL", "SKIPPED"];

const runsOf = ({ checkSuites }: Commit) =>
  (checkSuites?.nodes ?? [])
    .flatMap(({ checkRuns }) => checkRuns.nodes)
    .filter(({ conclusion }) => !saysNothing.includes(conclusion ?? ""));

function progressAfter(
  own: readonly Run[],
  since: readonly Run[],
  whyFailed: string,
): Progress | undefined {
  const [at] = since
    .flatMap(({ conclusion, completedAt }) =>
      conclusion === "SUCCESS" && completedAt ? [completedAt] : [],
    )
    .sort();
  if (at !== undefined) return { state: "works", at };
  if (since.some(({ conclusion }) => conclusion === null)) return { state: "building" };
  return own.length > 0
    ? { state: "failed", while: "building", error: whyFailed, stillRuns: false }
    : undefined;
}

export function appliedBy(ask: Ask, repository: string, { name: job, whyFailed }: Job) {
  const [owner, name] = repository.split("/");
  return async (changes: readonly MergedChange[]): Promise<ReadonlyMap<string, Progress>> => {
    const answer = await ask<Answer>("applied", lastCommits, {
      ...{ owner, name, job },
      app: gitHubActions,
    });
    const commits = answer.repository.defaultBranchRef?.target.history.nodes ?? [];
    const places = new Map(commits.map(({ oid }, index) => [oid, index]));
    const runs = commits.map(runsOf);
    return new Map(
      changes.flatMap(({ id, revision }) => {
        const place = places.get(revision);
        if (place === undefined) return [];
        const since = runs.slice(0, place + 1).flat();
        const progress = progressAfter(runs[place] ?? [], since, whyFailed);
        return progress ? [[id, progress] as const] : [];
      }),
    );
  };
}
