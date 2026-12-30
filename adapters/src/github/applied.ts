import type { MergedChange, Progress } from "@atrium/core";
import type { Ask } from "./client.ts";
import { type Annotation, type Report, reportIn } from "./report.ts";

interface Run {
  id: string;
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

interface Told {
  id: string;
  annotations: { nodes: Annotation[] } | null;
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
          id completedAt conclusion
        } }
      } }
    } }
  } } } }
}`;

const mostAsked = 100;

const reports = `query($ids: [ID!]!) {
  nodes(ids: $ids) { ... on CheckRun { id annotations(first: 50) { nodes { title message } } } }
}`;

const saysNothing = ["CANCELLED", "NEUTRAL", "SKIPPED"];

const runsOf = ({ checkSuites }: Commit) =>
  (checkSuites?.nodes ?? [])
    .flatMap(({ checkRuns }) => checkRuns.nodes)
    .filter(({ conclusion }) => !saysNothing.includes(conclusion ?? ""));

type Outcome = "runs" | "works" | "waits" | "failed";

function outcomeFor({ pressed }: MergedChange, run: Run, report: Report | undefined): Outcome {
  if (run.conclusion === null) return "runs";
  if (report ? report.failed.includes(pressed.project) : run.conclusion !== "SUCCESS") {
    return "failed";
  }
  return report?.waits.some((name) => pressed.things.includes(name)) ? "waits" : "works";
}

function progressAfter(
  outcomes: ReadonlyMap<Run, Outcome>,
  isOver: boolean,
  whyFailed: string,
): Progress | undefined {
  const all = [...outcomes];
  const [at] = all
    .flatMap(([{ completedAt }, outcome]) =>
      outcome === "works" && completedAt ? [completedAt] : [],
    )
    .sort();
  if (at !== undefined) return { state: "works", at };
  const ended = all.flatMap(([{ completedAt }, outcome]) =>
    completedAt ? [{ completedAt, outcome }] : [],
  );
  const last = ended.sort((one, other) => (one.completedAt < other.completedAt ? 1 : -1))[0];
  if (last?.outcome === "waits") return { state: "starting" };
  if (all.some(([, outcome]) => outcome === "runs")) return { state: "building" };
  return isOver
    ? { state: "failed", while: "building", error: whyFailed, stillRuns: false }
    : undefined;
}

async function reportsOf(ask: Ask, runs: readonly Run[]): Promise<ReadonlyMap<string, Report>> {
  const ids = runs.filter(({ conclusion }) => conclusion !== null).map(({ id }) => id);
  if (ids.length === 0) return new Map();
  const { nodes } = await ask<{ nodes: (Told | null)[] }>("applied", reports, { ids });
  return new Map(
    nodes.flatMap((told) => {
      const report = told && reportIn(told.annotations?.nodes ?? []);
      return report ? [[told.id, report] as const] : [];
    }),
  );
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
    const known = changes.flatMap((change) => {
      const place = places.get(change.revision);
      return place === undefined ? [] : [{ change, place }];
    });
    const runs = commits.map(runsOf);
    const newest = new Set(runs.flat().slice(0, mostAsked));
    const after = (place: number) =>
      runs
        .slice(0, place + 1)
        .flat()
        .filter((run) => newest.has(run));
    const told = await reportsOf(ask, after(Math.max(-1, ...known.map(({ place }) => place))));
    return new Map(
      known.flatMap(({ change, place }) => {
        const outcomes = new Map(
          after(place).map((run) => [run, outcomeFor(change, run, told.get(run.id))]),
        );
        const own = runs[place] ?? [];
        const isNamed = [...outcomes.keys()].some(({ id }) =>
          told.get(id)?.failed.includes(change.pressed.project),
        );
        const isOver = (isNamed || own.length > 0) && own.every((run) => newest.has(run));
        const progress = progressAfter(outcomes, isOver, whyFailed);
        return progress ? [[change.id, progress] as const] : [];
      }),
    );
  };
}
