import { buildSchema, type GraphQLError, graphql } from "graphql";
import published from "../../../node_modules/@octokit/graphql-schema/schema.graphql?raw";

const schema = buildSchema(published);

type Files = Readonly<Record<string, string>>;
type Rights = "read" | "propose" | "merge";

interface Commit {
  oid: string;
  parent?: string;
  files: Files;
  message: string;
  committedDate: string;
}

interface Check {
  name: string;
  conclusion: string | null;
  startedAt: string;
  isStatus?: boolean;
}

interface Pull {
  number: number;
  title: string;
  body: string;
  branch: string;
  first: string;
  head: string;
  state: "OPEN" | "CLOSED" | "MERGED";
  fromAFork: boolean;
  mergesItself: boolean;
  createdAt: string;
  mergedAt?: string;
  mergeCommit?: string;
  checks: Check[];
}

export interface GitHubStart {
  files?: Files;
  checks?: readonly string[];
  upToDate?: boolean;
  mergesItself?: boolean;
  hidesChecks?: boolean;
  people?: Readonly<Record<string, { login: string; rights: Rights }>>;
}

class Fault extends Error {
  readonly type: string;
  constructor(type: string, message: string) {
    super(message);
    this.type = type;
  }
}

const bytesOf = (base64: string) => new TextDecoder().decode(Uint8Array.fromBase64(base64));

const notAllowed = () => new Fault("FORBIDDEN", "Resource not accessible by personal access token");

interface Listing {
  first: number;
  after?: string;
  orderBy?: { direction: "ASC" | "DESC" };
}

export function exampleGitHub({
  files = {},
  checks = [],
  upToDate = checks.length > 0,
  mergesItself = true,
  hidesChecks = false,
  people = { "key-of-sam": { login: "sam", rights: "merge" } },
}: GitHubStart = {}) {
  const commits = new Map<string, Commit>();
  const branches = new Map<string, string>();
  const pulls: Pull[] = [];
  const before = new Map<string, () => void>();
  const asked: string[] = [];
  const losesAnswerTo = new Set<string>();
  let isAway = false;
  let marksMerged = true;
  let clock = Date.parse("2026-12-29T12:00:00Z");

  const now = () => {
    clock += 1;
    return new Date(clock).toISOString();
  };

  function commit(branch: string, added: Files, message: string): Commit {
    const parent = branches.get(branch);
    const oid = String(commits.size + 1).padStart(40, "0");
    const made = {
      oid,
      ...(parent ? { parent } : {}),
      files: { ...(parent ? commits.get(parent)?.files : {}), ...added },
      message,
      committedDate: now(),
    };
    commits.set(oid, made);
    branches.set(branch, oid);
    return made;
  }

  commit("main", files, "Start");
  const mainHead = () => branches.get("main") ?? "";

  const open = (id: string) => {
    const pull = pulls.find(({ number }) => id === `pull-${number}`);
    if (!pull) throw new Fault("NOT_FOUND", `Could not resolve to a node with the id ${id}`);
    if (pull.state !== "OPEN") throw new Fault("UNPROCESSABLE", "Pull request is closed");
    return pull;
  };

  const behind = (pull: Pull) => commits.get(pull.first)?.parent !== mainHead();
  const latest = (pull: Pull, name: string) =>
    pull.checks.findLast((check) => check.name === name)?.conclusion;
  const passed = (pull: Pull) => checks.every((name) => latest(pull, name) === "SUCCESS");

  function merge(pull: Pull, headline: string, body: string) {
    const changed = commits.get(pull.head)?.files ?? {};
    const parent = commits.get(commits.get(pull.first)?.parent ?? "")?.files ?? {};
    const added = Object.fromEntries(
      Object.entries(changed).filter(([path, text]) => parent[path] !== text),
    );
    const { oid } = commit("main", added, `${headline}\n\n${body}`);
    if (!marksMerged) return;
    pull.mergeCommit = oid;
    pull.mergedAt = now();
    pull.state = "MERGED";
  }

  const queued = new Map<number, () => void>();

  function mergeWhatIsReady() {
    for (const pull of pulls) {
      if (pull.state !== "OPEN" || !pull.mergesItself || !passed(pull)) continue;
      if (!upToDate || !behind(pull)) queued.get(pull.number)?.();
    }
  }

  const blobOf = (text: string) => ({
    __typename: "Blob",
    text: text.includes("\0") ? null : text,
    isTruncated: text.length > 512_000,
  });

  const treeOf = (all: Files, folder: string): object => {
    const inside = Object.keys(all).filter((path) => path.startsWith(folder));
    const names = new Set(inside.map((path) => path.slice(folder.length).split("/")[0] ?? ""));
    return {
      __typename: "Tree",
      entries: () =>
        [...names].map((name) => {
          const path = folder + name;
          const text = all[path];
          const object = text === undefined ? treeOf(all, `${path}/`) : blobOf(text);
          return { name, path, object };
        }),
    };
  };

  function* historyOf(oid = ""): Generator<object | null> {
    yield commitOf(oid);
    const parent = commits.get(oid)?.parent;
    if (parent) yield* historyOf(parent);
  }

  const commitOf = (oid = ""): object | null => {
    const found = commits.get(oid);
    return found
      ? {
          __typename: "Commit",
          oid,
          message: found.message,
          committedDate: found.committedDate,
          history: ({ first }: { first: number }) => ({
            nodes: [...historyOf(oid)].slice(0, first),
          }),
          parents: () => ({ nodes: found.parent ? [commitOf(found.parent)] : [] }),
          tree: () => treeOf(found.files, ""),
        }
      : null;
  };

  const refOf = (name: string) => ({
    id: `ref-${name}`,
    name,
    target: commitOf(branches.get(name)),
    rules: {
      nodes:
        checks.length > 0
          ? [
              { type: "DELETION", parameters: null },
              {
                type: "REQUIRED_STATUS_CHECKS",
                parameters: {
                  __typename: "RequiredStatusChecksParameters",
                  strictRequiredStatusChecksPolicy: upToDate,
                  requiredStatusChecks: checks.map((context) => ({ context })),
                },
              },
            ]
          : [],
    },
  });

  const checkOf = ({ isStatus, ...check }: Check) =>
    isStatus
      ? {
          __typename: "StatusContext",
          context: check.name,
          state: check.conclusion ?? "PENDING",
          createdAt: check.startedAt,
        }
      : { __typename: "CheckRun", ...check };

  function rollupOf(pull: Pull) {
    if (hidesChecks) throw notAllowed();
    return pull.checks.length > 0 ? { contexts: { nodes: pull.checks.map(checkOf) } } : null;
  }

  const pullOf = (pull: Pull) => ({
    ...pull,
    id: `pull-${pull.number}`,
    headRefName: pull.branch,
    headRefOid: pull.head,
    baseRefName: "main",
    baseRef: () => refOf("main"),
    isCrossRepository: pull.fromAFork,
    mergeCommit: commitOf(pull.mergeCommit),
    commits: { nodes: [{ commit: commitOf(pull.first) }] },
    autoMergeRequest: pull.mergesItself ? { enabledAt: pull.createdAt } : null,
    statusCheckRollup: () => rollupOf(pull),
  });

  const repository = () => ({
    id: "repository-1",
    autoMergeAllowed: mergesItself,
    defaultBranchRef: refOf("main"),
    pullRequest: ({ number }: { number: number }) => {
      const found = pulls.find((pull) => pull.number === number);
      if (found) return pullOf(found);
      throw new Fault("NOT_FOUND", `Could not resolve to a PullRequest with the number ${number}.`);
    },
    pullRequests: ({ first, after, orderBy }: Listing) => {
      const sorted = orderBy?.direction === "DESC" ? pulls.toReversed() : pulls;
      const from = after ? Number(after) : 0;
      return {
        nodes: sorted.slice(from, from + first).map(pullOf),
        pageInfo: { hasNextPage: from + first < sorted.length, endCursor: String(from + first) },
      };
    },
  });

  interface Inputs {
    createRef: { name: string; oid: string };
    createCommitOnBranch: {
      branch: { branchName: string };
      expectedHeadOid: string;
      message: { headline: string; body: string };
      fileChanges: { additions: { path: string; contents: string }[] };
    };
    createPullRequest: { headRefName: string; title: string; body: string };
    mergePullRequest: Message & { pullRequestId: string; mergeMethod: string };
    enablePullRequestAutoMerge: Message & { pullRequestId: string; mergeMethod: string };
    updatePullRequest: { pullRequestId: string; state: "CLOSED"; body: string };
    updateRefs: { refUpdates: { name: string; afterOid: string }[] };
  }
  type Message = { commitHeadline: string; commitBody: string; expectedHeadOid: string };

  const proposes = [
    "createRef",
    "createCommitOnBranch",
    "createPullRequest",
    "updatePullRequest",
    "updateRefs",
  ];

  const mutations: { [Name in keyof Inputs]: (input: Inputs[Name]) => object } = {
    createRef({ name, oid }) {
      if (!commits.has(oid)) throw new Fault("UNPROCESSABLE", "Object does not exist");
      const branch = name.replace("refs/heads/", "");
      branches.set(branch, oid);
      return { ref: refOf(branch) };
    },
    createCommitOnBranch({ branch: { branchName }, expectedHeadOid, message, fileChanges }) {
      if (branches.get(branchName) !== expectedHeadOid) {
        throw new Fault("STALE_DATA", `Expected branch to point to "${expectedHeadOid}"`);
      }
      const added = fileChanges.additions.map(({ path, contents }) => [path, bytesOf(contents)]);
      const { headline, body } = message;
      const made = commit(branchName, Object.fromEntries(added), `${headline}\n\n${body}`);
      return { commit: commitOf(made.oid) };
    },
    createPullRequest({ headRefName, title, body }) {
      const head = branches.get(headRefName);
      if (!head) throw new Fault("UNPROCESSABLE", "Head sha can't be blank");
      if (head === mainHead()) throw new Fault("UNPROCESSABLE", "No commits between them");
      const pull = propose({ branch: headRefName, title, body });
      return { pullRequest: pullOf(pull) };
    },
    mergePullRequest({ pullRequestId, expectedHeadOid, mergeMethod, commitHeadline, commitBody }) {
      const pull = open(pullRequestId);
      if (mergeMethod !== "SQUASH") throw new Fault("UNPROCESSABLE", "Merge method not allowed");
      if (pull.head !== expectedHeadOid) throw new Fault("UNPROCESSABLE", "Head was modified");
      if (!passed(pull)) throw new Fault("UNPROCESSABLE", "Required status checks are expected.");
      if (upToDate && behind(pull)) throw new Fault("UNPROCESSABLE", "Head branch is out of date");
      merge(pull, commitHeadline, commitBody);
      return { pullRequest: pullOf(pull) };
    },
    enablePullRequestAutoMerge({ pullRequestId, mergeMethod, commitHeadline, commitBody }) {
      const pull = open(pullRequestId);
      if (!mergesItself) throw new Fault("UNPROCESSABLE", "Auto merge is not allowed");
      if (mergeMethod !== "SQUASH") throw new Fault("UNPROCESSABLE", "Merge method not allowed");
      if (passed(pull)) throw new Fault("UNPROCESSABLE", "Pull request is in clean status");
      pull.mergesItself = true;
      queued.set(pull.number, () => merge(pull, commitHeadline, commitBody));
      return { pullRequest: pullOf(pull) };
    },
    updatePullRequest({ pullRequestId, state, body }) {
      const pull = open(pullRequestId);
      Object.assign(pull, { state, body });
      return { pullRequest: pullOf(pull) };
    },
    updateRefs({ refUpdates }) {
      for (const { name, afterOid } of refUpdates) {
        if (!/^0{40}$/.test(afterOid)) throw new Fault("UNPROCESSABLE", "Only removes branches");
        branches.delete(name.replace("refs/heads/", ""));
      }
      return {};
    },
  };

  function propose({
    branch,
    title = "By hand",
    body = "",
    fromAFork = false,
  }: {
    branch: string;
    title?: string;
    body?: string;
    fromAFork?: boolean;
  }): Pull {
    const head = branches.get(branch) ?? "";
    const pull: Pull = {
      number: pulls.length + 1,
      title,
      body,
      branch,
      first: head,
      head,
      state: "OPEN",
      fromAFork,
      mergesItself: false,
      createdAt: now(),
      checks: checks.map((name) => ({ name, conclusion: null, startedAt: now() })),
    };
    pulls.push(pull);
    return pull;
  }

  function resolversFor(login: string, rights: Rights) {
    const allowed = (name: string) =>
      rights === "merge" || (rights === "propose" && proposes.includes(name));
    const guarded = Object.entries(mutations).map(([name, mutate]) => [
      name,
      ({ input }: { input: never }) => {
        asked.push(name);
        const interrupt = before.get(name);
        before.delete(name);
        interrupt?.();
        if (!allowed(name)) throw notAllowed();
        return mutate(input);
      },
    ]);
    return { viewer: { login }, repository, ...Object.fromEntries(guarded) };
  }

  const typeOf = ({ originalError }: GraphQLError) =>
    originalError instanceof Fault ? { type: originalError.type } : {};

  const fetch = async (url: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    if (isAway) throw new TypeError("The network connection was lost");
    const headers = new Headers(init.headers);
    if (String(url) !== "https://api.github.com/graphql" || init.method !== "POST") {
      return Response.json({ message: "Not Found" }, { status: 404 });
    }
    if (!headers.get("User-Agent")) return new Response("Name yourself", { status: 403 });
    const person = people[headers.get("Authorization")?.replace(/^bearer /i, "") ?? ""];
    if (!person) return Response.json({ message: "Bad credentials" }, { status: 401 });
    const { query, variables } = JSON.parse(String(init.body));
    const { data, errors } = await graphql({
      schema,
      source: query,
      variableValues: variables,
      rootValue: resolversFor(person.login, person.rights),
    });
    for (const mutation of losesAnswerTo) {
      if (query.includes(`${mutation}(`) && losesAnswerTo.delete(mutation)) {
        throw new TypeError("The network connection was lost");
      }
    }
    return Response.json({
      data,
      ...(errors
        ? { errors: errors.map((e) => ({ ...typeOf(e), path: e.path, message: e.message })) }
        : {}),
    });
  };

  function finishChecks(id: string, failed?: string) {
    const pull = open(`pull-${id}`);
    if (failed !== undefined && !checks.includes(failed)) throw new Error(`No check ${failed}`);
    for (const name of checks) {
      const conclusion = name === failed ? "FAILURE" : "SUCCESS";
      pull.checks.push({ name, conclusion, startedAt: now() });
    }
    mergeWhatIsReady();
  }

  return {
    fetch,
    asked,
    pulls,
    finishChecks,
    propose,
    push: (added: Files, message = "By hand", branch = "main") => commit(branch, added, message),
    branch: (name: string) => branches.set(name, mainHead()),
    branches: () => [...branches.keys()],
    head: () => commits.get(mainHead()),
    file: (path: string) => commits.get(mainHead())?.files[path],
    beforeNext: (mutation: keyof Inputs, interrupt: () => void) => before.set(mutation, interrupt),
    loseNextAnswer: (mutation: keyof Inputs) => losesAnswerTo.add(mutation),
    goAway: () => {
      isAway = true;
    },
    comeBack: () => {
      isAway = false;
    },
    mergeWithoutMarking: () => {
      marksMerged = false;
    },
    time: () => clock,
    wait: (milliseconds: number) => {
      clock += milliseconds;
    },
    refuseNext(mutation: keyof Inputs, type: string, message: string) {
      before.set(mutation, () => {
        throw new Fault(type, message);
      });
    },
  };
}
