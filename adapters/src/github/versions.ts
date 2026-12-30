import { type Held, isReady, type Preview, type Version } from "@atrium/core";
import type { Place } from "./place.ts";
import { type Checked, checksOf, isOfAtrium, rollup } from "./pulls.ts";
import { versionInside } from "./record.ts";

export interface Merged {
  number: number;
  title: string;
  headRefName: string;
  headRefOid: string;
  baseRefName: string;
  isCrossRepository: boolean;
  viewerDidAuthor: boolean;
  mergedBy: { __typename: string; login: string } | null;
  mergeCommit: { oid: string } | null;
}

interface Proposed {
  commits: { nodes: { commit: { message: string } }[] };
}

export interface Landing {
  oid: string;
  message: string;
  tree: { oid: string };
  parents: { nodes: { oid: string }[] };
  associatedPullRequests: { nodes: (Merged & Proposed)[] } | null;
}

interface Deployed {
  latestStatus: { state: string; environmentUrl: string | null } | null;
}

export interface Waiting extends Checked {
  id: string;
  number: number;
  title: string;
  headRefName: string;
  isCrossRepository: boolean;
  isDraft: boolean;
  baseRefName: string;
  headRefOid: string;
  mergeable: "MERGEABLE" | "CONFLICTING" | "UNKNOWN";
  mergeStateStatus: string;
  potentialMergeCommit: {
    tree: { oid: string };
    parents: { nodes: { oid: string }[] };
  } | null;
  last: {
    nodes: { commit: { tree: { oid: string }; deployments: { nodes: Deployed[] } | null } }[];
  };
}

export const merged = `number title headRefName headRefOid baseRefName isCrossRepository viewerDidAuthor
  mergedBy { __typename login }`;

export const history = `history(first: 20) { nodes {
  oid message tree { oid } parents(first: 1) { nodes { oid } }
  associatedPullRequests(first: 3) { nodes { ${merged} mergeCommit { oid }
    commits(first: 1) { nodes { commit { message } } } } }
} }`;

export const waiting = `id number title headRefName isCrossRepository isDraft baseRefName
  headRefOid mergeable mergeStateStatus ${rollup}
  potentialMergeCommit { tree { oid } parents(first: 1) { nodes { oid } } }
  last: commits(last: 1) { nodes { commit {
    tree { oid }
    deployments(first: 5, orderBy: { field: CREATED_AT, direction: DESC }) {
      nodes { latestStatus { state environmentUrl } }
    }
  } } }`;

const longestText = 300;
const cut = (text: string) =>
  text.length > longestText ? `${text.slice(0, longestText - 1)}…` : text;

const textsOf = ({ id, name, note }: Version): Version => ({
  id,
  name: cut(name),
  note: cut(note),
});

const loginOf = ({ __typename, login }: NonNullable<Merged["mergedBy"]>) =>
  __typename === "Bot" ? `${login.replace(/\[bot\]$/, "")}[bot]` : login;

export const isMergedBy = ({ mergedBy }: Pick<Merged, "mergedBy">, viewer: string) =>
  mergedBy !== null && loginOf(mergedBy) === viewer;

export interface Landed {
  version: Version;
  commit: Landing;
}

function versionSaidIn(pull: Merged & Proposed, message: string, viewer: string) {
  if (isOfAtrium(pull)) {
    const proposed = pull.commits.nodes[0]?.commit.message ?? "";
    return pull.viewerDidAuthor ? versionInside(proposed) : undefined;
  }
  return isMergedBy(pull, viewer) ? versionInside(message) : undefined;
}

function versionIn(commit: Landing, branch: string, viewer: string): Version | undefined {
  const { oid, message, associatedPullRequests } = commit;
  const pulls = (associatedPullRequests?.nodes ?? []).filter(
    ({ mergeCommit, baseRefName }) => mergeCommit && baseRefName === branch,
  );
  const pull = pulls.find(({ mergeCommit }) => mergeCommit?.oid === oid);
  if (!pull) {
    if (pulls.length > 0) return undefined;
    return { id: oid, name: oid.slice(0, 7), note: message.split("\n", 1)[0] ?? "" };
  }
  const said = versionSaidIn(pull, message, viewer);
  return said ?? { id: pull.headRefOid, name: pull.headRefName, note: pull.title };
}

export function landedIn(
  commits: readonly Landing[],
  { head, branch }: Place,
  viewer: string,
): Landed[] {
  const byId = new Map(commits.map((commit) => [commit.oid, commit]));
  const landed: Landed[] = [];
  let commit = byId.get(head);
  while (commit) {
    const version = versionIn(commit, branch, viewer);
    if (version) landed.push({ version: textsOf(version), commit });
    commit = byId.get(commit.parents.nodes[0]?.oid ?? "");
  }
  return landed;
}

const working = ["SUCCESS"];
const broken = ["FAILURE", "ERROR"];
const starting = ["PENDING", "QUEUED", "IN_PROGRESS", "WAITING"];

function shownAt(address = ""): string | undefined {
  const url = address.length <= 2000 ? URL.parse(address) : null;
  if (url?.protocol !== "https:" || url.username || url.password) return undefined;
  const shown = url.href.slice("https://".length);
  return shown === `${url.host}/` ? url.host : shown;
}

function previewOf(found: Waiting, main: Place): Preview {
  const { title, headRefName, headRefOid, mergeable, potentialMergeCommit } = found;
  const commit = found.last.nodes[0]?.commit;
  const deployed = commit?.deployments?.nodes.find(
    ({ latestStatus }) => latestStatus && latestStatus.state !== "INACTIVE",
  )?.latestStatus;
  const state = deployed?.state ?? "";
  const address = shownAt(deployed?.environmentUrl ?? undefined);
  const isTried = mergeable !== "UNKNOWN" && potentialMergeCommit !== null;
  const isWaiting = starting.includes(state) || (mergeable !== "CONFLICTING" && !isTried);
  const checks = checksOf(found, main.mustPass);
  const fits =
    mergeable === "MERGEABLE" &&
    found.mergeStateStatus !== "BEHIND" &&
    potentialMergeCommit?.parents.nodes[0]?.oid === main.head &&
    potentialMergeCommit.tree.oid === commit?.tree.oid;
  return {
    ...textsOf({ id: headRefOid, name: headRefName, note: title }),
    checks: checks === "passed" && isWaiting ? "running" : checks,
    fits,
    ...(checks === "passed" && found.mergeStateStatus === "BLOCKED" ? { asksMore: true } : {}),
    ...(working.includes(state) ? { works: true } : {}),
    ...(broken.includes(state) ? { works: false } : {}),
    ...(address ? { address } : {}),
  };
}

const isPreview = (found: Waiting, main: Place) =>
  !found.isDraft &&
  !found.isCrossRepository &&
  !isOfAtrium(found) &&
  found.baseRefName === main.branch;

export const readyIn = (open: readonly Waiting[], id: string, main: Place) =>
  open.find(
    (found) => found.headRefOid === id && isPreview(found, main) && isReady(previewOf(found, main)),
  );

export function versionsIn(landed: readonly Landed[], open: readonly Waiting[], main: Place): Held {
  const live = landed[0]?.version;
  const older = new Map<string, Version>();
  for (const { version } of landed) {
    if (version.id !== live?.id && !older.has(version.id)) older.set(version.id, version);
  }
  return {
    ...(live ? { live } : {}),
    previews: open.filter((found) => isPreview(found, main)).map((found) => previewOf(found, main)),
    older: [...older.values()],
  };
}
