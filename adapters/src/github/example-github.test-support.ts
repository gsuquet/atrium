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
  runs: Run[];
}

interface Run {
  name: string;
  status: "IN_PROGRESS" | "COMPLETED";
  conclusion: string | null;
  startedAt: string;
  completedAt: string | null;
}

interface CheckFilter {
  filterBy: { checkName: string; checkType?: "LATEST" | "ALL" };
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
  author: string;
  mergesItself: boolean;
  createdAt: string;
  mergedAt?: string;
  mergeCommit?: string;
  checks: Check[];
}

interface Person {
  login: string;
  rights: Rights;
  permission?: string | null;
}

export interface GitHubStart {
  files?: Files;
  checks?: readonly string[];
  upToDate?: boolean;
  strictWithoutChecks?: boolean;
  mergesItself?: boolean;
  hides?: "checks" | "pull requests" | "rules" | "everything";
  people?: Readonly<Record<string, Person>>;
  app?: { id: string; installation: string; publicKey: CryptoKey };
}

class Fault extends Error {
  readonly type: string;
  constructor(type: string, message: string) {
    super(message);
    this.type = type;
  }
}

const bytesOf = (base64: string) => new TextDecoder().decode(Uint8Array.fromBase64(base64));

const isRed = (conclusion: string | null) => conclusion === "FAILURE" || conclusion === "ERROR";
const notAllowed = () => new Fault("FORBIDDEN", "Resource not accessible by personal access token");

const strictRuleWithoutChecks = {
  type: "REQUIRED_STATUS_CHECKS",
  parameters: {
    __typename: "RequiredStatusChecksParameters",
    strictRequiredStatusChecksPolicy: true,
    requiredStatusChecks: [],
  },
};

interface Listing {
  first: number;
  after?: string;
  orderBy?: { direction: "ASC" | "DESC" };
}

export function exampleGitHub({
  files = {},
  checks = [],
  upToDate = checks.length > 0,
  strictWithoutChecks = false,
  mergesItself = true,
  hides,
  people: known = { "key-of-sam": { login: "sam", rights: "merge" } },
  app,
}: GitHubStart = {}) {
  const people: Record<string, Person> = { ...known };
  const keysGiven: { token: string; repositories: string[]; permissions: object }[] = [];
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
      runs: [],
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

  function* historyOf(oid = ""): Generator<{ oid: string }> {
    const commit = commitOf(oid);
    if (!commit) return;
    yield commit;
    yield* historyOf(commits.get(oid)?.parent);
  }

  const commitOf = (oid = ""): ({ oid: string } & Record<string, unknown>) | null => {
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
          checkSuites: ({ filterBy }: CheckFilter) => ({ nodes: suitesOf(found.runs, filterBy) }),
        }
      : null;
  };

  function suitesOf(runs: Run[], { checkName }: CheckFilter["filterBy"]) {
    if (hides === "checks") throw notAllowed();
    return runs.some(({ name }) => name === checkName)
      ? [
          {
            checkRuns: ({ filterBy }: CheckFilter) => {
              const named = runs.filter(({ name }) => name === filterBy.checkName);
              return { nodes: filterBy.checkType === "LATEST" ? named.slice(-1) : named };
            },
          },
        ]
      : [];
  }

  const refOf = (name: string) => ({
    id: `ref-${name}`,
    name,
    target: commitOf(branches.get(name)),
    rules: ({ first }: { first: number }) => {
      if (hides === "rules") {
        throw new Fault("FORBIDDEN", "Upgrade to GitHub Pro or make this repository public");
      }
      const nodes =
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
              ...(strictWithoutChecks ? [strictRuleWithoutChecks] : []),
            ]
          : [];
      return { nodes: nodes.slice(0, first) };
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
    if (pull.checks.length === 0) return null;
    return {
      state: pull.checks.find(({ conclusion }) => isRed(conclusion))?.conclusion ?? "PENDING",
      contexts: ({ first }: { first: number }) => ({
        nodes: pull.checks
          .slice(0, first)
          .map((check) => (hides === "checks" ? notAllowed() : checkOf(check))),
      }),
    };
  }

  let viewer = "";

  const pullOf = (pull: Pull) => ({
    ...pull,
    viewerDidAuthor: pull.author === viewer,
    id: `pull-${pull.number}`,
    headRefName: pull.branch,
    headRefOid: pull.head,
    baseRefName: "main",
    baseRef: () => refOf("main"),
    isCrossRepository: pull.fromAFork,
    mergeCommit: commitOf(pull.mergeCommit),
    commits: ({ first, last }: { first?: number; last?: number }) => {
      const own = [...historyOf(pull.head)].reverse();
      const from = own.findIndex((commit) => commit.oid === pull.first);
      const nodes = own.slice(from).map((commit) => ({ commit }));
      return { nodes: last ? nodes.slice(-last) : nodes.slice(0, first) };
    },
    autoMergeRequest: pull.mergesItself ? { enabledAt: pull.createdAt } : null,
    statusCheckRollup: () => rollupOf(pull),
  });

  const repository = () => {
    if (hides === "everything") {
      throw new Fault("NOT_FOUND", "Could not resolve to a Repository");
    }
    return repositoryOf();
  };

  const repositoryOf = () => ({
    id: "repository-1",
    autoMergeAllowed: mergesItself,
    defaultBranchRef: refOf("main"),
    pullRequest: ({ number }: { number: number }) => {
      if (hides === "pull requests") throw notAllowed();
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
    updatePullRequest: { pullRequestId: string; state: "CLOSED"; title: string; body: string };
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
      const pull = propose({ branch: headRefName, title, body, author: viewer });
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
    updatePullRequest({ pullRequestId, state, title, body }) {
      const pull = open(pullRequestId);
      Object.assign(pull, { state, title, body });
      return { pullRequest: pullOf(pull) };
    },
    updateRefs({ refUpdates }) {
      for (const { name, afterOid } of refUpdates) {
        if (!/^0{40}$/.test(afterOid)) throw new Fault("UNPROCESSABLE", "Only removes branches");
        const branch = name.replace("refs/heads/", "");
        branches.delete(branch);
        const pull = pulls.find((one) => one.branch === branch && one.state === "OPEN");
        if (pull) pull.state = "CLOSED";
      }
      return {};
    },
  };

  function propose({
    branch,
    title = "By hand",
    body = "",
    fromAFork = false,
    author = "somebody",
  }: {
    branch: string;
    title?: string;
    body?: string;
    fromAFork?: boolean;
    author?: string;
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
      author,
      mergesItself: false,
      createdAt: now(),
      checks: checks.map((name) => ({ name, conclusion: null, startedAt: now() })),
    };
    pulls.push(pull);
    return pull;
  }

  function resolversFor({ login, rights, permission = "WRITE" }: Person) {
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
    const seen = () => ({ ...repository(), viewerPermission: permission });
    return { viewer: { login }, repository: seen, ...Object.fromEntries(guarded) };
  }

  const typeOf = ({ originalError }: GraphQLError) =>
    originalError instanceof Fault ? { type: originalError.type } : {};

  async function isSignedByApp(authorization: string | null): Promise<boolean> {
    const [head = "", body = "", signature = ""] = (authorization ?? "").slice(7).split(".");
    if (!app || !signature) return false;
    const read = (part: string) => Uint8Array.fromBase64(part, { alphabet: "base64url" });
    const { iss, iat, exp } = JSON.parse(new TextDecoder().decode(read(body)));
    const seconds = clock / 1000;
    if (iss !== app.id || iat > seconds || exp <= seconds || exp > seconds + 600) return false;
    const said = new TextEncoder().encode(`${head}.${body}`);
    return crypto.subtle.verify("RSASSA-PKCS1-v1_5", app.publicKey, read(signature), said);
  }

  async function giveKey(address: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    if (!(await isSignedByApp(headers.get("Authorization")))) {
      return Response.json({ message: "A JSON web token could not be decoded" }, { status: 401 });
    }
    if (address !== `/app/installations/${app?.installation}/access_tokens`) {
      return Response.json({ message: "Not Found" }, { status: 404 });
    }
    const { repositories, permissions } = JSON.parse(String(init.body));
    const token = `key-of-atrium-${keysGiven.length + 1}`;
    keysGiven.push({ token, repositories, permissions });
    people[token] = {
      login: "atrium[bot]",
      rights: permissions.contents === "write" ? "merge" : "read",
    };
    return Response.json({ token, expires_at: now() }, { status: 201 });
  }

  const fetch = async (url: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    if (isAway) throw new TypeError("The network connection was lost");
    const headers = new Headers(init.headers);
    const { origin, pathname } = new URL(String(url));
    if (origin === "https://api.github.com" && pathname.startsWith("/app/")) {
      return giveKey(pathname, init);
    }
    if (String(url) !== "https://api.github.com/graphql" || init.method !== "POST") {
      return Response.json({ message: "Not Found" }, { status: 404 });
    }
    if (!headers.get("User-Agent")) return new Response("Name yourself", { status: 403 });
    const person = people[headers.get("Authorization")?.replace(/^bearer /i, "") ?? ""];
    if (!person) return Response.json({ message: "Bad credentials" }, { status: 401 });
    const { query, variables } = JSON.parse(String(init.body));
    viewer = person.login;
    const { data, errors } = await graphql({
      schema,
      source: query,
      variableValues: variables,
      rootValue: resolversFor(person),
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

  function runJob(name: string, conclusion: string | null, oid = mainHead()) {
    const startedAt = now();
    const completedAt = conclusion === null ? null : now();
    const status = conclusion === null ? "IN_PROGRESS" : "COMPLETED";
    commits.get(oid)?.runs.push({ name, status, conclusion, startedAt, completedAt });
    return completedAt;
  }

  return {
    fetch,
    runJob,
    asked,
    keysGiven,
    pulls,
    finishChecks,
    propose,
    updateBranch(id: string) {
      const pull = open(`pull-${id}`);
      pull.head = commit(pull.branch, {}, "Merge branch 'main'").oid;
    },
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
