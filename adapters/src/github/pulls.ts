import type { Change, ChangeState, Preview } from "@atrium/core";
import { pullName } from "./client.ts";
import { lineIn, pressedIn } from "./record.ts";

interface Check {
  name?: string;
  conclusion?: string | null;
  startedAt?: string | null;
  context?: string;
  state?: string;
  createdAt?: string;
}

export interface Pull {
  id: string;
  number: number;
  state: "OPEN" | "CLOSED" | "MERGED";
  title: string;
  headRefName: string;
  baseRefName: string;
  isCrossRepository: boolean;
  viewerDidAuthor: boolean;
  createdAt: string;
  autoMergeRequest: { enabledAt: string | null } | null;
  mergedAt: string | null;
  mergeCommit: { oid: string; message: string } | null;
  commits: { nodes: { commit: { message: string; parents: { nodes: { oid: string }[] } } }[] };
  statusCheckRollup: { state: string; contexts: { nodes: (Check | null)[] } } | null;
}

export interface Landed {
  oid: string;
  message: string;
  committedDate: string;
}

export interface Main {
  branch: string;
  head: string;
  mustPass: readonly string[];
}

export const rollup = `statusCheckRollup { state contexts(first: 100) { nodes {
    ... on CheckRun { name conclusion startedAt }
    ... on StatusContext { context state createdAt }
  } } }`;

export const pull = `
  id number state title headRefName baseRefName isCrossRepository viewerDidAuthor createdAt
  autoMergeRequest { enabledAt } mergedAt mergeCommit { oid message }
  commits(first: 1) { nodes { commit { message parents(first: 1) { nodes { oid } } } } }
  ${rollup}`;

export const pullFragment = `fragment pull on PullRequest { ${pull} }`;

export const pullsNumbered = (numbers: readonly number[], fields: string) =>
  numbers
    .map((number) => `${pullName}${number}: pullRequest(number: ${number}) { ${fields} }`)
    .join(" ");

export const branchPrefix = "atrium/";
export const cameLate = "Another change came first";
export const notMerged = "GitHub did not merge this";
const stoppedByCheck = "A check failed";
const stoppedByAnother = "Git changed first";

const fine = ["SUCCESS", "NEUTRAL", "SKIPPED"];
const waiting = ["PENDING", "EXPECTED"];
const notStarted = "9999";
const longestWithoutMerge = 60_000;
const longestAfterHiddenFailure = 3_600_000;

function endsOf(checks: (Check | null)[]): (name: string) => string | undefined {
  const startOf = ({ startedAt, createdAt, conclusion }: Check) =>
    startedAt ?? createdAt ?? (conclusion ? "" : notStarted);
  const last = new Map<string, Check>();
  for (const check of checks) {
    if (!check) continue;
    const name = check.name ?? check.context ?? "";
    const other = last.get(name);
    if (!other || startOf(check) >= startOf(other)) last.set(name, check);
  }
  return (name) => last.get(name)?.conclusion ?? last.get(name)?.state;
}

export type Checked = Pick<Pull, "statusCheckRollup">;

const checksIn = ({ statusCheckRollup }: Checked) => statusCheckRollup?.contexts.nodes ?? [];

function failedCheck(found: Checked, mustPass: readonly string[]): string | undefined {
  const endOf = endsOf(checksIn(found));
  return mustPass.find((name) => {
    const end = endOf(name);
    return end && !fine.includes(end) && !waiting.includes(end);
  });
}

export function checksOf(found: Checked, mustPass: readonly string[]): Preview["checks"] {
  const end = found.statusCheckRollup?.state ?? "SUCCESS";
  if (failedCheck(found, mustPass)) return "failed";
  if (mustPass.length === 0 && (end === "FAILURE" || end === "ERROR")) return "failed";
  const endOf = endsOf(checksIn(found));
  const passed =
    mustPass.length > 0 && !checksIn(found).includes(null)
      ? mustPass.every((name) => fine.includes(endOf(name) ?? ""))
      : end === "SUCCESS";
  return passed ? "passed" : "running";
}

function hasHiddenFailure({ statusCheckRollup: checks }: Pull): boolean {
  if (!checks?.contexts.nodes.includes(null)) return false;
  return checks.state === "FAILURE" || checks.state === "ERROR";
}

export function whyLeft(change: Change): string | undefined {
  if (change.state !== "stopped") return undefined;
  const { because } = change;
  if (because === "check") return stoppedByCheck;
  return because === "moved" ? stoppedByAnother : notMerged;
}

function whyClosed(title: string): "moved" | "stuck" | "closed" {
  if (title.startsWith(cameLate) || title.startsWith(stoppedByAnother)) return "moved";
  return title.startsWith(notMerged) ? "stuck" : "closed";
}

export function withItsCommit(found: Pull, last: Landed[]): Pull {
  if (found.state !== "OPEN") return found;
  const record = lineIn(found.commits.nodes[0]?.commit.message ?? "");
  const commit = last.find(
    ({ message }) =>
      record !== undefined &&
      lineIn(message) === record &&
      message.split("\n", 1)[0]?.endsWith(` (#${found.number})`),
  );
  return commit
    ? { ...found, state: "MERGED", mergedAt: commit.committedDate, mergeCommit: commit }
    : found;
}

function stateOf(found: Pull, base: string | undefined, main: Main, now: number): ChangeState {
  const { state, title, mergedAt, mergeCommit } = found;
  if (state === "MERGED") {
    if (!mergedAt || !mergeCommit) return { state: "checking" };
    return { state: "merged", at: mergedAt, revision: mergeCommit.oid };
  }
  const check = failedCheck(found, main.mustPass);
  if (state === "CLOSED") {
    return check && title.startsWith(stoppedByCheck)
      ? { state: "stopped", because: "check", check }
      : { state: "stopped", because: whyClosed(title) };
  }
  if (base !== main.head) return { state: "stopped", because: "moved" };
  if (check) return { state: "stopped", because: "check", check };
  const age = now - Date.parse(found.createdAt);
  const isStuck =
    (!found.autoMergeRequest && age > longestWithoutMerge) ||
    (hasHiddenFailure(found) && age > longestAfterHiddenFailure);
  return isStuck ? { state: "stopped", because: "stuck" } : { state: "checking" };
}

export const isCameLate = ({ state, title }: Pick<Pull, "state" | "title">) =>
  state === "CLOSED" && title.startsWith(cameLate);

export const isOfAtrium = (one: Pick<Pull, "isCrossRepository" | "headRefName">) =>
  !one.isCrossRepository && one.headRefName.startsWith(branchPrefix);

export function changeIn(found: Pull, main: Main, now: number): Change | undefined {
  if (!isOfAtrium(found) || found.baseRefName !== main.branch) return undefined;
  const [first] = found.commits.nodes;
  const pressed = pressedIn(first?.commit.message ?? "");
  if (!pressed) return undefined;
  const base = first?.commit.parents.nodes[0]?.oid;
  return { id: String(found.number), pressed, ...stateOf(found, base, main, now) };
}
