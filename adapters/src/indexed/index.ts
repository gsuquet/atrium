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
import type { Kept, KeptFiles, State } from "./d1.ts";

export type { Database } from "../database.ts";
export { keptInD1 } from "./d1.ts";

export interface Lately {
  revision: string;
  works: boolean;
  changes: readonly Change[];
  gone: readonly string[];
  tidy(): Promise<void>;
}

export interface Setting {
  source: Code;
  lately(asked: { isFirst: boolean; repositories: readonly string[] }): Promise<Lately>;
  kept: Kept;
  behind(): void;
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
const mostMissed = 10;
const waits = [500, 1000, 2000];

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

const repositoryOf = (edit: Edit) => (edit.kind === "write" ? {} : { repository: edit.repository });

const known = (found: ReadonlyMap<string, Versions | undefined>) =>
  new Map([...found].filter((one): one is [string, Versions] => one[1] !== undefined));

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
    const askedAt = now();
    const { revision, documents } = await source.read();
    return { revision, documents, repositories: repositoriesIn(documents), askedAt };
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

  async function look(missed: readonly string[]) {
    const asked = missed.slice(0, mostMissed);
    const found = await Promise.all(asked.map((id) => source.change(id).catch(() => undefined)));
    return found.filter((change) => change !== undefined);
  }

  async function refresh(how: "all" | "to press" = "all"): Promise<Lately> {
    const askedAt = now();
    const { revision, repositories: before, waiting } = await kept.before();
    const isAll = how === "all";
    const found = await lately({
      isFirst: revision === undefined,
      repositories: isAll ? before : [],
    });
    const listed = new Set([...found.changes.map(({ id }) => id), ...found.gone]);
    const missed = waiting.filter((id) => !listed.has(id));
    const files = found.revision === revision ? undefined : await readFiles();
    const repositories = files?.repositories ?? before;
    const [others, versions] = await Promise.all([
      isAll ? look(missed) : [],
      isAll && repositories.length > 0
        ? versionsOf(repositories).catch(() => undefined)
        : undefined,
    ]);
    const changes = [...found.changes, ...others];
    const isUnknown = !isAll && missed.length > 0;
    const isMoving =
      isUnknown ||
      changes.some(
        ({ state, pressed: { at } }) =>
          state === "checking" && askedAt - Date.parse(at) < longestMoving,
      );
    await kept.keep({
      askedAt,
      works: found.works,
      isMoving,
      files,
      changes: changes.map((change) => ({ change })),
      gone: found.gone,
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
    await refresh("to press");
    const { snapshot } = await kept.read();
    if (!snapshot) throw new Error("The index holds nothing after a refresh");
    return snapshot;
  }

  async function save(proposal: Proposal): Promise<Saved> {
    const { edit, pressed } = proposal;
    const saved = await source.save(proposal);
    if (typeof saved === "string") {
      if (edit.kind !== "write") await freshVersions([edit.repository]).catch(behind);
      return saved;
    }
    const change: Change = { id: saved.id, pressed, state: "checking" };
    await kept.keepSaved({ change, ...repositoryOf(edit) }, now()).catch(behind);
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
      if (isDue(state)) behind();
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

  return { code, refresh: () => refresh(), catchUp };
}
