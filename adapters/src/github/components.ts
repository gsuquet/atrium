import type { Change, Edit, Pressed, Saved, Versions } from "@atrium/core";
import { type Belonging, belongingIn, file } from "./belonging.ts";
import { type Ask, type AskMany, isForbidden, messageOf, type Post, type Told } from "./client.ts";
import { mergeNow, mergingIn, type Newest, newest, pauses } from "./merging.ts";
import { notOneByOne, type Place, place, placeOf, type Repository } from "./place.ts";
import { changeIn, isFromAtrium, type Pull, pull, withItsCommit } from "./pulls.ts";
import { pressedIn, recordOf, titleOf, versionLine } from "./record.ts";
import type { Last } from "./tidy.ts";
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
  versions(repositories: readonly string[]): Promise<ReadonlyMap<string, Versions>>;
  last(repositories: readonly string[]): Promise<Last[]>;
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
  tell?: ((told: Told) => void) | undefined;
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

interface Listed extends Named, Newest {
  open: { nodes: Moved[] };
  ended: { nodes: Moved[] };
}

interface One extends Named, Newest {
  pullRequest: Moved;
}

const seen = `${place} nameWithOwner
  belonging: object(expression: "HEAD:${file}") { ... on Blob { text isTruncated } }
  folder: object(expression: "HEAD:.github") { oid }
  history: defaultBranchRef { target { ... on Commit { ${history} } } }
  open: pullRequests(first: 30, states: [OPEN], orderBy: { field: UPDATED_AT, direction: DESC }) {
    nodes { ${waiting} }
  }`;

const listed = `${place} nameWithOwner ${newest}
  open: pullRequests(first: 10, states: [OPEN], orderBy: { field: UPDATED_AT, direction: DESC }) {
    nodes { ${pull} ${merged} }
  }
  ended: pullRequests(
    first: 10, states: [MERGED, CLOSED], orderBy: { field: UPDATED_AT, direction: DESC }
  ) { nodes { ${pull} ${merged} } }`;

const one = (number: number) =>
  `${place} nameWithOwner ${newest} pullRequest(number: ${number}) { ${pull} ${merged} }`;

const most = 20;
const isAddress = /^[\w-]+\/[\w.-]+$/;
const isId = /^([\w-]+)\.([\w.-]+)\.(\d{1,9})$/;

const addressIn = (repository: string) => {
  const [, host, address = ""] = /^([^/]+)\/(.*)$/.exec(repository) ?? [];
  return host === "github.com" && isAddress.test(address) ? address : undefined;
};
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
    fields: string,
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
      (_, index) => `r${index}: repository(owner: $o${index}, name: $n${index}) { ${fields} }`,
    );
    const names = Object.keys(variables).map((name) => `$${name}: String!`);
    const answer = await askMany<Found & { login: string }>(
      doing,
      `query(${names.join(", ")}) { viewer { login } ${asked.join(" ")} }`,
      variables,
    );
    const viewer = answer.get("viewer")?.login ?? "";
    return addresses.flatMap((address, index) => {
      const found = answer.get(`r${index}`);
      return found?.defaultBranchRef && isSame(found.nameWithOwner, address)
        ? [{ address, viewer, found, main: placeOf(found, { address, alone }) }]
        : [];
    });
  }

  async function readAll<Found extends Named>(
    doing: string,
    fields: string,
    repositories: readonly string[],
  ) {
    const addresses = repositories.flatMap((repository) => {
      const address = addressIn(repository);
      return address && !isSame(address, except) ? [address] : [];
    });
    const parts = Array.from({ length: Math.ceil(addresses.length / most) }, (_, part) =>
      addresses.slice(part * most, (part + 1) * most),
    );
    try {
      return (await Promise.all(parts.map((some) => ofSome<Found>(doing, fields, some)))).flat();
    } catch (error) {
      if (isForbidden(error)) return [];
      throw error;
    }
  }

  function changeOf(
    found: Moved,
    {
      main,
      viewer,
      address,
      landed,
    }: {
      main: Place;
      viewer: string;
      address: string;
      landed: Newest["newest"]["target"]["history"]["nodes"];
    },
  ): Change | undefined {
    const repository = `github.com/${address}`;
    const id = `${address.replace("/", ".")}.${found.number}`;
    if (isFromAtrium(found)) {
      const change = changeIn(withItsCommit(found, landed), main, now());
      if (!change || !found.viewerDidAuthor) return undefined;
      return change.state === "merged" ? { ...change, id, repository } : { ...change, id };
    }
    const { state, mergedAt, mergeCommit } = found;
    if (state !== "MERGED" || !mergedAt || !mergeCommit || !isMergedBy(found, viewer)) {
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
  }

  async function changeAt(address: string, number: number): Promise<Change | undefined> {
    const [read] = await readAll<One>("follow", one(number), [`github.com/${address}`]);
    if (!read) return undefined;
    const { found, main, viewer } = read;
    return changeOf(found.pullRequest, {
      main,
      viewer,
      address: found.nameWithOwner,
      landed: found.newest.target.history.nodes,
    });
  }

  const bringingInto = (address: string, writing: Writing) =>
    mergingIn({ ask, askToWrite: writing.ask, address, pause, alone });

  type Read = Awaited<ReturnType<typeof readAll<Seen>>>[number];

  const landedOf = ({ found, main, viewer }: Read) =>
    landedIn(found.history.target.history.nodes, main.head, viewer);

  const versionsOf = (read: Read): Versions => ({
    belongsTo: { projects: belongingIn(read.found.belonging, read.found.nameWithOwner), file },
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
      commitHeadline: `${title} (#${number})`,
      commitBody: `${recordOf(pressed)}\n${versionLine(version)}`,
    };
    const saved = { id: `${address.replace("/", ".")}.${number}` };
    const writing = writingIn(address);
    let fault: unknown;
    for (const wait of pauses) {
      try {
        await writing.ask("merge", mergeNow, { merge });
        return saved;
      } catch (error) {
        fault = error;
      }
      if (isForbidden(fault) || /workflow/i.test(messageOf(fault))) return "refused";
      await pause(wait);
      const change = await changeAt(address, number).catch(() => undefined);
      if (change && recordOf(change.pressed) === recordOf(pressed)) return saved;
      const [after] = await readAll<Seen>("look", seen, [`github.com/${address}`]);
      if (!after || !readyIn(after.found.open.nodes, headRefOid, after.main)) return "moved";
    }
    throw fault;
  }

  async function goBack(
    { found: { nameWithOwner: address, folder }, main }: Read,
    { commit, version }: ReturnType<typeof landedIn>[number],
    pressed: Pressed,
  ): Promise<Saved> {
    const writing = writingIn(address);
    const body = `${recordOf(pressed)}\n${versionLine(version)}`;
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
      return typeof saved === "number" ? { id: `${address.replace("/", ".")}.${saved}` } : saved;
    } catch (error) {
      if (isForbidden(error)) return "refused";
      throw error;
    }
  }

  return {
    async versions(repositories) {
      const read = await readAll<Seen>("versions", seen, [...new Set(repositories)]);
      const byAddress = new Map(read.map((one) => [one.address, versionsOf(one)]));
      return new Map(
        repositories.flatMap((repository): [string, Versions][] => {
          const versions = byAddress.get(addressIn(repository) ?? "");
          return versions ? [[repository, versions]] : [];
        }),
      );
    },
    async last(repositories) {
      const read = await readAll<Listed>("list versions", listed, [...new Set(repositories)]);
      return read.flatMap(({ found, main, viewer }) => {
        const address = found.nameWithOwner;
        const landed = found.newest.target.history.nodes;
        return [...found.open.nodes, ...found.ended.nodes].flatMap((pull): Last[] => {
          const change = changeOf(pull, { main, viewer, address, landed });
          if (!change) return [];
          const takeBack = (why: string) =>
            bringingInto(address, writingIn(address)).takeBack(main, pull, change.pressed, why);
          return [{ pull, change, takeBack }];
        });
      });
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
      const [read] = await readAll<Seen>("look", seen, [edit.repository]);
      if (!read) return refused(`Atrium cannot open ${edit.repository}`);
      const { belongsTo, live } = versionsOf(read);
      if (!belongsTo.projects.includes(pressed.project)) {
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
