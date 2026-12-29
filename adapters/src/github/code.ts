import {
  type Change,
  type Code,
  type Proposal,
  type Saved,
  unreadVersions,
  type Versions,
} from "@atrium/core";
import { type Ask, isMissing, pullName, type Told } from "./client.ts";
import type { Components } from "./components.ts";
import { documentsIn, type Entry, fileOf, isWritten } from "./files.ts";
import { mergingIn, type Newest, newest } from "./merging.ts";
import { notOneByOne, type Place } from "./place.ts";
import {
  changeIn,
  isCameLate,
  isOfAtrium,
  type Landed,
  type Pull,
  pull,
  pullFragment,
  pullsNumbered,
  withItsCommit,
} from "./pulls.ts";
import { recordOf } from "./record.ts";
import { inParts, type Last, type Settled, tidy, unsettledIn } from "./tidy.ts";

interface Page {
  nodes: Pull[];
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
}

const tree = (inside: string) => `name object {
  ... on Blob { text isTruncated }
  ... on Tree { entries { ${inside} } }
}`;
const entries = tree(tree(tree("name object { ... on Blob { text isTruncated } }")));

const readFiles = `files: defaultBranchRef { target { ... on Commit {
  tree { entries { ${entries} } }
} } }`;
const listPulls = `pullRequests(
  first: 100, after: $after, orderBy: { field: CREATED_AT, direction: DESC }
) {
  pageInfo { hasNextPage endCursor }
  nodes { ${pull} }
}
${newest}`;
const mostPages = 3;
const pagesTheFirstTime = 2;
const listNumbers = `pullRequests(
  first: 100, after: $after, orderBy: { field: CREATED_AT, direction: DESC }
) {
  pageInfo { hasNextPage endCursor }
  nodes { number state title headRefName isCrossRepository viewerDidAuthor }
}`;
const mostAtOnce = 100;

interface Numbered extends Pick<Page, "pageInfo"> {
  nodes: Pick<
    Pull,
    "number" | "state" | "title" | "headRefName" | "isCrossRepository" | "viewerDidAuthor"
  >[];
}

export interface Asked {
  isFirst: boolean;
  waiting: readonly string[];
  settled: Settled;
  repositories?: readonly string[] | undefined;
}

const isNumber = (id: string) => /^[1-9]\d{0,8}$/.test(id);

export interface Lately {
  revision: string;
  works: boolean;
  changes: { change: Change; isOpen: boolean; repository?: string | undefined }[];
  gone: string[];
  unread: readonly string[];
  tidy(): Promise<void>;
}

const pressedAt = ({ pressed }: Change) => Date.parse(pressed.at);

export interface Setting {
  ask: Ask;
  askToWrite: Ask;
  repository: string;
  pause: (milliseconds: number) => Promise<void>;
  now: () => number;
  tell?: ((told: Told) => void) | undefined;
  alone?: boolean;
  components?: Components | undefined;
}

export function createCode({
  ask,
  askToWrite,
  repository,
  pause,
  now,
  tell,
  alone = false,
  components,
}: Setting) {
  const main = mergingIn({ ask, askToWrite, address: repository, pause, alone });
  const isOurs = ({ viewerDidAuthor }: Pick<Pull, "viewerDidAuthor">) => !alone || viewerDidAuthor;

  async function save(proposal: Proposal): Promise<Saved> {
    const { base, edit, pressed } = proposal;
    if (edit.kind !== "write") return components ? components.save(edit, pressed) : "refused";
    const place = await main.lastSeen();
    if (!place.oneByOne) {
      const fault = notOneByOne(repository);
      tell?.({ doing: "propose", milliseconds: 0, fault: fault.message });
      throw fault;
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
    const saved = await main.save(place, { base, pressed, body: recordOf(pressed) }, { files });
    return typeof saved === "number" ? { id: String(saved) } : saved;
  }

  const pageAfter = (after: string | null) =>
    main.inPlace<{ pullRequests: Page } & Newest>("list", {
      fields: listPulls,
      declared: ", $after: String",
      variables: { after },
    });

  function lastOf(place: Place, landed: Landed[], pull: Pull): Last | undefined {
    if (!isOurs(pull)) return undefined;
    const change = changeIn(withItsCommit(pull, landed), place, now());
    if (!change) return undefined;
    const takeBack = (why: string) => main.takeBack(place, pull, change.pressed, why);
    return { pull, change, takeBack };
  }

  async function* lastPulls(): AsyncGenerator<Last> {
    let page = await pageAfter(null);
    for (let read = 1; ; read += 1) {
      const { main: place, found } = page;
      const landed = found.newest.target.history.nodes;
      for (const one of found.pullRequests.nodes) {
        const last = lastOf(place, landed, one);
        if (last) yield last;
      }
      if (!found.pullRequests.pageInfo.hasNextPage || read === mostPages) return;
      page = await pageAfter(found.pullRequests.pageInfo.endCursor);
    }
  }

  async function described(isAsked: (change: Change) => boolean, last: number) {
    const found: Change[] = [];
    for await (const { pull, change } of lastPulls()) {
      if (!isCameLate(pull) && isAsked(change)) found.push(change);
      if (found.length === last) break;
    }
    return found;
  }

  async function lastNumbers(most: number, settled: Settled): Promise<number[]> {
    const listed: Pick<Pull, "number" | "state">[] = [];
    let after: string | null = null;
    for (let read = 0; read < most; read += 1) {
      const variables: { after: string | null } = { after };
      const { found } = await main.inPlace<{ pullRequests: Numbered }>("list", {
        fields: listNumbers,
        declared: ", $after: String",
        variables,
      });
      const { nodes, pageInfo } = found.pullRequests;
      for (const one of nodes) {
        if (isOurs(one) && isOfAtrium(one) && !isCameLate(one)) listed.push(one);
      }
      if (!pageInfo.hasNextPage) break;
      after = pageInfo.endCursor;
    }
    const found = listed.map(({ number, state }) => ({ id: String(number), state }));
    return (await unsettledIn(found, settled)).map(Number);
  }

  async function lookAtAll(numbers: readonly number[]): Promise<Last[]> {
    const { found, main: place } = await main.inPlace<Record<string, Pull | null> & Newest>(
      "follow",
      { fields: `${pullsNumbered(numbers, "...pull")} ${newest}`, fragments: pullFragment },
    );
    const landed = found.newest.target.history.nodes;
    return numbers.flatMap((number) => {
      const pull = found[`${pullName}${number}`];
      return (pull && lastOf(place, landed, pull)) ?? [];
    });
  }

  async function ownLately({ isFirst, waiting, settled }: Asked): Promise<Last[]> {
    const last = await lastNumbers(isFirst ? pagesTheFirstTime : 1, settled);
    const numbers = [...new Set([...last, ...waiting.filter(isNumber).map(Number)])];
    return (await Promise.all(inParts(numbers, mostAtOnce).map(lookAtAll))).flat();
  }

  async function lately(asked: Asked): Promise<Lately> {
    const waiting = asked.waiting.filter((id) => !isNumber(id));
    const { repositories } = asked;
    const [own, moved] = await Promise.all([
      ownLately(asked),
      repositories
        ? components?.last({ repositories, waiting, settled: asked.settled }).catch(() => undefined)
        : undefined,
    ]);
    const place = await main.lastSeen();
    const { found = [], unread = waiting } = moved ?? {};
    const all = [...own, ...found];
    const isGone = ({ pull }: Last) => isCameLate(pull);
    return {
      revision: place.head,
      works: place.oneByOne,
      changes: all
        .filter((one) => !isGone(one))
        .map(({ pull, change, repository }) => ({
          change,
          isOpen: pull.state === "OPEN",
          repository,
        })),
      gone: all.filter(isGone).map(({ change }) => change.id),
      unread,
      tidy: () => tidy(all, now()),
    };
  }

  const readVersions = async (repositories: readonly string[]) =>
    (await components?.versions(repositories)) ?? {
      found: new Map<string, Versions>(),
      unread: [],
    };

  const code: Code = {
    tool: "GitHub",
    works: async () => (await main.look()).oneByOne,
    async read() {
      const { found, main: place } = await main.inPlace<{
        files: { target: { tree: { entries: Entry[] } } };
      }>("read", { fields: readFiles });
      const { entries } = found.files.target.tree;
      return { revision: place.head, documents: new Map(documentsIn(entries)) };
    },
    async versions(repositories) {
      const { found, unread } = await readVersions(repositories);
      return new Map([...found, ...unread.map((one) => [one, unreadVersions] as const)]);
    },
    save,
    async change(id) {
      if (!isNumber(id)) return components?.change(id);
      try {
        const { pull, main: place } = await main.lookAt(Number(id));
        return isOurs(pull) ? changeIn(pull, place, now()) : undefined;
      } catch (error) {
        if (isMissing(error, "pullRequest")) return undefined;
        throw error;
      }
    },
    async changes({ by, projects, repositories, last }) {
      const isAsked = ({ pressed }: Change) =>
        pressed.by === by || projects.includes(pressed.project);
      const [own, moved] = await Promise.all([
        described(isAsked, last),
        components?.last({ repositories, waiting: [], settled: async () => [] }),
      ]);
      return [
        ...own,
        ...(moved?.found ?? []).filter(({ pull }) => !isCameLate(pull)).map(({ change }) => change),
      ]
        .filter(isAsked)
        .sort((one, other) => pressedAt(other) - pressedAt(one))
        .slice(0, last);
    },
  };
  return { code, lately, readVersions };
}
