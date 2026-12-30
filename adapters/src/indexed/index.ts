import {
  type Change,
  type Code,
  type Edit,
  type Proposal,
  repositoriesIn,
  type Saved,
  type Snapshot,
  unreadVersions,
  type Versions,
} from "@atrium/core";
import type { FoundChange, Kept, KeptFiles, State } from "./d1.ts";

export type { Database } from "../database.ts";
export { keptInD1 } from "./d1.ts";
export { createIndexedDelivery, keptDeliveryInD1 } from "./delivery.ts";

export interface Lately {
  revision: string;
  works: boolean;
  changes: readonly FoundChange[];
  gone: readonly string[];
  unread: readonly string[];
  tidy(): Promise<void>;
}

export interface Setting {
  source: Code;
  lately(asked: {
    isFirst: boolean;
    waiting: readonly string[];
    settled(ids: readonly string[]): Promise<readonly { id: string; isMerged: boolean }[]>;
    repositories?: readonly string[];
  }): Promise<Lately>;
  readVersions?(
    repositories: readonly string[],
  ): Promise<{ found: ReadonlyMap<string, Versions>; unread: readonly string[] }>;
  kept: Kept;
  behind(by: "page" | "press"): void;
  now?: () => number;
  pause?: (milliseconds: number) => Promise<void>;
}

const second = 1000;
const minute = 60 * second;
const shortest = 10 * second;
const longest = 10 * minute;
const longestMoving = 15 * minute;
const longestUnread = 30 * 24 * 60 * minute;
const notWorkingAfter = 15 * minute;
const presses = { hour: 60, minute: 10 };
const waits = [500, 1000, 2000];

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

const repositoryOf = (edit: Edit) => (edit.kind === "write" ? {} : { repository: edit.repository });

const known = (found: ReadonlyMap<string, Versions | undefined>) =>
  new Map([...found].filter((one): one is [string, Versions] => one[1] !== undefined));

function newIn(found: readonly FoundChange[], known: readonly FoundChange[]): FoundChange[] {
  const before = new Map(known.map((one) => [one.change.id, one]));
  return found.flatMap(({ change, isOpen, repository }) => {
    const old = before.get(change.id);
    const isOnlyClosed = change.state === "stopped" && change.because === "closed";
    const kept = isOnlyClosed && old?.change.state === "stopped" ? old.change : change;
    const isSame = isOpen === old?.isOpen && JSON.stringify(kept) === JSON.stringify(old.change);
    return isSame ? [] : [{ change: kept, isOpen, repository }];
  });
}

const isIn =
  (wanted: string) =>
  ({ repository }: FoundChange) =>
    repository?.toLowerCase() === wanted;

type Only = "all" | "moving" | "files";

export function createIndexed({
  source,
  lately,
  readVersions = async (asked) => ({ found: await source.versions(asked), unread: [] }),
  kept,
  behind,
  now = Date.now,
  pause = wait,
}: Setting) {
  const isDue = ({ triedAt, readAt, movedAt }: State) =>
    now() - triedAt > shortest && (movedAt > 0 || now() - readAt > longest);

  async function readFiles(): Promise<KeptFiles> {
    const { revision, documents } = await source.read();
    return { revision, documents, repositories: repositoriesIn(documents) };
  }

  async function versionsOf(repositories: readonly string[]) {
    const { found, unread } = await readVersions(repositories);
    const read = repositories.filter((repository) => !unread.includes(repository));
    return new Map<string, Versions | undefined>(
      read.map((repository) => [repository, found.get(repository)]),
    );
  }

  async function freshVersions(repositories: readonly string[]) {
    const askedAt = now();
    const found = await versionsOf(repositories);
    await kept.keepVersions(found, askedAt);
    return found;
  }

  const settledIn = (known: readonly FoundChange[]) => async (ids: readonly string[]) => {
    const listed = new Map(known.map((one) => [one.change.id, one]));
    const others = ids.filter((id) => !listed.has(id));
    const found = ids.flatMap((id) => {
      const one = listed.get(id);
      return one && !one.isOpen ? [{ id, isMerged: one.change.state === "merged" }] : [];
    });
    return others.length > 0 ? [...found, ...(await kept.settled(others))] : found;
  };

  async function refresh({
    readsFiles = false,
    only = "all" as Only,
  } = {}): Promise<Lately & { isFirst: boolean }> {
    const askedAt = now();
    const before = await kept.before();
    const { revision, changes: known } = before;
    const waiting = known.filter(({ isOpen }) => isOpen);
    const isFirst = revision === undefined;
    const isWhole = only !== "files" || isFirst;
    const first = isFirst ? await readFiles() : undefined;
    const { repositories } = first ?? before;
    const found = await lately({
      isFirst,
      waiting: waiting.map(({ change }) => change.id),
      settled: settledIn(known),
      ...(isWhole ? { repositories } : {}),
    });
    const last = first?.revision ?? revision;
    const files = !readsFiles && found.revision === last ? first : await readFiles();
    const changes = newIn(found.changes, known);
    const isAll = isWhole && (only !== "moving" || isFirst || waiting.length === 0);
    const moving = [...waiting, ...changes].map(({ repository }) => repository?.toLowerCase());
    const isWithMoving = (repository: string) => moving.includes(repository.toLowerCase());
    const named = isWhole ? (files ?? before).repositories : [];
    const asked = isAll ? named : named.filter(isWithMoving);
    const versions =
      asked.length > 0 ? await versionsOf(asked).catch(() => new Map<string, never>()) : undefined;
    const isYoung = (longest: number, { pressed: { at } }: Change) =>
      askedAt - Date.parse(at) < longest;
    const unread = new Set(found.unread);
    const listed = new Set([...found.changes.map(({ change }) => change.id), ...found.gone]);
    const unlisted = waiting.flatMap(({ change }) => (listed.has(change.id) ? [] : [change]));
    const isLost = (change: Change) =>
      unread.has(change.id)
        ? isWhole && !isYoung(longestUnread, change)
        : !isYoung(longestMoving, change);
    const isUnsettled = ({ change, isOpen }: FoundChange) =>
      change.state === "checking" || (change.state === "merged" && isOpen);
    const isMoving =
      unlisted.some((change) => isYoung(longestMoving, change)) ||
      found.changes.some((one) => isUnsettled(one) && isYoung(longestMoving, one.change)) ||
      asked.some(
        (repository) => !versions?.has(repository) && changes.some(isIn(repository.toLowerCase())),
      );
    const gone = new Set([...found.gone, ...unlisted.filter(isLost).map(({ id }) => id)]);
    await kept.keep({
      askedAt,
      isWhole,
      works: found.works,
      isMoving,
      files,
      changes,
      gone: known.flatMap(({ change: { id } }) => (gone.has(id) ? [id] : [])),
      ...(versions ? { versions } : {}),
    });
    return { ...found, isFirst };
  }

  async function catchUp(): Promise<void> {
    if (await kept.claim(now(), shortest)) await refresh({ only: "moving" });
  }

  async function firstRead(): Promise<Snapshot> {
    await catchUp();
    for (const milliseconds of [0, ...waits]) {
      if (milliseconds > 0) await pause(milliseconds);
      const { snapshot } = await kept.read();
      if (snapshot) return snapshot;
    }
    throw new Error("The index holds nothing yet");
  }

  async function freshRead(): Promise<Snapshot> {
    await refresh({ only: "files" });
    const { snapshot } = await kept.read();
    if (!snapshot) throw new Error("The index holds nothing after a refresh");
    return snapshot;
  }

  async function save(proposal: Proposal): Promise<Saved> {
    const saved = await source.save(proposal).catch(async (error: unknown) => {
      await kept.keepMoving(now()).catch(() => undefined);
      throw error;
    });
    const { edit, pressed } = proposal;
    if (typeof saved === "string") {
      if (edit.kind !== "write")
        await freshVersions([edit.repository]).catch(() => behind("press"));
      return saved;
    }
    const change: Change = { id: saved.id, pressed, state: "checking" };
    await kept.keepSaved({ change, ...repositoryOf(edit) }, now()).catch(() => behind("press"));
    return saved;
  }

  const code: Code = {
    tool: source.tool,
    async works() {
      const { state } = await kept.read();
      return state?.works === true && now() - state.readAt < notWorkingAfter;
    },
    async read() {
      const { snapshot, state } = await kept.read();
      if (!snapshot || !state) return firstRead();
      if (isDue(state)) behind("page");
      return snapshot;
    },
    async versions(repositories) {
      const found = await kept.versions(repositories);
      const missing = repositories.filter((repository) => !found.has(repository));
      if (missing.length > 0) {
        const fresh = await freshVersions(missing).catch(() => new Map<string, Versions>());
        const unread = missing.filter((repository) => !fresh.has(repository));
        for (const [repository, versions] of fresh) found.set(repository, versions);
        for (const repository of unread) found.set(repository, unreadVersions);
        if (unread.length > 0) await kept.keepUnread(unread);
      }
      return known(found);
    },
    change: kept.change,
    changes: kept.changes,
    save,
    async toPress(person) {
      if (!(await kept.mayPress(person, Math.floor(now() / minute), presses))) return "too-many";
      return { ...code, read: freshRead };
    },
  };

  return { code, refresh, catchUp };
}
