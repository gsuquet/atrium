import {
  type Change,
  type Edit,
  movesVersion,
  type Pressed,
  type Saved,
  type Version,
  type Versions,
} from "@atrium/core";
import { messageOf, type Tell } from "../told.ts";
import { type Belonging, belongingIn, file } from "./belonging.ts";
import { type Ask, type AskMany, GitHubFault, isForbidden, type Post, pullName } from "./client.ts";
import { mergeNow, mergingIn, type Newest, newest, pauses } from "./merging.ts";
import { notOneByOne, type Place, place, placeOf, type Repository } from "./place.ts";
import {
  changeIn,
  isCameLate,
  isOfAtrium,
  type Pull,
  pull,
  pullsNumbered,
  withItsCommit,
} from "./pulls.ts";
import { harmless, lineIn, pressedIn, recordOf, titleOf, versionLine } from "./record.ts";
import { inParts, type Last, type Settled, unsettledIn } from "./tidy.ts";
import {
  history,
  isMergedBy,
  type Landing,
  landedIn,
  type Merged,
  merged,
  readyIn,
  versionsIn,
  type Waiting,
  waiting,
} from "./versions.ts";

export interface Writing {
  ask: Ask;
  post: Post;
}

export interface Components {
  versions(
    repositories: readonly string[],
  ): Promise<{ found: ReadonlyMap<string, Versions>; unread: readonly string[] }>;
  last(asked: {
    repositories: readonly string[];
    waiting: readonly string[];
    settled: Settled;
  }): Promise<{ found: Last[]; unread: string[] }>;
  change(id: string): Promise<Change | undefined>;
  save(edit: Exclude<Edit, { kind: "write" }>, pressed: Pressed): Promise<Saved>;
}

export interface ComponentsSetting {
  ask: Ask;
  askMany: AskMany;
  writingIn: (address: string) => Writing;
  except: string;
  pause: (milliseconds: number) => Promise<void>;
  now: () => number;
  tell?: Tell | undefined;
  alone: boolean;
}

interface Named extends Repository {
  nameWithOwner: string;
}

interface Seen extends Named {
  belonging: Belonging | null;
  folder: { oid: string } | null;
  history: { target: { history: { nodes: Landing[] } } };
  open: { nodes: Waiting[] };
}

type Moved = Pull & Merged;

type Glimpse = Pick<
  Moved,
  | "number"
  | "state"
  | "title"
  | "headRefName"
  | "isCrossRepository"
  | "viewerDidAuthor"
  | "mergedBy"
>;

interface Listed extends Named {
  open: { nodes: Glimpse[] };
  ended: { nodes: Glimpse[] };
}

type Numbered = Named &
  Newest &
  Pick<Seen, "belonging"> &
  Record<`${typeof pullName}${number}`, Moved | undefined>;

const belonging = `belonging: object(expression: "HEAD:${file}") {
  ... on Blob { text isTruncated }
}`;
const seen = `${place} nameWithOwner ${belonging}
  folder: object(expression: "HEAD:.github") { oid }
  history: defaultBranchRef { target { ... on Commit { ${history} } } }
  open: pullRequests(first: 30, states: [OPEN], orderBy: { field: UPDATED_AT, direction: DESC }) {
    nodes { ${waiting} }
  }`;

const glimpse =
  "nodes { number state title headRefName isCrossRepository viewerDidAuthor mergedBy { __typename login } }";
const listed = `${place} nameWithOwner
  open: pullRequests(first: 20, states: [OPEN], orderBy: { field: UPDATED_AT, direction: DESC }) {
    ${glimpse.replace("{", "{ mergeable")}
  }
  ended: pullRequests(
    first: 20, states: [MERGED, CLOSED], orderBy: { field: UPDATED_AT, direction: DESC }
  ) { ${glimpse} }`;

const numbered = (numbers: readonly number[]) =>
  `${place} nameWithOwner ${belonging} ${newest} ${pullsNumbered(numbers, `${pull} ${merged}`)}`;

const most = 20;
const mostMore = 10;
const turn = 300_000;
const isAddress = /^[\w-]+\/[\w.-]+$/;
const isId = /^([\w-]+)\.([\w.-]+)\.(\d{1,9})$/;

const longestRecord = 20_000;
const longestAhead = 60_000;
const bodyOf = (pressed: Pressed, version: Version) =>
  `${recordOf(pressed)}\n${versionLine(version)}`;

const addressIn = (repository: string) => {
  const [, host, address = ""] = /^([^/]+)\/(.*)$/.exec(repository) ?? [];
  return host === "github.com" && isAddress.test(address) ? address : undefined;
};
const idOf = (address: string, number: number) => `${address.replace("/", ".")}.${number}`;
const isIn = (address: string, id: string) =>
  id.toLowerCase().replace(/\.\d+$/, "") === address.replace("/", ".").toLowerCase();
const isSame = (one: string, other: string) => one.toLowerCase() === other.toLowerCase();

export function createComponents({
  ask,
  askMany,
  writingIn,
  except,
  pause,
  now,
  tell,
  alone,
}: ComponentsSetting): Components {
  async function ofSome<Found extends Named>(
    doing: string,
    fieldsOf: (address: string) => string,
    addresses: readonly string[],
  ) {
    const variables = Object.fromEntries(
      addresses.flatMap((address, index) => {
        const [owner, name] = address.split("/");
        return [
          [`o${index}`, owner],
          [`n${index}`, name],
        ];
      }),
    );
    const asked = addresses.map(
      (address, index) =>
        `r${index}: repository(owner: $o${index}, name: $n${index}) { ${fieldsOf(address)} }`,
    );
    const names = Object.keys(variables).map((name) => `$${name}: String!`);
    const answer = await askMany<Found & { login: string }>(
      doing,
      `query(${names.join(", ")}) { viewer { login } ${asked.join(" ")} }`,
      variables,
    );
    const viewer = answer.found.get("viewer")?.login ?? "";
    const read = addresses.flatMap((address, index) => {
      const found = answer.found.get(`r${index}`);
      return found?.defaultBranchRef && isSame(found.nameWithOwner, address)
        ? [{ address, viewer, found, main: placeOf(found, { address, alone }) }]
        : [];
    });
    return { read, unread: addresses.filter((_, index) => answer.unread.has(`r${index}`)) };
  }

  async function readAll<Found extends Named>(
    doing: string,
    fields: string | ((address: string) => string),
    repositories: readonly string[],
  ) {
    const fieldsOf = typeof fields === "string" ? () => fields : fields;
    const addresses = repositories.flatMap((repository) => {
      const address = addressIn(repository);
      return address && !isSame(address, except) ? [address] : [];
    });
    let more = mostMore;
    const turned = (some: readonly string[]) => {
      const first = Math.floor(now() / turn) % some.length;
      return [...some.slice(first), ...some.slice(0, first)];
    };
    async function inHalves(some: readonly string[]): ReturnType<typeof ofSome<Found>> {
      try {
        return await ofSome<Found>(doing, fieldsOf, some);
      } catch (error) {
        if (isForbidden(error)) throw error;
        const isAnswer = error instanceof GitHubFault;
        if (!isAnswer || some.length === 1 || more < 2) return { read: [], unread: [...some] };
        more -= 2;
        return together(inParts(turned(some), Math.ceil(some.length / 2)));
      }
    }
    async function together(parts: readonly string[][]) {
      const answers = await Promise.all(parts.map(inHalves));
      return {
        read: answers.flatMap(({ read }) => read),
        unread: answers.flatMap(({ unread }) => unread),
      };
    }
    try {
      return await together(inParts(addresses, most));
    } catch (error) {
      if (isForbidden(error)) return { read: [], unread: [] };
      throw error;
    }
  }

  async function readOne<Found extends Named>(doing: string, fields: string, repository: string) {
    const { read, unread } = await readAll<Found>(doing, fields, [repository]);
    if (unread.length > 0) throw new GitHubFault(`GitHub did not answer about ${repository}`);
    return read[0];
  }

  const isBelievable = ({ pressed }: Change, projects: readonly string[]) =>
    movesVersion(pressed) &&
    projects.includes(pressed.project) &&
    Date.parse(pressed.at) < now() + longestAhead &&
    recordOf(pressed).length < longestRecord;

  function changesOf({
    main,
    viewer,
    found: { nameWithOwner: address, belonging, newest },
  }: {
    main: Place;
    viewer: string;
    found: Named & Newest & Pick<Seen, "belonging">;
  }) {
    const repository = `github.com/${address}`;
    const projects = belongingIn(belonging, address);
    return (pull: Moved): Change | undefined => {
      const id = idOf(address, pull.number);
      if (isOfAtrium(pull)) {
        const change = changeIn(withItsCommit(pull, newest.target.history.nodes), main, now());
        if (!change || !pull.viewerDidAuthor || !isBelievable(change, projects)) return undefined;
        return change.state === "merged" ? { ...change, id, repository } : { ...change, id };
      }
      const { state, mergedAt, mergeCommit } = pull;
      if (state !== "MERGED" || !mergedAt || !mergeCommit || !isMergedBy(pull, viewer)) {
        return undefined;
      }
      const pressed = pressedIn(mergeCommit.message);
      return (
        pressed && {
          id,
          pressed,
          state: "merged",
          at: mergedAt,
          revision: mergeCommit.oid,
          repository,
        }
      );
    };
  }

  async function changeAt(address: string, number: number): Promise<Change | undefined> {
    const read = await readOne<Numbered>("follow", numbered([number]), `github.com/${address}`);
    const pull = read?.found[`${pullName}${number}`];
    return read && pull && changesOf(read)(pull);
  }

  const bringingInto = (address: string, writing: Writing) =>
    mergingIn({ ask, askToWrite: writing.ask, address, pause, alone });

  type Read = Awaited<ReturnType<typeof readAll<Seen>>>["read"][number];

  const landedOf = ({ found, main, viewer }: Read) =>
    landedIn(found.history.target.history.nodes, main, viewer);

  const names = ({ found }: Read, project: string) =>
    belongingIn(found.belonging, found.nameWithOwner).includes(project);

  const versionsOf = (read: Read): Versions => ({
    belongsTo: { projects: belongingIn(read.found.belonging, read.found.nameWithOwner), file },
    ...(read.main.oneByOne ? {} : { isUnguarded: true }),
    ...versionsIn(landedOf(read), read.found.open.nodes, read.main),
  });

  async function putLive(
    { found: { nameWithOwner: address } }: Read,
    waits: Waiting,
    pressed: Pressed,
  ): Promise<Saved> {
    const { number, title, headRefName, headRefOid } = waits;
    const version = { id: headRefOid, name: headRefName, note: title };
    const merge = {
      pullRequestId: waits.id,
      expectedHeadOid: headRefOid,
      mergeMethod: "SQUASH",
      commitHeadline: `${harmless(title)} (#${number})`,
      commitBody: bodyOf(pressed, version),
    };
    const saved = { id: idOf(address, number) };
    const writing = writingIn(address);
    let fault: unknown;
    let isUnsure = false;
    for (const wait of pauses) {
      try {
        await writing.ask("merge", mergeNow, { merge });
        return saved;
      } catch (error) {
        fault = error;
      }
      if (isForbidden(fault) || /create or update workflow/i.test(messageOf(fault)))
        return "refused";
      await pause(wait);
      const change = await changeAt(address, number).catch(() => {
        isUnsure = true;
        return undefined;
      });
      if (change && recordOf(change.pressed) === recordOf(pressed)) return saved;
      const after = await readOne<Seen>("look", seen, `github.com/${address}`);
      const mayStill = after?.main.oneByOne && names(after, pressed.project);
      if (mayStill && readyIn(after.found.open.nodes, headRefOid, after.main)) continue;
      const landed = after?.found.history.target.history.nodes ?? [];
      if (landed.some(({ message }) => lineIn(message) === recordOf(pressed))) return saved;
      if (isUnsure) throw fault;
      return "moved";
    }
    throw fault;
  }

  async function goBack(
    { found: { nameWithOwner: address, folder }, main }: Read,
    { commit, version }: ReturnType<typeof landedIn>[number],
    pressed: Pressed,
  ): Promise<Saved> {
    const writing = writingIn(address);
    const body = bodyOf(pressed, version);
    const kept = { path: ".github", mode: "040000", type: "tree", sha: folder?.oid ?? null };
    try {
      const tree = await writing.post<{ sha: string }>("tree", `repos/${address}/git/trees`, {
        base_tree: commit.tree.oid,
        tree: [kept],
      });
      const made = await writing.post<{ sha: string }>("commit", `repos/${address}/git/commits`, {
        message: `${titleOf(pressed)}\n\n${body}`,
        tree: tree.sha,
        parents: [main.head],
      });
      const bringing = bringingInto(address, writing);
      const wanted = { base: main.head, pressed, body };
      const saved = await bringing.save(main, wanted, { commit: made.sha });
      return typeof saved === "number" ? { id: idOf(address, saved) } : saved;
    } catch (error) {
      if (isForbidden(error)) return "refused";
      throw error;
    }
  }

  return {
    async versions(repositories) {
      const { read, unread } = await readAll<Seen>("versions", seen, [...new Set(repositories)]);
      const byAddress = new Map(read.map((one) => [one.address, versionsOf(one)]));
      const found = new Map(
        repositories.flatMap((repository): [string, Versions][] => {
          const versions = byAddress.get(addressIn(repository) ?? "");
          return versions ? [[repository, versions]] : [];
        }),
      );
      const isUnread = (repository: string) => unread.includes(addressIn(repository) ?? "");
      return { found, unread: repositories.filter(isUnread) };
    },
    async last({ repositories, waiting, settled }) {
      const { read: listing } = await readAll<Listed>("list versions", listed, [
        ...new Set(repositories),
      ]);
      const ours = listing.flatMap(({ found, viewer }) => {
        const address = found.nameWithOwner;
        const isOurs = (one: Glimpse) =>
          isOfAtrium(one) ? one.viewerDidAuthor : one.state === "MERGED" && isMergedBy(one, viewer);
        return [...found.open.nodes, ...found.ended.nodes].flatMap((one) => {
          const { number, state } = one;
          return isOurs(one) && !isCameLate(one) ? [{ id: idOf(address, number), state }] : [];
        });
      });
      const fresh = await unsettledIn(ours, settled);
      const numbers = new Map<string, Set<number>>();
      for (const id of [...fresh, ...waiting]) {
        const [, owner, name, number] = isId.exec(id) ?? [];
        const address = `${owner}/${name}`.toLowerCase();
        if (owner) numbers.set(address, (numbers.get(address) ?? new Set()).add(Number(number)));
      }
      const { read } = await readAll<Numbered>(
        "follow versions",
        (address) => numbered([...(numbers.get(address) ?? [])]),
        [...numbers.keys()].map((address) => `github.com/${address}`),
      );
      const found = read.flatMap((one) => {
        const { address: asked, found, main } = one;
        const address = found.nameWithOwner;
        const changeOf = changesOf(one);
        return [...(numbers.get(asked) ?? [])].flatMap((number): Last[] => {
          const pull = found[`${pullName}${number}`];
          const change = pull && changeOf(pull);
          if (!change) return [];
          const takeBack = (why: string) =>
            bringingInto(address, writingIn(address)).takeBack(main, pull, change.pressed, why);
          return [{ pull, change, takeBack, repository: `github.com/${address}` }];
        });
      });
      const isRead = (id: string) => read.some(({ address }) => isIn(address, id));
      return { found, unread: waiting.filter((id) => isId.test(id) && !isRead(id)) };
    },
    async change(id) {
      const [, owner, name, number] = isId.exec(id) ?? [];
      return owner ? changeAt(`${owner}/${name}`, Number(number)) : undefined;
    },
    async save(edit, pressed) {
      const refused = (fault: string) => {
        tell?.({ doing: edit.kind, milliseconds: 0, fault });
        return "refused" as const;
      };
      const read = await readOne<Seen>("look", seen, edit.repository);
      if (!read) return refused(`Atrium cannot open ${edit.repository}`);
      const { live } = versionsOf(read);
      if (!names(read, pressed.project)) {
        return refused(`${edit.repository} does not name ${pressed.project}`);
      }
      if (!read.main.oneByOne) {
        const fault = notOneByOne(read.address);
        refused(fault.message);
        throw fault;
      }
      if (live?.id !== edit.live) return "moved";
      if (edit.kind === "live") {
        const waits = readyIn(read.found.open.nodes, edit.version, read.main);
        return waits ? putLive(read, waits, pressed) : "moved";
      }
      const landed = landedOf(read).find(({ version }) => version.id === edit.version);
      return landed && edit.version !== live?.id ? goBack(read, landed, pressed) : "moved";
    },
  };
}
