import {
  type Change,
  type Code,
  type Edit,
  type Proposal,
  repositoriesIn,
  type Saved,
  type Snapshot,
  type Versions,
} from "@atrium/core";
import type { FoundChange, Kept, KeptFiles, State } from "./d1.ts";

export type { Database } from "../database.ts";
export { keptInD1 } from "./d1.ts";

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
    settled: readonly string[];
    repositories: readonly string[];
  }): Promise<Lately>;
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
const notWorkingAfter = 15 * minute;
const pressesAnHour = 60;
const longestUnlisted = 2 * minute;
const waits = [500, 1000, 2000];

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

const repositoryOf = (edit: Edit) => (edit.kind === "write" ? {} : { repository: edit.repository });

const known = (found: ReadonlyMap<string, Versions | undefined>) =>
  new Map([...found].filter((one): one is [string, Versions] => one[1] !== undefined));

function newIn(found: readonly FoundChange[], known: readonly FoundChange[]): FoundChange[] {
  const before = new Map(known.map((one) => [one.change.id, one]));
  return found.flatMap(({ change, isOpen }) => {
    const old = before.get(change.id);
    const isOnlyClosed = change.state === "stopped" && change.because === "closed";
    const kept = isOnlyClosed && old?.change.state === "stopped" ? old.change : change;
    const isSame = isOpen === old?.isOpen && JSON.stringify(kept) === JSON.stringify(old.change);
    return isSame ? [] : [{ change: kept, isOpen }];
  });
}

export function createIndexed({
  source,
  lately,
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
    const found = await source.versions(repositories);
    return new Map(repositories.map((repository) => [repository, found.get(repository)]));
  }

  async function freshVersions(repositories: readonly string[]) {
    const askedAt = now();
    const found = await versionsOf(repositories);
    await kept.keepVersions(found, askedAt);
    return found;
  }

  async function refresh({ readsFiles = false, isPress = false } = {}): Promise<Lately> {
    const askedAt = now();
    const before = await kept.before();
    const { revision, changes: known } = before;
    const waiting = known.filter(({ isOpen }) => isOpen);
    const found = await lately({
      isFirst: revision === undefined,
      waiting: waiting.map(({ change }) => change.id),
      settled: known.flatMap(({ change, isOpen }) => (isOpen ? [] : [change.id])),
      repositories: isPress ? [] : before.repositories,
    });
    const files = !readsFiles && found.revision === revision ? undefined : await readFiles();
    const { repositories } = files ?? before;
    const versions =
      isPress || repositories.length === 0
        ? undefined
        : await versionsOf(repositories).catch(() => undefined);
    const isYoung = (longest: number, { pressed: { at } }: Change) =>
      askedAt - Date.parse(at) < longest;
    const unread = new Set(found.unread);
    const listed = new Set([...found.changes.map(({ change }) => change.id), ...found.gone]);
    const unlisted = waiting.flatMap(({ change }) =>
      listed.has(change.id) || unread.has(change.id) ? [] : [change],
    );
    const lost = unlisted.filter((change) => !isYoung(longestUnlisted, change));
    const isStillChecking = ({ change }: FoundChange) =>
      change.state === "checking" && isYoung(longestMoving, change);
    const isMoving =
      lost.length < unlisted.length ||
      found.changes.some(isStillChecking) ||
      waiting.some((one) => unread.has(one.change.id) && isStillChecking(one));
    const gone = new Set([...found.gone, ...lost.map(({ id }) => id)]);
    await kept.keep({
      askedAt,
      works: found.works,
      isMoving,
      files,
      changes: newIn(found.changes, known),
      gone: known.flatMap(({ change: { id } }) => (gone.has(id) ? [id] : [])),
      versions,
    });
    return found;
  }

  async function catchUp(): Promise<void> {
    if (await kept.claim(now(), shortest)) await refresh();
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
    await refresh({ isPress: true });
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
        for (const [repository, versions] of await freshVersions(missing))
          found.set(repository, versions);
      }
      return known(found);
    },
    change: kept.change,
    changes: kept.changes,
    save,
    async toPress(person) {
      const hour = Math.floor(now() / (60 * minute));
      if (!(await kept.mayPress(person, hour, pressesAnHour))) return "too-many";
      return { ...code, read: freshRead };
    },
  };

  return { code, refresh, catchUp };
}
