import { buildSchema, type GraphQLError, graphql } from "graphql";
import published from "../../../node_modules/@octokit/graphql-schema/schema.graphql?raw";

const schema = buildSchema(published);

type Files = Readonly<Record<string, string>>;
type Rights = "read" | "propose" | "merge";

interface Commit {
  oid: string;
  deployments?: Deployment[];
  parent?: string;
  files: Files;
  message: string;
  committedDate: string;
  runs: Run[];
}

interface Run {
  id: string;
  annotations: { title: string; message: string }[];
  name: string;
  app: number;
  status: "IN_PROGRESS" | "COMPLETED";
  conclusion: string | null;
  startedAt: string;
  completedAt: string | null;
}

interface CheckFilter {
  filterBy: { checkName: string; appId: number };
}

interface Deployment {
  state: string;
  environmentUrl: string | null;
}

interface Check {
  name: string;
  conclusion: string | null;
  startedAt: string | null;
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
  isDraft: boolean;
  conflicts: boolean;
  tried: string | undefined;
  holds?: string;
  into: string;
  asksMore?: boolean;
  author: string;
  mergedBy?: string;
  brought?: string[];
  mergesItself: boolean;
  createdAt: string;
  mergedAt?: string;
  mergeCommit?: string;
  checks: Check[];
}

interface TreePart {
  path: string;
  mode: string;
  type: string;
  sha: string | null;
}

interface Person {
  login: string;
  rights: Rights;
  permission?: string | null;
  repositories?: string[] | undefined;
}

type Mutate = (input: never) => object;

export interface Neighbour {
  address: string;
  seen(person: Person): object;
  stumbles(): boolean;
  mutations: Record<string, Mutate>;
  owns(input: object): boolean;
  post(path: string, body: never): object | undefined;
}

export interface GitHubStart {
  address?: string;
  beside?: readonly { asNeighbour: Neighbour }[];
  files?: Files;
  checks?: readonly string[];
  upToDate?: boolean;
  strictWithoutChecks?: boolean;
  mergesItself?: boolean;
  hides?: "checks" | "deployments" | "pull requests" | "rules" | "everything";
  people?: Readonly<Record<string, Person>>;
  app?: { id: string; installation: string; publicKey: CryptoKey; lacks?: string };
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

interface Wanted {
  owner: string;
  name: string;
}

interface Listing {
  first: number;
  after?: string;
  states?: string[];
  orderBy?: { direction: "ASC" | "DESC" };
}

export function exampleGitHub({
  address = "example/projects",
  beside = [],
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
  const keysGiven: { token: string; repositories?: string[]; permissions: object }[] = [];
  const trees = new Map<string, Files>();
  const commits = new Map<string, Commit>();
  const branches = new Map<string, string>();
  const pulls: Pull[] = [];
  const before = new Map<string, () => void>();
  const asked: string[] = [];
  const renamed = new Map<string, string>();
  const losesAnswerTo = new Set<string>();
  let isAway = false;
  let stumblesFor = 0;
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

  function treeId(all: Files, folder = ""): string | undefined {
    const inside = Object.entries(all)
      .filter(([path]) => path.startsWith(folder))
      .map(([path, text]): [string, string] => [path.slice(folder.length), text])
      .sort(([one], [other]) => (one < other ? -1 : 1));
    if (folder && inside.length === 0) return undefined;
    const known = JSON.stringify(inside);
    const oid = [...trees].find(([, held]) => JSON.stringify(Object.entries(held)) === known)?.[0];
    if (oid) return oid;
    const made = `7ee${String(trees.size + 1).padStart(37, "0")}`;
    trees.set(made, Object.fromEntries(inside));
    return made;
  }

  function filesOnMain(pull: Pull, main = mainHead()): Files {
    const changed = commits.get(pull.head)?.files ?? {};
    const parent = commits.get(commits.get(pull.first)?.parent ?? "")?.files ?? {};
    const all = { ...commits.get(main)?.files };
    for (const path of new Set([...Object.keys(changed), ...Object.keys(parent)])) {
      const text = changed[path];
      if (text === parent[path]) continue;
      if (text === undefined) delete all[path];
      else all[path] = text;
    }
    return all;
  }

  commit("main", files, "Start");
  const mainHead = () => branches.get("main") ?? "";

  const idOf = (number: number) => `pull:${address}:${number}`;
  const open = (id: string) => {
    const pull = pulls.find(({ number }) => id === idOf(number));
    if (!pull) throw new Fault("NOT_FOUND", `Could not resolve to a node with the id ${id}`);
    if (pull.state !== "OPEN") throw new Fault("UNPROCESSABLE", "Pull request is closed");
    return pull;
  };

  const behind = (pull: Pull) =>
    commits.get(pull.first)?.parent !== mainHead() && pull.holds !== mainHead();
  const latest = (pull: Pull, name: string) =>
    pull.checks.findLast((check) => check.name === name)?.conclusion;
  const passed = (pull: Pull) => checks.every((name) => latest(pull, name) === "SUCCESS");

  function merge(pull: Pull, headline: string, body: string, by: string) {
    const files = filesOnMain(pull);
    const made = commit("main", {}, `${headline}\n\n${body}`);
    made.files = files;
    const { oid } = made;
    if (!marksMerged) return;
    pull.mergedBy = by;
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
          checkSuites: ({ filterBy }: CheckFilter) => ({ nodes: suitesOf(found.runs, filterBy) }),
          tree: () => ({ ...treeOf(found.files, ""), oid: treeId(found.files) }),
          associatedPullRequests: () => ({
            nodes: pulls
              .filter((pull) => pull.mergeCommit === oid || pull.brought?.includes(oid))
              .map(pullOf),
          }),
          deployments: () => {
            if (hides === "deployments") throw notAllowed();
            return {
              nodes: (found.deployments ?? []).map((latestStatus) => ({ latestStatus })),
            };
          },
        }
      : null;
  };

  const runOf = ({ annotations, ...run }: Run) => ({
    __typename: "CheckRun",
    ...run,
    annotations: ({ first }: { first: number }) => ({ nodes: annotations.slice(0, first) }),
  });

  const runCalled = (id: string) => {
    const found = [...commits.values()].flatMap(({ runs }) => runs).find((run) => run.id === id);
    return found ? runOf(found) : null;
  };

  function suitesOf(runs: Run[], { checkName, appId }: CheckFilter["filterBy"]) {
    if (hides === "checks") throw notAllowed();
    return runs
      .filter(({ name, app }) => name === checkName && app === appId)
      .map((run) => ({ checkRuns: () => ({ nodes: [runOf(run)] }) }));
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

  const actor = (login: string) =>
    login.endsWith("[bot]")
      ? { __typename: "Bot", login: login.replace("[bot]", "") }
      : { __typename: "User", login };

  const mergeableOf = ({ conflicts, tried }: Pull) => {
    if (conflicts) return "CONFLICTING";
    return tried ? "MERGEABLE" : "UNKNOWN";
  };

  const mergeStateOf = (pull: Pull) => {
    if (upToDate && behind(pull)) return "BEHIND";
    return pull.asksMore ? "BLOCKED" : "CLEAN";
  };

  const pullOf = (pull: Pull) => ({
    ...pull,
    viewerDidAuthor: pull.author === viewer,
    id: idOf(pull.number),
    headRefName: pull.branch,
    headRefOid: pull.head,
    baseRefName: pull.into,
    mergedBy: pull.mergedBy ? actor(pull.mergedBy) : null,
    mergeable: mergeableOf(pull),
    mergeStateStatus: mergeStateOf(pull),
    potentialMergeCommit: () =>
      pull.tried && !pull.conflicts
        ? {
            __typename: "Commit",
            tree: { oid: treeId(filesOnMain(pull, pull.tried)) },
            parents: { nodes: [commitOf(pull.tried)] },
          }
        : null,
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

  const objectAt = ({ expression }: { expression: string }) => {
    const path = expression.replace("HEAD:", "");
    const all = commits.get(mainHead())?.files ?? {};
    const text = all[path];
    if (text !== undefined) return blobOf(text);
    const oid = treeId(all, `${path}/`);
    return oid ? { __typename: "Tree", oid } : null;
  };

  const repository = () => {
    if (hides === "everything") {
      throw new Fault("NOT_FOUND", "Could not resolve to a Repository");
    }
    return repositoryOf();
  };

  const repositoryOf = () => ({
    id: `repository:${address}:`,
    nameWithOwner: address,
    object: objectAt,
    autoMergeAllowed: mergesItself,
    defaultBranchRef: refOf("main"),
    pullRequest: ({ number }: { number: number }) => {
      if (hides === "pull requests") throw notAllowed();
      const found = pulls.find((pull) => pull.number === number);
      if (found) return pullOf(found);
      throw new Fault("NOT_FOUND", `Could not resolve to a PullRequest with the number ${number}.`);
    },
    pullRequests: ({ first, after, orderBy, states }: Listing) => {
      const all = pulls.filter(({ state }) => !states || states.includes(state));
      const sorted = orderBy?.direction === "DESC" ? all.toReversed() : all;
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
      if (pulls.some(({ branch, state }) => branch === headRefName && state === "OPEN")) {
        throw new Fault("UNPROCESSABLE", "A pull request already exists");
      }
      const pull = propose({ branch: headRefName, title, body, author: viewer });
      return { pullRequest: pullOf(pull) };
    },
    mergePullRequest({ pullRequestId, expectedHeadOid, mergeMethod, commitHeadline, commitBody }) {
      const pull = open(pullRequestId);
      if (mergeMethod !== "SQUASH") throw new Fault("UNPROCESSABLE", "Merge method not allowed");
      if (pull.head !== expectedHeadOid) throw new Fault("UNPROCESSABLE", "Head was modified");
      if (!passed(pull)) throw new Fault("UNPROCESSABLE", "Required status checks are expected.");
      if (upToDate && behind(pull)) throw new Fault("UNPROCESSABLE", "Head branch is out of date");
      if (pull.conflicts) throw new Fault("UNPROCESSABLE", "Merge conflict");
      merge(pull, commitHeadline, commitBody, viewer);
      return { pullRequest: pullOf(pull) };
    },
    enablePullRequestAutoMerge({ pullRequestId, mergeMethod, commitHeadline, commitBody }) {
      const pull = open(pullRequestId);
      if (!mergesItself) throw new Fault("UNPROCESSABLE", "Auto merge is not allowed");
      if (mergeMethod !== "SQUASH") throw new Fault("UNPROCESSABLE", "Merge method not allowed");
      if (passed(pull)) throw new Fault("UNPROCESSABLE", "Pull request is in clean status");
      const by = viewer;
      pull.mergesItself = true;
      queued.set(pull.number, () => merge(pull, commitHeadline, commitBody, by));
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
    isDraft = false,
    into = "main",
  }: {
    isDraft?: boolean;
    into?: string;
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
      isDraft,
      into,
      conflicts: false,
      tried: mainHead(),
      author,
      mergesItself: false,
      createdAt: now(),
      checks: checks.map((name) => ({ name, conclusion: null, startedAt: now() })),
    };
    pulls.push(pull);
    return pull;
  }

  function resolversFor(person: Person) {
    const { login, rights } = person;
    const allowed = (name: string) =>
      rights === "merge" || (rights === "propose" && proposes.includes(name));
    const all = [asNeighbour, ...beside.map((one) => one.asNeighbour)];
    const guarded = Object.keys(mutations).map((name) => [
      name,
      ({ input }: { input: never }) => {
        const place = all.find((one) => one.owns(input));
        if (!place) throw new Fault("NOT_FOUND", "Could not resolve to a node");
        const scope = person.repositories;
        if (scope && !scope.includes(place.address.split("/")[1] ?? "")) throw notAllowed();
        const mutate = place.mutations[name] as Mutate;
        asked.push(name);
        const interrupt = before.get(name);
        before.delete(name);
        interrupt?.();
        if (!allowed(name)) throw notAllowed();
        return mutate(input);
      },
    ]);
    const find = ({ owner, name }: Wanted) => {
      const wanted = `${owner}/${name}`.toLowerCase();
      const isIt = (one: Neighbour) =>
        one.address.toLowerCase() === wanted || renamed.get(wanted) === one.address;
      const place = beside.length === 0 ? asNeighbour : all.find(isIt);
      const scope = person.repositories;
      if (!place || (scope && !scope.includes(place.address.split("/")[1] ?? ""))) {
        throw new Fault("NOT_FOUND", "Could not resolve to a Repository");
      }
      if (place.stumbles()) throw new Error("Something went wrong");
      return place.seen(person);
    };
    const nodes = ({ ids }: { ids: string[] }) => {
      if (ids.length > 100) throw new Fault("ARGUMENT_LIMIT", "You may not ask for so many ids");
      return ids.map(runCalled);
    };
    return { viewer: { login }, repository: find, nodes, ...Object.fromEntries(guarded) };
  }

  const asNeighbour: Neighbour = {
    address,
    mutations: mutations as unknown as Record<string, Mutate>,
    owns: (input) =>
      JSON.stringify(input).includes(`:${address}:`) ||
      JSON.stringify(input).includes(`"${address}"`),
    stumbles() {
      stumblesFor -= 1;
      return stumblesFor >= 0;
    },
    seen(person) {
      viewer = person.login;
      const { permission = "WRITE" } = person;
      return { ...repository(), viewerPermission: permission };
    },
    post(path, body) {
      if (path === "git/trees") return makeTree(body);
      return path === "git/commits" ? makeCommit(body) : undefined;
    },
  };

  function makeTree({ base_tree, tree }: { base_tree: string; tree: TreePart[] }) {
    const base = trees.get(base_tree);
    if (!base) return undefined;
    const all = { ...base };
    for (const { path, mode, type, sha } of tree) {
      const held = trees.get(sha ?? "");
      if (mode !== "040000" || type !== "tree" || !held) return undefined;
      for (const one of Object.keys(all)) if (one.startsWith(`${path}/`)) delete all[one];
      for (const [name, text] of Object.entries(held)) all[`${path}/${name}`] = text;
    }
    return { sha: treeId(all) };
  }

  function makeCommit({
    message,
    tree,
    parents,
  }: {
    message: string;
    tree: string;
    parents: string[];
  }) {
    const held = trees.get(tree);
    const [parent = ""] = parents;
    if (!held || !commits.has(parent)) return undefined;
    const oid = String(commits.size + 1).padStart(40, "0");
    commits.set(oid, { oid, parent, files: held, message, committedDate: now(), runs: [] });
    return { sha: oid };
  }

  function postTo(path: string, person: Person, body: never): Response {
    const [, owner, name, rest = ""] = /^\/repos\/([^/]+)\/([^/]+)\/(.+)$/.exec(path) ?? [];
    const all = [asNeighbour, ...beside.map((one) => one.asNeighbour)];
    const place = all.find((one) => one.address === `${owner}/${name}`);
    if (!place || (person.repositories && !person.repositories.includes(name ?? ""))) {
      return Response.json({ message: "Not Found" }, { status: 404 });
    }
    if (person.rights === "read") {
      return Response.json({ message: "Resource not accessible" }, { status: 403 });
    }
    asked.push(rest);
    const made = place.post(rest, body);
    return made
      ? Response.json(made, { status: 201 })
      : Response.json({ message: "Unprocessable" }, { status: 422 });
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

  async function giveKey(asked: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    if (!(await isSignedByApp(headers.get("Authorization")))) {
      return Response.json({ message: "A JSON web token could not be decoded" }, { status: 401 });
    }
    if (asked !== `/app/installations/${app?.installation}/access_tokens`) {
      return Response.json({ message: "Not Found" }, { status: 404 });
    }
    const { repositories, permissions } = JSON.parse(String(init.body));
    const names = [address, ...beside.map((one) => one.asNeighbour.address)].map(
      (one) => one.split("/")[1],
    );
    const isGiven = (repositories ?? []).every((name: string) => names.includes(name));
    if (!isGiven || (app?.lacks && app.lacks in permissions)) {
      return Response.json({ message: "Not granted to this installation" }, { status: 422 });
    }
    const token = `key-of-atrium-${keysGiven.length + 1}`;
    keysGiven.push({ token, repositories, permissions });
    people[token] = {
      login: "atrium[bot]",
      rights: permissions.contents === "write" ? "merge" : "read",
      repositories,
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
    const person = people[headers.get("Authorization")?.replace(/^bearer /i, "") ?? ""];
    if (origin === "https://api.github.com" && pathname.startsWith("/repos/") && person) {
      return postTo(pathname, person, JSON.parse(String(init.body)) as never);
    }
    if (String(url) !== "https://api.github.com/graphql" || init.method !== "POST") {
      return Response.json({ message: "Not Found" }, { status: 404 });
    }
    if (!headers.get("User-Agent")) return new Response("Name yourself", { status: 403 });
    if (!person) return Response.json({ message: "Bad credentials" }, { status: 401 });
    const { query, variables } = JSON.parse(String(init.body));
    viewer = person.login;
    for (const one of beside) one.asNeighbour.seen(person);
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
    const pull = open(idOf(Number(id)));
    if (failed !== undefined && !checks.includes(failed)) throw new Error(`No check ${failed}`);
    for (const name of checks) {
      const conclusion = name === failed ? "FAILURE" : "SUCCESS";
      pull.checks.push({ name, conclusion, startedAt: now() });
    }
    mergeWhatIsReady();
  }

  let lastRun = 0;
  function runJob(name: string, conclusion: string | null, app = 15368, line = "") {
    const startedAt = now();
    const completedAt = conclusion === null ? null : now();
    const status = conclusion === null ? "IN_PROGRESS" : "COMPLETED";
    const [, title = "", message = ""] = /^::notice title=(\w+)::(.*)$/.exec(line) ?? [];
    const annotations = line ? [{ title, message: message.replaceAll("%25", "%") }] : [];
    lastRun += 1;
    const id = `run-${lastRun}`;
    commits
      .get(mainHead())
      ?.runs.push({ id, annotations, name, app, status, conclusion, startedAt, completedAt });
    return completedAt;
  }

  return {
    asNeighbour,
    fetch,
    runJob,
    asked,
    deploy(branch: string, state: string, environmentUrl: string | null = null) {
      const found = commits.get(branches.get(branch) ?? "");
      if (found) found.deployments = [{ state, environmentUrl }, ...(found.deployments ?? [])];
    },
    mergeByHand(number: number, by = "somebody") {
      const pull = open(idOf(number));
      merge(pull, `${pull.title} (#${number})`, pull.body, by);
    },
    rename: (from: string) => renamed.set(from, address),
    keysGiven,
    pulls,
    finishChecks,
    propose,
    updateBranch(id: string) {
      const pull = open(idOf(Number(id)));
      const merged = filesOnMain(pull);
      const made = commit(pull.branch, {}, "Merge branch 'main'");
      made.files = merged;
      pull.head = made.oid;
      pull.tried = mainHead();
      pull.holds = mainHead();
    },
    push(added: Files, message = "By hand", branch = "main") {
      const made = commit(branch, added, message);
      for (const pull of pulls) {
        if (pull.branch !== branch || pull.state !== "OPEN") continue;
        pull.head = made.oid;
        pull.tried = mainHead();
      }
      return made;
    },
    branch: (name: string) => branches.set(name, mainHead()),
    branches: () => [...branches.keys()],
    head: () => commits.get(mainHead()),
    file: (path: string) => commits.get(mainHead())?.files[path],
    beforeNext: (mutation: keyof Inputs, interrupt: () => void) => before.set(mutation, interrupt),
    loseNextAnswer: (mutation: keyof Inputs | "r0: repository") => losesAnswerTo.add(mutation),
    stumble(times = 1) {
      stumblesFor = times;
    },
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
