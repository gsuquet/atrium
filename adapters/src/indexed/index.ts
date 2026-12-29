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
export { createIndexedDelivery, keptDeliveryInD1 } from "./delivery.ts";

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

  async function missedOf(waiting: readonly string[], { changes, gone }: Lately) {
    const listed = new Set([...changes.map(({ id }) => id), ...gone]);
    const missed = waiting.filter((id) => !listed.has(id)).slice(0, mostMissed);
    const found = await Promise.all(missed.map((id) => source.change(id)));
    return found.filter((change) => change !== undefined);
  }

  async function refresh(): Promise<Lately> {
    const askedAt = now();
    const { revision, repositories: known, waiting } = await kept.before();
    const found = await lately({ isFirst: revision === undefined, repositories: known });
    const files = found.revision === revision ? undefined : await readFiles();
    const repositories = files?.repositories ?? known;
    const [missed, versions] = await Promise.all([
      missedOf(waiting, found),
      repositories.length > 0 ? versionsOf(repositories) : new Map(),
    ]);
    const changes = [...found.changes, ...missed];
    const isMoving = changes.some(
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
    await refresh();
    const { snapshot } = await kept.read();
    if (!snapshot) throw new Error("The index holds nothing after a refresh");
    return snapshot;
  }

  async function save(proposal: Proposal): Promise<Saved> {
    const saved = await source.save(proposal);
    if (typeof saved === "string") return saved;
    const { edit, pressed } = proposal;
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
        const askedAt = now();
        const more = await versionsOf(missing);
        await kept.keepVersions(more, askedAt);
        for (const [repository, versions] of more) found.set(repository, versions);
      }
      const known = [...found].filter((one): one is [string, Versions] => one[1] !== undefined);
      return new Map(known);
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
