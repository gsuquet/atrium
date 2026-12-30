import type { Change, Code, Pressed, Proposal, Saved } from "@atrium/core";
import { type Ask, GitHubFault, isForbidden, isMissing, pullName, type Told } from "./client.ts";
import { documentsIn, type Entry, fileOf, isWritten } from "./files.ts";
import {
  branchPrefix,
  cameLate,
  changeIn,
  isCameLate,
  isOfAtrium,
  type Landed,
  type Main,
  notMerged,
  type Pull,
  pull,
  whyLeft,
  withItsCommit,
} from "./pulls.ts";
import { recordOf, titleOf } from "./record.ts";

interface Repository {
  id: string;
  autoMergeAllowed: boolean;
  defaultBranchRef: {
    name: string;
    target: { oid: string };
    rules: { nodes: { parameters: Partial<StatusChecks> | null }[] } | null;
  } | null;
}

interface StatusChecks {
  strictRequiredStatusChecksPolicy: boolean;
  requiredStatusChecks: { context: string }[];
}

interface Place extends Main {
  id: string;
  branch: string;
  oneByOne: boolean;
}

interface Proposed {
  id: string;
  number: number;
  headRefOid: string;
  written: string;
  headRefName: string;
  baseRef: { target: { oid: string } };
}

interface Written {
  createCommitOnBranch: { commit: { oid: string } };
  createPullRequest: { pullRequest: Omit<Proposed, "written"> };
}

interface Page {
  nodes: Pull[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

const place = `
  id autoMergeAllowed
  defaultBranchRef { name target { oid } rules(first: 100) { nodes { parameters {
    ... on RequiredStatusChecksParameters {
      strictRequiredStatusChecksPolicy requiredStatusChecks { context }
    }
  } } } }`;

const inRepository = (fields: string, more = "") =>
  `query($owner: String!, $name: String!${more}) {
    repository(owner: $owner, name: $name) { ${place} ${fields} }
  }`;

const tree = (inside: string) => `name object {
  ... on Blob { text isTruncated }
  ... on Tree { entries { ${inside} } }
}`;
const entries = tree(tree(tree("name object { ... on Blob { text isTruncated } }")));

const newest = `newest: defaultBranchRef { target { ... on Commit {
  history(first: 5) { nodes { oid message committedDate } }
} } }`;

const readFiles = inRepository(`files: defaultBranchRef { target { ... on Commit {
  tree { entries { ${entries} } }
} } }`);
const readPlace = inRepository("");
const readPull = inRepository(
  `pullRequest(number: $number) { ${pull} }
  ${newest}`,
  ", $number: Int!",
);
const listPulls = inRepository(
  `pullRequests(first: 100, after: $after, orderBy: { field: CREATED_AT, direction: DESC }) {
    pageInfo { hasNextPage endCursor }
    nodes { ${pull} }
  }
  ${newest}`,
  ", $after: String",
);
const mostPages = 3;
const pagesTheFirstTime = 2;
const listNumbers = inRepository(
  `pullRequests(first: 100, after: $after, orderBy: { field: CREATED_AT, direction: DESC }) {
    pageInfo { hasNextPage endCursor }
    nodes { number state title headRefName isCrossRepository viewerDidAuthor }
  }`,
  ", $after: String",
);
const mostAtOnce = 100;
const readPulls = (numbers: readonly number[]) =>
  `${inRepository(
    `${numbers.map((number) => `${pullName}${number}: pullRequest(number: ${number}) { ...pull }`).join(" ")}
    ${newest}`,
  )}
  fragment pull on PullRequest { ${pull} }`;

const propose = `mutation(
  $ref: CreateRefInput!, $commit: CreateCommitOnBranchInput!, $pull: CreatePullRequestInput!
) {
  createRef(input: $ref) { clientMutationId }
  createCommitOnBranch(input: $commit) { commit { oid } }
  createPullRequest(input: $pull) { pullRequest {
    id number headRefOid headRefName baseRef { target { oid } }
  } }
}`;

const mergeNow = `mutation($merge: MergePullRequestInput!) {
  mergePullRequest(input: $merge) { clientMutationId }
}`;
const mergeOnceChecked = `mutation($merge: EnablePullRequestAutoMergeInput!) {
  enablePullRequestAutoMerge(input: $merge) { clientMutationId }
}`;
const withdraw = `mutation($pull: UpdatePullRequestInput!, $refs: UpdateRefsInput!) {
  updatePullRequest(input: $pull) { clientMutationId }
  updateRefs(input: $refs) { clientMutationId }
}`;
const removeBranch = `mutation($refs: UpdateRefsInput!) {
  updateRefs(input: $refs) { clientMutationId }
}`;
const nothing = "0".repeat(40);

const pauses = [300, 900, 0];
const messageOf = (fault: unknown) => (fault instanceof Error ? fault.message : String(fault));
const readyAlready = /(clean|unstable) status/;
interface Newest {
  newest: { target: { history: { nodes: Landed[] } } };
}

interface Found {
  pull: Pull;
  change: Change;
}

interface Numbered extends Pick<Page, "pageInfo"> {
  nodes: Pick<
    Pull,
    "number" | "state" | "title" | "headRefName" | "isCrossRepository" | "viewerDidAuthor"
  >[];
}

export interface Lately {
  revision: string;
  works: boolean;
  changes: { change: Change; isOpen: boolean }[];
  gone: string[];
  tidy(): Promise<void>;
}

export interface Asked {
  isFirst: boolean;
  waiting: readonly string[];
  settled: readonly { id: string; isMerged: boolean }[];
}

const isNumber = (id: string) => /^[1-9]\d{0,8}$/.test(id);
const longestSave = 120_000;
const mostTidied = 5;

export interface Setting {
  ask: Ask;
  askToWrite: Ask;
  repository: string;
  pause: (milliseconds: number) => Promise<void>;
  now: () => number;
  tell?: ((told: Told) => void) | undefined;
  alone?: boolean;
}

export function createCode({
  ask,
  askToWrite,
  repository,
  pause,
  now,
  tell,
  alone = false,
}: Setting) {
  const [owner, name] = repository.split("/");
  const here = { owner, name };
  let known: Place | undefined;
  const isOurs = ({ viewerDidAuthor }: Pick<Pull, "viewerDidAuthor">) => !alone || viewerDidAuthor;

  function placeOf({ id, autoMergeAllowed, defaultBranchRef }: Repository): Place {
    if (!defaultBranchRef) throw new GitHubFault(`${repository} has no commit yet`);
    const checks = (defaultBranchRef.rules?.nodes ?? []).flatMap(({ parameters }) =>
      parameters?.requiredStatusChecks ? [parameters] : [],
    );
    const mustPass = checks.flatMap(({ requiredStatusChecks = [] }) =>
      requiredStatusChecks.map(({ context }) => context),
    );
    const upToDate = checks.some(
      ({ strictRequiredStatusChecksPolicy: strict, requiredStatusChecks = [] }) =>
        strict && requiredStatusChecks.length > 0,
    );
    known = {
      id,
      branch: defaultBranchRef.name,
      head: defaultBranchRef.target.oid,
      mustPass,
      oneByOne: mustPass.length === 0 ? !alone : upToDate && autoMergeAllowed,
    };
    return known;
  }

  async function inPlace<Found>(doing: string, query: string, variables = {}) {
    const answer = await ask<{ repository: Repository & Found }>(doing, query, {
      ...here,
      ...variables,
    });
    return { found: answer.repository, main: placeOf(answer.repository) };
  }

  const look = async () => (await inPlace("look", readPlace)).main;

  const without = ({ id }: Place, head: string) => ({
    refs: {
      repositoryId: id,
      refUpdates: [{ name: `refs/heads/${head}`, afterOid: nothing }],
    },
  });

  async function proposed(place: Place, { base, pressed }: Proposal, files: object[]) {
    const { id, branch } = place;
    const head = branchPrefix + crypto.randomUUID();
    const title = titleOf(pressed);
    const asked = askToWrite<Written>("propose", propose, {
      ref: { repositoryId: id, name: `refs/heads/${head}`, oid: base },
      commit: {
        branch: { repositoryNameWithOwner: repository, branchName: head },
        expectedHeadOid: base,
        message: { headline: title, body: recordOf(pressed) },
        fileChanges: { additions: files },
      },
      pull: {
        repositoryId: id,
        baseRefName: branch,
        headRefName: head,
        title,
        body: `${pressed.summary}. Pressed in Atrium by ${pressed.by}.`,
      },
    });
    try {
      const { createCommitOnBranch, createPullRequest } = await asked;
      return { ...createPullRequest.pullRequest, written: createCommitOnBranch.commit.oid };
    } catch (error) {
      if (!(error instanceof GitHubFault && error.about === "createRef")) {
        await askToWrite("take back", removeBranch, without(place, head)).catch(() => undefined);
      }
      throw error;
    }
  }

  async function merge(how: string, { id, number, written }: Proposed, pressed: Pressed) {
    const input = {
      pullRequestId: id,
      expectedHeadOid: written,
      mergeMethod: "SQUASH",
      commitHeadline: `${titleOf(pressed)} (#${number})`,
      commitBody: recordOf(pressed),
    };
    await askToWrite("merge", how, { merge: input });
  }

  const takeBack = (
    place: Place,
    { id, headRefName }: Pick<Proposed, "id" | "headRefName">,
    pressed: Pressed,
    why: string,
    fault?: unknown,
  ) =>
    askToWrite("take back", withdraw, {
      pull: {
        pullRequestId: id,
        state: "CLOSED",
        title: `${why}: ${titleOf(pressed)}`,
        body: `${why}${fault ? `: ${messageOf(fault)}` : ""}. Atrium closed it.`,
      },
      ...without(place, headRefName),
    });

  async function lookAt(number: number) {
    const { found, main } = await inPlace<{ pullRequest: Pull } & Newest>("follow", readPull, {
      number,
    });
    return { pull: withItsCommit(found.pullRequest, found.newest.target.history.nodes), main };
  }

  async function bringIn(
    place: Place,
    made: Proposed,
    { base, pressed }: Proposal,
  ): Promise<Saved> {
    if (made.headRefOid !== made.written) {
      const fault = new GitHubFault("Somebody else changed the branch");
      await takeBack(place, made, pressed, notMerged, fault);
      throw fault;
    }
    const saved = { id: String(made.number) };
    let head = made.baseRef.target.oid;
    let how = place.mustPass.length > 0 ? mergeOnceChecked : mergeNow;
    let fault: unknown;
    for (const wait of pauses) {
      if (head !== base) break;
      try {
        await merge(how, made, pressed);
        return saved;
      } catch (error) {
        fault = error;
      }
      if (isForbidden(fault)) {
        await takeBack(place, made, pressed, notMerged, fault);
        return "refused";
      }
      if (readyAlready.test(messageOf(fault))) how = mergeNow;
      await pause(wait);
      const seen = await lookAt(made.number).catch(() => undefined);
      if (seen?.pull.state === "MERGED" || seen?.pull.autoMergeRequest) return saved;
      head = seen?.main.head ?? head;
    }
    if (head === base) {
      await takeBack(place, made, pressed, notMerged, fault);
      throw fault;
    }
    await takeBack(place, made, pressed, cameLate);
    return "moved";
  }

  async function save(proposal: Proposal): Promise<Saved> {
    const { edit } = proposal;
    if (edit.kind !== "write") return "moved";
    const place = known ?? (await look());
    if (!place.oneByOne) {
      const fault = `${repository} must merge by itself, and only what is checked and up to date`;
      tell?.({ doing: "propose", milliseconds: 0, fault });
      throw new GitHubFault(fault);
    }
    const other = Object.keys(edit.documents).find((path) => !isWritten(path));
    if (other !== undefined) {
      tell?.({ doing: "propose", milliseconds: 0, fault: `Atrium never writes ${other}` });
      return "refused";
    }
    const files = Object.entries(edit.documents).map(([path, document]) => ({
      path,
      contents: fileOf(document),
    }));
    let made: Proposed;
    try {
      made = await proposed(place, proposal, files);
    } catch (error) {
      if (isForbidden(error)) return "refused";
      throw error;
    }
    return bringIn(place, made, proposal);
  }

  const pageAfter = (after: string | null) =>
    inPlace<{ pullRequests: Page } & Newest>("list", listPulls, { after });

  async function* lastPulls(most: number) {
    let page = await pageAfter(null);
    for (let read = 1; ; read += 1) {
      const { nodes, pageInfo } = page.found.pullRequests;
      const landed = page.found.newest.target.history.nodes;
      for (const one of nodes) {
        if (!isOurs(one)) continue;
        const change = changeIn(withItsCommit(one, landed), page.main, now());
        if (change) yield { pull: one, change };
      }
      if (!pageInfo.hasNextPage || read === most) return;
      page = await pageAfter(pageInfo.endCursor);
    }
  }

  async function lastNumbers(most: number, settled: Asked["settled"]): Promise<number[]> {
    const wasMerged = new Map(settled.map(({ id, isMerged }) => [id, isMerged]));
    const isSettled = ({ number, state }: Pick<Pull, "number" | "state">) => {
      const isMerged = wasMerged.get(String(number));
      return isMerged || (isMerged === false && state === "CLOSED");
    };
    const numbers: number[] = [];
    let after: string | null = null;
    for (let read = 0; read < most; read += 1) {
      const variables: { after: string | null } = { after };
      const { found } = await inPlace<{ pullRequests: Numbered }>("list", listNumbers, variables);
      const { nodes, pageInfo } = found.pullRequests;
      for (const one of nodes) {
        if (isOurs(one) && isOfAtrium(one) && !isSettled(one) && !isCameLate(one))
          numbers.push(one.number);
      }
      if (!pageInfo.hasNextPage) break;
      after = pageInfo.endCursor;
    }
    return numbers;
  }

  async function lookAtAll(numbers: readonly number[]): Promise<Found[]> {
    const { found, main } = await inPlace<Record<string, Pull | null> & Newest>(
      "follow",
      readPulls(numbers),
    );
    const landed = found.newest.target.history.nodes;
    return numbers.flatMap((number) => {
      const one = found[`${pullName}${number}`];
      if (!one || !isOurs(one)) return [];
      const pull = withItsCommit(one, landed);
      const change = changeIn(pull, main, now());
      return change ? [{ pull, change }] : [];
    });
  }

  async function tidy(all: readonly Found[]) {
    const left = all.filter(
      ({ pull: { state }, change: { pressed } }) =>
        state === "OPEN" && now() - Date.parse(pressed.at) > longestSave,
    );
    const stopped = left.flatMap(({ pull, change }) => {
      const why = whyLeft(change);
      return why && known ? [{ place: known, pull, pressed: change.pressed, why }] : [];
    });
    for (const { place, pull, pressed, why } of stopped.slice(0, mostTidied)) {
      await takeBack(place, pull, pressed, why).catch(() => undefined);
    }
  }

  async function lately({ isFirst, waiting, settled }: Asked): Promise<Lately> {
    const last = await lastNumbers(isFirst ? pagesTheFirstTime : 1, settled);
    const numbers = [...new Set([...last, ...waiting.filter(isNumber).map(Number)])];
    const parts = Array.from({ length: Math.ceil(numbers.length / mostAtOnce) }, (_, part) =>
      numbers.slice(part * mostAtOnce, (part + 1) * mostAtOnce),
    );
    const all = (await Promise.all(parts.map(lookAtAll))).flat();
    const [late, found] = [
      all.filter(({ pull }) => isCameLate(pull)),
      all.filter(({ pull }) => !isCameLate(pull)),
    ];
    return {
      revision: known?.head ?? "",
      works: known?.oneByOne ?? false,
      changes: found.map(({ pull, change }) => ({ change, isOpen: pull.state === "OPEN" })),
      gone: late.map(({ change }) => change.id),
      tidy: () => tidy(found),
    };
  }

  const code: Code = {
    tool: "GitHub",
    works: async () => (await look()).oneByOne,
    async read() {
      const { found, main } = await inPlace<{
        files: { target: { tree: { entries: Entry[] } } };
      }>("read", readFiles);
      const { entries } = found.files.target.tree;
      return { revision: main.head, documents: new Map(documentsIn(entries)) };
    },
    versions: async () => new Map(),
    save,
    async change(id) {
      if (!isNumber(id)) return undefined;
      try {
        const { pull, main } = await lookAt(Number(id));
        return isOurs(pull) ? changeIn(pull, main, now()) : undefined;
      } catch (error) {
        if (isMissing(error, "pullRequest")) return undefined;
        throw error;
      }
    },
    async changes({ by, projects, last }) {
      const found: Change[] = [];
      for await (const { pull, change } of lastPulls(mostPages)) {
        if (isCameLate(pull)) continue;
        const { pressed } = change;
        if (pressed.by === by || projects.includes(pressed.project)) found.push(change);
        if (found.length === last) break;
      }
      return found;
    },
  };
  return { code, lately };
}
